/**
 * Global type augmentations for Express.
 */
import type { PublicUser } from './supabase.types';

declare global {
  namespace Express {
    interface Request {
      /** Authenticated user (set by auth middleware), password hash never included. */
      user?: PublicUser;
      /** Zod-parsed request data (set by the validate middleware). */
      validated: {
        body?: unknown;
        query?: unknown;
        params?: unknown;
      };
      /** Per-request CSP nonce for inline <script> tags. */
      cspNonce?: string;
    }
    interface Response {
      /** Queue a one-time flash message shown on the next rendered page. */
      flash: (type: FlashType, message: string) => void;
    }
  }

  type FlashType = 'success' | 'error' | 'info' | 'warning';
}

export {};
