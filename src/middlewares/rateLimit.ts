/**
 * Rate limiters.
 *  • apiLimiter  – 100 requests / 15 min / IP across the whole API
 *  • authLimiter – 10 failed attempts / 15 min / IP on /api/auth/* (brute-force guard)
 *  • pageLimiter – generous limit for server-rendered pages
 */
import rateLimit from 'express-rate-limit';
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
