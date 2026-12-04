/**
 * Standard API response helpers.
 * Shape: { success: boolean, message: string, data?: any, errors?: any }
 */
import type { Response } from 'express';

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  errors?: unknown;
}

export function sendSuccess<T>(res: Response, data: T, message = 'OK', status = 200) {
  const body: ApiResponse<T> = { success: true, message, data };
  return res.status(status).json(body);
}

export function sendError(res: Response, status: number, message: string, errors?: unknown) {
  const body: ApiResponse = { success: false, message };
  if (errors !== undefined) body.errors = errors;
  return res.status(status).json(body);
}
