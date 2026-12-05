/**
 * Standard API response helpers.
 * Shape: { success: boolean, message: string, data?: any, errors?: any }
 */
import type { Response } from 'express';
import { localizeApiMessage } from '../i18n/api-messages';
import { DEFAULT_LANG, isLang } from '../i18n';

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  errors?: unknown;
}

/** Visitor's UI language: the `lang` cookie (set by /lang/:code), else the app default. */
function langOf(res: Response): string {
  const cookieLang = (res.req as { cookies?: Record<string, string> } | undefined)?.cookies?.lang;
  return isLang(cookieLang) ? cookieLang : DEFAULT_LANG;
}

export function sendSuccess<T>(res: Response, data: T, message = 'OK', status = 200) {
  const body: ApiResponse<T> = { success: true, message: localizeApiMessage(message, langOf(res)), data };
  return res.status(status).json(body);
}

export function sendError(res: Response, status: number, message: string, errors?: unknown) {
  const body: ApiResponse = { success: false, message: localizeApiMessage(message, langOf(res)) };
  if (errors !== undefined) body.errors = errors;
  return res.status(status).json(body);
}
