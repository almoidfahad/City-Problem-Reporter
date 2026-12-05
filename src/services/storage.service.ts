/**
 * Supabase Storage service.
 * Images arrive as in-memory buffers (Multer memoryStorage), are compressed
 * with sharp and uploaded straight to Supabase Storage — nothing touches disk.
 */
import crypto from 'node:crypto';
import sharp from 'sharp';
import { supabaseAdmin } from '../config/supabase';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';

const COMPLAINT_BUCKET = env.UPLOAD_BUCKET;
const AVATAR_BUCKET = env.AVATAR_BUCKET;

type UploadableFile = Pick<Express.Multer.File, 'buffer' | 'mimetype' | 'size'>;

/** Re-encode an image buffer to WebP. Throws a 400 if the bytes are not a real image. */
async function toWebp(
  buffer: Buffer,
  opts: { width: number; height?: number; fit?: keyof sharp.FitEnum; quality?: number },
): Promise<Buffer> {
  try {
    return await sharp(buffer, { failOn: 'error', limitInputPixels: 40_000_000 })
      .rotate() // respect EXIF orientation, then strip metadata (incl. GPS EXIF)
      .resize({
        width: opts.width,
        height: opts.height,
        fit: opts.fit ?? 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: opts.quality ?? 80 })
      .toBuffer();
  } catch (err) {
    logger.warn('sharp could not process upload', { message: (err as Error).message });
    throw ApiError.badRequest('The uploaded file is not a valid image');
  }
}

async function uploadBuffer(bucket: string, path: string, buffer: Buffer): Promise<string> {
  try {
    const { error } = await supabaseAdmin.storage.from(bucket).upload(path, buffer, {
      contentType: 'image/webp',
      cacheControl: '31536000', // file names are random UUIDs → safe to cache forever
      upsert: false,
    });
    if (error) {
      logger.error('Supabase Storage upload failed', { bucket, message: error.message });
      throw ApiError.unavailable('Could not upload the image. Please try again.');
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    logger.error('Supabase Storage unreachable', { message: (err as Error).message });
    throw ApiError.unavailable('Image storage is temporarily unreachable.');
  }
  const { publicUrl } = supabaseAdmin.storage.from(bucket).getPublicUrl(path).data;
  // Local Supabase: store a same-origin path so browsers load it through the
  // app's storage proxy instead of an unreachable 127.0.0.1 address.
  return env.supabaseIsLocal ? new URL(publicUrl).pathname : publicUrl;
}

/** Extract the object path inside `bucket` from a Supabase public URL. */
export function pathFromPublicUrl(url: string, bucket: string): string | null {
  try {
    // The base only matters for same-origin paths stored in local development.
    const { pathname } = new URL(url, 'http://localhost');
    const marker = `/storage/v1/object/public/${bucket}/`;
    const idx = pathname.indexOf(marker);
    if (idx === -1) return null;
    return decodeURIComponent(pathname.slice(idx + marker.length));
  } catch {
    return null;
  }
}

async function removeByUrl(url: string | null | undefined, bucket: string): Promise<void> {
  if (!url) return;
  const path = pathFromPublicUrl(url, bucket);
  if (!path) return; // external / seeded URL — nothing to delete
  try {
    const { error } = await supabaseAdmin.storage.from(bucket).remove([path]);
    if (error) logger.warn('Failed to delete storage object', { bucket, path, message: error.message });
  } catch (err) {
    // Deleting an orphaned image must never break the main request.
    logger.warn('Storage delete threw', { bucket, path, message: (err as Error).message });
  }
}

/**
 * Compress (max 1600px wide, WebP q80) and upload a complaint photo.
 * @returns the public URL of the stored image
 */
export async function uploadComplaintImage(file: UploadableFile): Promise<string> {
  const buffer = await toWebp(file.buffer, { width: 1600, quality: 80 });
  const now = new Date();
  // Folder per year/month keeps the bucket browsable in the dashboard.
  const path = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${crypto.randomUUID()}.webp`;
  return uploadBuffer(COMPLAINT_BUCKET, path, buffer);
}

/** Delete a complaint photo given its public URL (no-op for foreign URLs). */
export async function deleteComplaintImage(url: string): Promise<void> {
  await removeByUrl(url, COMPLAINT_BUCKET);
}

/** Square-crop (256×256) and upload a profile picture to the avatars bucket. */
export async function uploadAvatar(file: UploadableFile, userId: string): Promise<string> {
  const buffer = await toWebp(file.buffer, { width: 256, height: 256, fit: 'cover', quality: 82 });
  return uploadBuffer(AVATAR_BUCKET, `${userId}/${crypto.randomUUID()}.webp`, buffer);
}

export async function deleteAvatar(url: string | null | undefined): Promise<void> {
  await removeByUrl(url, AVATAR_BUCKET);
}

/**
 * Make sure both buckets exist (public read). Safe to call repeatedly —
 * used by the seed script and at server start-up. Never throws.
 */
export async function ensureBuckets(): Promise<void> {
  const wanted = [
    { id: COMPLAINT_BUCKET, limit: 5 * 1024 * 1024 },
    { id: AVATAR_BUCKET, limit: 2 * 1024 * 1024 },
  ];
  try {
    const { data, error } = await supabaseAdmin.storage.listBuckets();
    if (error) {
      logger.warn(`Could not list storage buckets: ${error.message}`);
      return;
    }
    const existing = new Set((data ?? []).map((b) => b.id));
    for (const bucket of wanted) {
      if (existing.has(bucket.id)) continue;
      const { error: createError } = await supabaseAdmin.storage.createBucket(bucket.id, {
        public: true,
        fileSizeLimit: bucket.limit,
        allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
      });
      if (createError) logger.warn(`Could not create bucket "${bucket.id}": ${createError.message}`);
      else logger.info(`Created public storage bucket "${bucket.id}"`);
    }
  } catch (err) {
    logger.warn(`Storage bucket check skipped: ${(err as Error).message}`);
  }
}
