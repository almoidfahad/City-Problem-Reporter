/**
 * OpenAI client singleton (server-side only).
 * The API key lives in the environment and is never sent to the browser —
 * every model call goes through /api/chat/*.
 */
import OpenAI from 'openai';
import { env } from './env';
import { ApiError } from '../utils/ApiError';

let client: OpenAI | null = null;

/** Lazily create the client so the app boots fine without an OpenAI key. */
export function getOpenAI(): OpenAI {
  if (!env.chatEnabled) throw ApiError.unavailable('The assistant is not available right now');
  if (!client) {
    client = new OpenAI({
      apiKey: env.OPENAI_API_KEY,
      baseURL: env.OPENAI_BASE_URL,
      timeout: 30_000, // a streamed turn normally starts within 1–2 s
      maxRetries: 1,
    });
  }
  return client;
}
