/**
 * Multer configuration — MEMORY storage so the buffer goes straight to
 * sharp → Supabase Storage. Size and MIME type are enforced here; the real
 * image content is verified again by sharp in storage.service.
 */
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { ApiError } from '../utils/ApiError';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

function createUploader(maxBytes: number) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 20, fieldSize: 64 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_MIME.has(file.mimetype)) return cb(null, true);
      return cb(ApiError.unprocessable('Validation failed', { image: 'Only JPG, PNG or WEBP images are allowed' }));
    },
  });
}

/** Translate Multer errors into friendly ApiErrors. */
function wrap(handler: RequestHandler, field: string, maxBytes: number): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    handler(req, res, (err?: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new ApiError(413, `Image is too large (max ${Math.round(maxBytes / 1024 / 1024)}MB)`, {
              [field]: `Max ${Math.round(maxBytes / 1024 / 1024)}MB`,
            }),
          );
        }
        if (err.code === 'LIMIT_UNEXPECTED_FILE') {
          return next(ApiError.badRequest(`Unexpected file field "${err.field}" — use "${field}"`));
        }
        return next(ApiError.badRequest(err.message));
      }
      return next(err);
    });
  };
}

/** Single complaint photo in field "image" (optional). */
export const uploadComplaintImage = wrap(createUploader(MAX_IMAGE_BYTES).single('image'), 'image', MAX_IMAGE_BYTES);

/** Single profile picture in field "avatar" (optional). */
export const uploadAvatarImage = wrap(createUploader(MAX_AVATAR_BYTES).single('avatar'), 'avatar', MAX_AVATAR_BYTES);
