/**
 * Rate limiters.
 *  • apiLimiter  – 100 requests / 15 min / IP across the whole API
 *  • authLimiter – 10 failed attempts / 15 min / IP on /api/auth/* (brute-force guard)
 *  • pageLimiter – generous limit for server-rendered pages
 *  • chatMessageLimiter – CHAT_MAX_MESSAGES_PER_HOUR (50) assistant messages / hour / user (IP for guests)
 *  • chatStartLimiter   – 20 new chat sessions / hour / user (IP for guests)
 */
import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env';
import { sendError } from '../utils/response';

const FIFTEEN_MIN = 15 * 60 * 1000;

export const apiLimiter = rateLimit({
  windowMs: FIFTEEN_MIN,
  limit: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => sendError(res, 429, 'Too many requests, please try again in a few minutes.'),
});

export const authLimiter = rateLimit({
  windowMs: FIFTEEN_MIN,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true, // only failed logins / registrations count
  handler: (_req, res) => sendError(res, 429, 'Too many authentication attempts. Please wait 15 minutes.'),
});

export const pageLimiter = rateLimit({
  windowMs: FIFTEEN_MIN,
  limit: 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

const ONE_HOUR = 60 * 60 * 1000;

/** Logged-in users are limited per account, guests per IP (IPv6 /56 subnet). */
const userOrIpKey = (req: Request) => (req.user ? `user:${req.user.id}` : `ip:${ipKeyGenerator(req.ip ?? '0.0.0.0')}`);

export const chatMessageLimiter = rateLimit({
  windowMs: ONE_HOUR,
  limit: env.CHAT_MAX_MESSAGES_PER_HOUR,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  handler: (_req, res) => sendError(res, 429, 'Too many chat messages. Please try again in an hour or use the report form.', { limitReached: true }),
});

export const chatStartLimiter = rateLimit({
  windowMs: ONE_HOUR,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: userOrIpKey,
  handler: (_req, res) => sendError(res, 429, 'Too many new chats. Please try again later.'),
});
