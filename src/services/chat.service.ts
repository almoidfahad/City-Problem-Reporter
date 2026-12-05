/**
 * AI complaint assistant — sessions, history, the streamed tool-calling loop
 * and the final "Confirm & Submit" step.
 *
 * Trust model:
 *  • The model only ever *proposes* a complaint (create_complaint → draft in
 *    chat_sessions.state). The complaint is created by POST /api/chat/confirm,
 *    i.e. after an explicit click by a logged-in user.
 *  • Coordinates come exclusively from the user's GPS share or our own
 *    geocoder, and the photo URL from our own upload endpoint — values typed by
 *    the model are ignored, so it cannot invent a location or attach a URL.
 */
import crypto from 'node:crypto';
import type {
  ChatCompletionMessageFunctionToolCall,
  ChatCompletionMessageParam,
} from 'openai/resources/chat/completions';
import { z } from 'zod';

import { env } from '../config/env';
import { getOpenAI } from '../config/openai';
import { supabaseAdmin } from '../config/supabase';
import { translate, type Lang } from '../i18n';
import type {
  ChatMessage,
  ChatMessageInsert,
  ChatSession,
  ComplaintCategory,
  Json,
  PublicUser,
} from '../types/supabase.types';
import { ApiError } from '../utils/ApiError';
import { db } from '../utils/db';
import { reverseGeocode, searchPlaces } from '../utils/geocode';
import { logger } from '../utils/logger';
import { createComplaintSchema } from '../validators/complaint.validator';
import * as complaintService from './complaint.service';
import { GREETING, SYSTEM_PROMPT, TOOLS } from './chat.prompt';
import { deleteComplaintImage, uploadComplaintImage } from './storage.service';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ChatLocation {
  latitude: number;
  longitude: number;
  address: string | null;
  source: 'gps' | 'geocode';
}

export interface ChatDraft {
  title: string;
  description: string;
  category: ComplaintCategory;
  latitude: number;
  longitude: number;
  address: string | null;
  imageUrl: string | null;
}

/** What the assistant has collected so far (chat_sessions.state). */
export interface ChatState {
  lang: Lang;
  location?: ChatLocation | null;
  imageUrl?: string | null;
  draft?: ChatDraft | null;
  complaintId?: string | null;
}

export type ChatChip = 'location' | 'photo' | 'submit' | 'new_chat';
export type ChatCardKind = 'location' | 'geocode' | 'summary' | 'success';

/** Message shape sent to the browser (history + live events). */
export type ClientMessage =
  | {
      id: string;
      role: 'user';
      text: string;
      location?: { latitude: number; longitude: number; address: string | null } | null;
      image?: string | null;
      createdAt: string;
    }
  | { id: string; role: 'assistant'; text: string; createdAt: string }
  | { id: string; role: 'card'; card: ChatCardKind; text?: string; data: Record<string, unknown>; createdAt: string };

/** Events streamed to the browser over SSE while the assistant replies. */
export type ChatEvent =
  | { type: 'token'; text: string }
  | { type: 'tool'; name: string; status: 'start' | 'done'; card?: ClientMessage | null }
  | { type: 'summary'; card: ClientMessage }
  | { type: 'action'; request: 'location' }
  | { type: 'done'; chips: ChatChip[]; remaining: number };

export interface ChatSink {
  send(event: ChatEvent): void;
  signal: AbortSignal;
}

/** Stored in chat_messages.meta. */
interface MessageMeta {
  text?: string;
  location?: { latitude: number; longitude: number; address: string | null } | null;
  image?: string | null;
  tool_call_id?: string;
  name?: string;
  card?: ChatCardKind;
  data?: Record<string, unknown>;
}

const MAX_TOOL_ROUNDS = 4;
const HISTORY_LIMIT = 80;

// ─── Small helpers ──────────────────────────────────────────────────────────

/**
 * Clean user text before it is stored or sent to OpenAI: strip HTML tags and
 * control characters, collapse whitespace, neutralise fake app markers and
 * cap the length (500 chars by default).
 */
export function sanitizeChatText(input: string, max = 500): string {
  return input
    .replace(/<[^>]*>/g, ' ')
    // eslint-disable-next-line no-control-regex -- stripping control characters is the point
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\[(\s*(?:shared gps location|photo attached))/gi, '($1')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

function readState(session: ChatSession): ChatState {
  const raw = (session.state ?? {}) as Partial<ChatState>;
  return { lang: raw.lang === 'en' ? 'en' : 'bn', ...raw } as ChatState;
}

function readMeta(row: ChatMessage): MessageMeta {
  return (row.meta ?? {}) as MessageMeta;
}

export function chipsFor(state: ChatState): ChatChip[] {
  if (state.complaintId) return ['new_chat'];
  const chips: ChatChip[] = [];
  if (!state.location) chips.push('location');
  if (!state.imageUrl) chips.push('photo');
  if (state.draft) chips.push('submit');
  return chips;
}

function draftCardData(draft: ChatDraft): Record<string, unknown> {
  return { ...draft };
}

async function saveState(sessionId: string, state: ChatState, extra: { complaint_id?: string; user_id?: string } = {}) {
  await db(
    supabaseAdmin
      .from('chat_sessions')
      .update({ state: state as unknown as Json, ...extra })
      .eq('id', sessionId)
      .select('id')
      .single(),
    'Save chat state',
  );
}

async function insertMessage(row: ChatMessageInsert): Promise<ChatMessage> {
  return db(supabaseAdmin.from('chat_messages').insert(row).select('*').single(), 'Save chat message');
}

async function loadMessages(sessionId: string): Promise<ChatMessage[]> {
  const rows = await db(
    supabaseAdmin
      .from('chat_messages')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true })
      .limit(500),
    'Load chat messages',
  );
  return rows ?? [];
}

export async function countUserMessages(sessionId: string): Promise<number> {
  const { count, error } = await supabaseAdmin
    .from('chat_messages')
    .select('id', { count: 'exact', head: true })
    .eq('session_id', sessionId)
    .eq('role', 'user');
  if (error) throw ApiError.internal('A database error occurred');
  return count ?? 0;
}

export function remainingMessages(userCount: number): number {
  return Math.max(0, env.CHAT_MAX_MESSAGES_PER_SESSION - userCount);
}

// ─── Sessions ───────────────────────────────────────────────────────────────

/**
 * Fetch a session the caller may use. Guest sessions are reachable with their
 * (unguessable) UUID; sessions owned by a user only by that user. Anything
 * else is reported as "not found" so IDs cannot be probed.
 */
export async function getAccessibleSession(sessionId: string, user: PublicUser | undefined): Promise<ChatSession> {
  const { data, error } = await supabaseAdmin.from('chat_sessions').select('*').eq('id', sessionId).maybeSingle();
  if (error) throw ApiError.internal('A database error occurred');
  if (!data || (data.user_id && data.user_id !== user?.id)) throw ApiError.notFound('Chat session not found');
  return data;
}

export async function startSession(user: PublicUser | undefined, lang: Lang) {
  const state: ChatState = { lang };
  const session = await db(
    supabaseAdmin
      .from('chat_sessions')
      .insert({ user_id: user?.id ?? null, state: state as unknown as Json })
      .select('*')
      .single(),
    'Create chat session',
  );
  const greeting = await insertMessage({ session_id: session.id, role: 'assistant', content: GREETING[lang] });
  return {
    sessionId: session.id,
    messages: [toClientMessage(greeting)].filter(Boolean) as ClientMessage[],
    chips: chipsFor(state),
    remaining: remainingMessages(0),
    max: env.CHAT_MAX_MESSAGES_PER_SESSION,
  };
}

/** Everything the widget needs to (re)draw a conversation. */
export async function history(session: ChatSession) {
  const rows = await loadMessages(session.id);
  const state = readState(session);
  const userCount = rows.filter((r) => r.role === 'user').length;
  return {
    sessionId: session.id,
    messages: rows.map(toClientMessage).filter(Boolean) as ClientMessage[],
    chips: chipsFor(state),
    remaining: remainingMessages(userCount),
    max: env.CHAT_MAX_MESSAGES_PER_SESSION,
    state: {
      hasLocation: Boolean(state.location),
      hasPhoto: Boolean(state.imageUrl),
      hasDraft: Boolean(state.draft),
      complaintId: state.complaintId ?? null,
    },
  };
}

// ─── Mapping rows → browser / OpenAI ────────────────────────────────────────

export function toClientMessage(row: ChatMessage): ClientMessage | null {
  const meta = readMeta(row);
  if (row.role === 'user') {
    return {
      id: row.id,
      role: 'user',
      text: meta.text ?? row.content,
      location: meta.location ?? null,
      image: meta.image ?? null,
      createdAt: row.created_at,
    };
  }
  if (row.role === 'assistant') {
    if (meta.card) {
      return { id: row.id, role: 'card', card: meta.card, text: row.content, data: meta.data ?? {}, createdAt: row.created_at };
    }
    if (!row.content.trim()) return null; // pure tool-call turn
    return { id: row.id, role: 'assistant', text: row.content, createdAt: row.created_at };
  }
  if (row.role === 'tool' && meta.card) {
    return { id: row.id, role: 'card', card: meta.card, data: meta.data ?? {}, createdAt: row.created_at };
  }
  return null;
}

/**
 * Convert stored rows into OpenAI messages. Assistant turns whose tool calls
 * are not all answered (e.g. the request was interrupted) are dropped together
 * with their partial tool replies, so the API never rejects the history.
 */
function toModelMessages(rows: ChatMessage[]): ChatCompletionMessageParam[] {
  const out: ChatCompletionMessageParam[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.role === 'user') out.push({ role: 'user', content: row.content });
    else if (row.role === 'assistant') {
      const calls = (row.tool_calls ?? null) as ChatCompletionMessageFunctionToolCall[] | null;
      if (calls && calls.length) {
        const replies: ChatCompletionMessageParam[] = [];
        let j = i + 1;
        while (j < rows.length && rows[j].role === 'tool') {
          replies.push({ role: 'tool', tool_call_id: readMeta(rows[j]).tool_call_id ?? '', content: rows[j].content });
          j++;
        }
        const answered = new Set(replies.map((r) => (r as { tool_call_id: string }).tool_call_id));
        if (calls.every((c) => answered.has(c.id))) {
          out.push({ role: 'assistant', content: row.content || null, tool_calls: calls });
          out.push(...replies);
        }
        i = j - 1;
      } else if (row.content.trim()) {
        out.push({ role: 'assistant', content: row.content });
      }
    }
    // stray tool rows (without a preceding call) and system rows are skipped
  }
  // Keep the tail, but never start in the middle of a tool exchange.
  let start = Math.max(0, out.length - HISTORY_LIMIT);
  while (start < out.length && out[start].role === 'tool') start++;
  return out.slice(start);
}

/** Per-turn facts from the app (not the user) that the model may rely on. */
function contextNote(state: ChatState, user: PublicUser | undefined): string {
  const loc = state.location;
  const lines = [
    'App context (facts from the app, not from the user):',
    `- Interface language: ${state.lang === 'en' ? 'English' : 'Bengali'}.`,
    user ? `- User: logged in as ${user.name.split(' ')[0]}.` : '- User: guest (they will be asked to log in when they press Confirm & Submit).',
    loc
      ? `- Location: ${loc.latitude.toFixed(6)}, ${loc.longitude.toFixed(6)}${loc.address ? ` (${loc.address})` : ''} via ${loc.source === 'gps' ? 'GPS share' : 'address lookup'}.`
      : '- Location: not provided yet.',
    `- Photo: ${state.imageUrl ? 'attached' : 'not attached'}.`,
    state.draft ? `- A summary card is currently shown for: "${state.draft.title}" (${state.draft.category}).` : '- Summary card: not shown yet.',
    state.complaintId ? `- This chat already submitted complaint ${state.complaintId}.` : '- Nothing has been submitted from this chat.',
  ];
  return lines.join('\n');
}

// ─── Tools ──────────────────────────────────────────────────────────────────

const draftArgsSchema = z.object({
  title: z.string(),
  description: z.string(),
  category: z.string(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  address: z.string().optional(),
  imageUrl: z.string().optional(),
});

interface ToolOutcome {
  /** JSON returned to the model. */
  result: Record<string, unknown>;
  /** Optional card rendered in the chat (persisted in meta). */
  card?: { kind: ChatCardKind; data: Record<string, unknown> };
}

async function runTool(
  call: ChatCompletionMessageFunctionToolCall,
  session: ChatSession,
  state: ChatState,
  sink: ChatSink,
): Promise<ToolOutcome> {
  let args: Record<string, unknown>;
  try {
    args = call.function.arguments ? (JSON.parse(call.function.arguments) as Record<string, unknown>) : {};
  } catch {
    return { result: { ok: false, error: 'invalid_arguments', note: 'Arguments were not valid JSON. Try again.' } };
  }

  switch (call.function.name) {
    case 'get_user_location': {
      if (state.location) {
        return { result: { available: true, ...state.location } };
      }
      sink.send({ type: 'action', request: 'location' });
      return {
        result: {
          available: false,
          note: 'The user has not shared GPS yet. The "Share Location" button is now highlighted. Ask them to tap it, or to type the area / address instead.',
        },
      };
    }

    case 'reverse_geocode': {
      const text = sanitizeChatText(String(args.address_text ?? ''), 200);
      if (text.length < 2) return { result: { found: false, note: 'Ask the user for the address or area name.' } };
      const [best] = await searchPlaces(text, state.lang);
      if (!best) {
        return {
          result: {
            found: false,
            note: 'No match found. Ask for a nearby landmark / area name, or ask them to tap "Share Location".',
          },
        };
      }
      state.location = { latitude: best.lat, longitude: best.lng, address: best.label.slice(0, 500), source: 'geocode' };
      state.draft = null; // location changed → any previous summary is stale
      await saveState(session.id, state);
      return {
        result: { found: true, latitude: best.lat, longitude: best.lng, formattedAddress: best.label },
        card: { kind: 'geocode', data: { query: text, ...state.location } },
      };
    }

    case 'create_complaint': {
      if (state.complaintId) {
        return {
          result: {
            ok: false,
            error: 'already_submitted',
            note: 'This chat already submitted a complaint. Offer the "New chat" button for another problem.',
          },
        };
      }
      if (!state.location) {
        sink.send({ type: 'action', request: 'location' });
        return {
          result: {
            ok: false,
            error: 'location_missing',
            note: 'No location yet. Ask the user to tap "Share Location" or type the address (then call reverse_geocode).',
          },
        };
      }
      const parsedArgs = draftArgsSchema.safeParse(args);
      if (!parsedArgs.success) {
        return { result: { ok: false, error: 'invalid_arguments', note: 'title, description and category are required.' } };
      }
      const a = parsedArgs.data;
      // Coordinates always come from the app-side location, never from the model.
      const candidate = {
        title: sanitizeChatText(a.title, 150),
        description: sanitizeChatText(a.description, 3000),
        category: a.category.toUpperCase(),
        latitude: state.location.latitude,
        longitude: state.location.longitude,
        address: sanitizeChatText(a.address ?? '', 500) || state.location.address || undefined,
      };
      const checked = createComplaintSchema.safeParse(candidate);
      if (!checked.success) {
        const issues = Object.fromEntries(checked.error.issues.map((i) => [i.path.join('.'), i.message]));
        return { result: { ok: false, error: 'validation_failed', issues, note: 'Ask the user for the missing details, then call create_complaint again.' } };
      }
      const draft: ChatDraft = {
        ...checked.data,
        address: checked.data.address ?? null,
        imageUrl: state.imageUrl ?? null,
      };
      state.draft = draft;
      await saveState(session.id, state);
      return {
        result: {
          ok: true,
          status: 'awaiting_user_confirmation',
          note: 'A summary card with "Confirm & Submit" and "Edit" is now shown. In one short sentence ask the user to review it and press Confirm & Submit. Do not say it is submitted.',
        },
        card: { kind: 'summary', data: draftCardData(draft) },
      };
    }

    default:
      return { result: { ok: false, error: 'unknown_tool' } };
  }
}

// ─── The streamed turn ──────────────────────────────────────────────────────

/** Persist the user's turn (text and/or GPS share and/or photo marker). */
export async function addUserMessage(
  session: ChatSession,
  input: { text: string; location?: { latitude: number; longitude: number } | null; photo?: boolean },
  lang: Lang,
): Promise<{ message: ClientMessage; state: ChatState }> {
  const state = readState(session);
  state.lang = lang;
  const parts: string[] = [];
  if (input.text) parts.push(input.text);

  let location: MessageMeta['location'] = null;
  if (input.location) {
    const address = await reverseGeocode(input.location.latitude, input.location.longitude, lang);
    state.location = { ...input.location, address, source: 'gps' };
    state.draft = null; // a new location invalidates an earlier summary
    location = { ...input.location, address };
    parts.push(
      `[Shared GPS location: ${input.location.latitude.toFixed(6)}, ${input.location.longitude.toFixed(6)}${address ? ` — ${address}` : ''}]`,
    );
  }
  let image: string | null = null;
  if (input.photo && state.imageUrl) {
    image = state.imageUrl;
    parts.push('[Photo attached]');
  }
  if (!parts.length) throw ApiError.badRequest('Message is empty');

  const row = await insertMessage({
    session_id: session.id,
    role: 'user',
    content: parts.join('\n'),
    meta: { text: input.text, location, image } as unknown as Json,
  });
  await saveState(session.id, state);
  return { message: toClientMessage(row)!, state };
}

/** A tool call assembled from streamed deltas. */
interface StreamedCall {
  id: string;
  name: string;
  args: string;
  /** Provider-specific data to echo back (Gemini thought signatures). */
  extra?: unknown;
}

/**
 * Provider-specific request options.
 * - OpenAI: one tool call at a time, short and focused replies.
 * - Gemini: its thinking tokens count toward the output limit, so thinking is
 *   kept low and the limit higher; temperature stays at Gemini's default, as
 *   Google recommends for its reasoning models.
 */
function providerParams() {
  if (env.aiProvider === 'gemini') {
    return { reasoning_effort: 'low' as const, max_completion_tokens: 4096 };
  }
  return { parallel_tool_calls: false, temperature: 0.4, max_completion_tokens: 600 };
}

/**
 * Run the model (streaming) until it produces a final answer, executing tool
 * calls in between. Tokens and cards are pushed to `sink` as they arrive.
 */
export async function streamReply(session: ChatSession, state: ChatState, user: PublicUser | undefined, sink: ChatSink) {
  const openai = getOpenAI();

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const rows = await loadMessages(session.id);
    const messages: ChatCompletionMessageParam[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'system', content: contextNote(state, user) },
      ...toModelMessages(rows),
    ];

    const stream = await openai.chat.completions.create(
      {
        model: env.aiModel,
        messages,
        tools: TOOLS,
        tool_choice: 'auto',
        stream: true,
        ...providerParams(),
      },
      { signal: sink.signal },
    );

    let text = '';
    const calls = new Map<number | string, StreamedCall>();
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;
      if (!delta) continue;
      if (delta.content) {
        text += delta.content;
        sink.send({ type: 'token', text: delta.content });
      }
      (delta.tool_calls ?? []).forEach((tc, position) => {
        // OpenAI streams calls in fragments keyed by `index`; Gemini usually
        // sends each call whole and may omit the index.
        const key = typeof tc.index === 'number' ? tc.index : (tc.id ?? `pos${position}`);
        const current = calls.get(key) ?? { id: '', name: '', args: '' };
        if (tc.id) current.id = tc.id;
        if (tc.function?.name) current.name += tc.function.name;
        if (tc.function?.arguments) current.args += tc.function.arguments;
        // Gemini attaches a thought signature here that must be sent back unchanged.
        const extra = (tc as { extra_content?: unknown }).extra_content;
        if (extra) current.extra = extra;
        calls.set(key, current);
      });
    }

    if (!calls.size) {
      if (text.trim()) await insertMessage({ session_id: session.id, role: 'assistant', content: text.trim() });
      return;
    }

    // Persist the assistant's tool-call turn, then answer every call.
    const toolCalls: ChatCompletionMessageFunctionToolCall[] = [...calls.values()].map((c) => ({
      id: c.id || `call_${crypto.randomUUID().replace(/-/g, '')}`,
      type: 'function',
      function: { name: c.name, arguments: c.args || '{}' },
      ...(c.extra ? { extra_content: c.extra } : {}),
    }));
    await insertMessage({
      session_id: session.id,
      role: 'assistant',
      content: text.trim(),
      tool_calls: toolCalls as unknown as Json,
    });

    for (const call of toolCalls) {
      sink.send({ type: 'tool', name: call.function.name, status: 'start' });
      let outcome: ToolOutcome;
      try {
        outcome = await runTool(call, session, state, sink);
      } catch (err) {
        logger.warn('Chat tool failed', { tool: call.function.name, message: (err as Error).message });
        outcome = { result: { ok: false, error: 'tool_failed', note: 'Something went wrong; apologise briefly and continue.' } };
      }
      const row = await insertMessage({
        session_id: session.id,
        role: 'tool',
        content: JSON.stringify(outcome.result),
        meta: {
          tool_call_id: call.id,
          name: call.function.name,
          ...(outcome.card ? { card: outcome.card.kind, data: outcome.card.data } : {}),
        } as unknown as Json,
      });
      const card = outcome.card ? toClientMessage(row) : null;
      if (card && outcome.card?.kind === 'summary') sink.send({ type: 'summary', card });
      sink.send({ type: 'tool', name: call.function.name, status: 'done', card: outcome.card?.kind === 'summary' ? null : card });
    }
  }
  logger.warn('Chat turn hit the tool-round limit', { sessionId: session.id });
}

/** Re-read the session state after a turn (tools may have changed it). */
export async function refreshState(sessionId: string): Promise<ChatState> {
  const session = await db(supabaseAdmin.from('chat_sessions').select('*').eq('id', sessionId).single(), 'Load chat session');
  return readState(session);
}

// ─── Photo + confirm ────────────────────────────────────────────────────────

export async function attachPhoto(session: ChatSession, file: Express.Multer.File) {
  const state = readState(session);
  if (state.complaintId) throw ApiError.conflict('Complaint already submitted from this chat');
  const imageUrl = await uploadComplaintImage(file);
  // The previous photo was never used by a complaint (nothing submitted yet).
  if (state.imageUrl) await deleteComplaintImage(state.imageUrl);
  state.imageUrl = imageUrl;
  if (state.draft) state.draft.imageUrl = imageUrl;
  await saveState(session.id, state);
  return { imageUrl };
}

const confirming = new Set<string>(); // guards against double clicks (per instance)

export async function confirm(session: ChatSession, user: PublicUser | undefined, lang: Lang) {
  if (!user) throw new ApiError(401, 'Please log in to submit your complaint', { needsAuth: true });
  const state = readState(session);
  if (state.complaintId) {
    return { complaintId: state.complaintId, url: `/complaint/${state.complaintId}`, alreadySubmitted: true, message: null };
  }
  if (!state.draft) throw ApiError.badRequest('Nothing to submit yet');
  if (confirming.has(session.id)) throw ApiError.conflict('Your complaint is already being submitted');

  confirming.add(session.id);
  try {
    const d = state.draft;
    const complaint = await complaintService.create(
      user,
      { title: d.title, description: d.description, category: d.category, latitude: d.latitude, longitude: d.longitude, address: d.address ?? undefined },
      undefined,
      { existingImageUrl: d.imageUrl },
    );
    state.complaintId = complaint.id;
    state.draft = null;
    await saveState(session.id, state, { complaint_id: complaint.id, ...(session.user_id ? {} : { user_id: user.id }) });

    const row = await insertMessage({
      session_id: session.id,
      role: 'assistant',
      content: translate(lang, 'chat.successText', { id: complaint.id }),
      meta: { card: 'success', data: { complaintId: complaint.id, title: complaint.title } } as unknown as Json,
    });
    return { complaintId: complaint.id, url: `/complaint/${complaint.id}`, alreadySubmitted: false, message: toClientMessage(row) };
  } finally {
    confirming.delete(session.id);
  }
}
