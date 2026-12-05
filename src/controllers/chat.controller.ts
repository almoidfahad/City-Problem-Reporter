/**
 * AI complaint assistant endpoints.
 *
 *  POST /api/chat/start               → new session + greeting
 *  POST /api/chat/message             → user turn, assistant reply streamed via SSE
 *  POST /api/chat/confirm             → create the complaint from the session draft
 *  POST /api/chat/upload              → photo for the complaint (multipart "image")
 *  GET  /api/chat/history/:sessionId  → previous messages + current state
 *
 * Everything that can fail *before* streaming (validation, ownership, limits)
 * is answered with the usual JSON shape and status code; once the SSE stream
 * is open, failures are sent as an `error` event with the fallback text.
 */
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { translate, type Lang } from '../i18n';
import { validated } from '../middlewares/validate';
import * as chatService from '../services/chat.service';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';
import { sendSuccess } from '../utils/response';
import type { ChatMessageInput } from '../validators/chat.validator';

const langOf = (res: Response): Lang => (res.locals.lang === 'en' ? 'en' : 'bn');

/** 503 for every chat endpoint when no OpenAI key is configured. */
export function requireChatEnabled(_req: Request, _res: Response, next: NextFunction) {
  if (!env.chatEnabled) return next(ApiError.unavailable('The assistant is not available right now'));
  return next();
}

export async function start(req: Request, res: Response) {
  const data = await chatService.startSession(req.user, langOf(res));
  return sendSuccess(res, data, 'Chat started', 201);
}

export async function history(req: Request, res: Response) {
  const { sessionId } = validated<{ sessionId: string }>(req, 'params');
  const session = await chatService.getAccessibleSession(sessionId, req.user);
  return sendSuccess(res, await chatService.history(session), 'Chat history');
}

export async function message(req: Request, res: Response) {
  const input = validated<ChatMessageInput>(req, 'body');
  const lang = langOf(res);
  const session = await chatService.getAccessibleSession(input.sessionId, req.user);

  const used = await chatService.countUserMessages(session.id);
  if (used >= env.CHAT_MAX_MESSAGES_PER_SESSION) {
    throw new ApiError(429, 'This chat has reached its message limit. Start a new chat or use the report form.', {
      limitReached: true,
    });
  }

  const text = chatService.sanitizeChatText(input.message);
  if (!text && !input.location && !input.photo) throw ApiError.badRequest('Message is empty');
  const { message: userMessage, state } = await chatService.addUserMessage(
    session,
    { text, location: input.location ?? null, photo: input.photo },
    lang,
  );

  // ── Open the SSE stream ──
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // disable proxy buffering (nginx & co.)
  res.flushHeaders();

  const abort = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) abort.abort(); // browser closed the panel / navigated away
  });
  const write = (event: string, data: unknown) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const remaining = chatService.remainingMessages(used + 1);
  write('meta', { userMessage, remaining });

  try {
    await chatService.streamReply(session, state, req.user, {
      signal: abort.signal,
      send: (event) => {
        const { type, ...data } = event;
        write(type, data);
      },
    });
    const finalState = await chatService.refreshState(session.id);
    write('done', { chips: chatService.chipsFor(finalState), remaining });
  } catch (err) {
    if (abort.signal.aborted) {
      logger.info('Chat stream aborted by client', { sessionId: session.id });
    } else {
      logger.error('Chat turn failed', { sessionId: session.id, message: (err as Error).message });
      write('error', { message: translate(lang, 'chat.fallback'), fallbackUrl: '/complaints/new' });
    }
  } finally {
    res.end();
  }
}

export async function upload(req: Request, res: Response) {
  const { sessionId } = validated<{ sessionId: string }>(req, 'body');
  if (!req.file) throw ApiError.unprocessable('Validation failed', { image: 'Choose a photo to upload' });
  const session = await chatService.getAccessibleSession(sessionId, req.user);
  const data = await chatService.attachPhoto(session, req.file);
  return sendSuccess(res, data, 'Photo uploaded', 201);
}

export async function confirm(req: Request, res: Response) {
  const { sessionId } = validated<{ sessionId: string }>(req, 'body');
  const session = await chatService.getAccessibleSession(sessionId, req.user);
  const data = await chatService.confirm(session, req.user, langOf(res));
  return sendSuccess(res, data, 'Complaint submitted successfully', data.alreadySubmitted ? 200 : 201);
}
