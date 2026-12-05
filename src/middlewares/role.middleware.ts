/**
 * Role-based access control. Must run after requireAuth.
 * Citizens hitting /admin/* get a 403 (JSON for the API, an error page otherwise).
 */
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../types/supabase.types';
import { ApiError } from '../utils/ApiError';

export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden('Administrator access is required for this area'));
    }
    return next();
  };
}

export const requireAdmin = requireRole('ADMIN');
