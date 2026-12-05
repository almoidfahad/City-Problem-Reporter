/**
 * Zod schemas for complaint & admin endpoints.
 * Multipart bodies arrive as strings, so numbers are coerced.
 */
import { z } from 'zod';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  USER_ROLES,
} from '../types/supabase.types';

const categoryEnum = z.enum(COMPLAINT_CATEGORIES, { message: 'Choose a valid category' });
const statusEnum = z.enum(COMPLAINT_STATUSES, { message: 'Choose a valid status' });
const priorityEnum = z.enum(COMPLAINT_PRIORITIES, { message: 'Choose a valid priority' });

/** Treat empty strings from query strings / forms as "not provided". */
const emptyToUndefined = (v: unknown) => (v === '' || v === null ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(emptyToUndefined, schema.optional());

const latitude = z.coerce
  .number({ message: 'Latitude is required' })
  .min(-90, 'Invalid latitude')
  .max(90, 'Invalid latitude');
const longitude = z.coerce
  .number({ message: 'Longitude is required' })
  .min(-180, 'Invalid longitude')
  .max(180, 'Invalid longitude');

const title = z.string({ message: 'Title is required' }).trim().min(5, 'Title must be at least 5 characters').max(150, 'Title must be at most 150 characters');
const description = z
  .string({ message: 'Description is required' })
  .trim()
  .min(15, 'Description must be at least 15 characters')
  .max(3000, 'Description must be at most 3000 characters');
const address = z.string().trim().max(500, 'Address is too long');

export const idParamSchema = z.object({
  id: z.uuid({ message: 'Invalid complaint ID' }),
});

export const userIdParamSchema = z.object({
  id: z.uuid({ message: 'Invalid user ID' }),
});

export const createComplaintSchema = z.object({
  title,
  description,
  category: categoryEnum,
  latitude,
  longitude,
  address: optional(address),
});

export const updateComplaintSchema = z
  .object({
    title: optional(title),
    description: optional(description),
    category: optional(categoryEnum),
    latitude: optional(latitude),
    longitude: optional(longitude),
    address: optional(address),
  })
  .refine((d) => (d.latitude === undefined) === (d.longitude === undefined), {
    path: ['latitude'],
    message: 'Latitude and longitude must be updated together',
  });

const page = z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(10_000).default(1));
const limit = (max: number, def: number) => z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(max).default(def));
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

export const listComplaintsQuerySchema = z.object({
  page,
  limit: limit(50, 12),
  status: optional(statusEnum),
  category: optional(categoryEnum),
  q: optional(z.string().trim().max(100)),
  sort: z.preprocess(emptyToUndefined, z.enum(['newest', 'oldest']).default('newest')),
});

export const mapQuerySchema = z.object({
  status: optional(statusEnum),
  category: optional(categoryEnum),
});

export const adminListQuerySchema = z.object({
  page,
  limit: limit(100, 20),
  status: optional(statusEnum),
  category: optional(categoryEnum),
  priority: optional(priorityEnum),
  q: optional(z.string().trim().max(100)),
  from: optional(isoDate),
  to: optional(isoDate),
  sort: z.preprocess(
    emptyToUndefined,
    z.enum(['created_at', 'updated_at', 'priority', 'status', 'title', 'category']).default('created_at'),
  ),
  order: z.preprocess(emptyToUndefined, z.enum(['asc', 'desc']).default('desc')),
});

export const adminUpdateComplaintSchema = z
  .object({
    status: optional(statusEnum),
    priority: optional(priorityEnum),
    admin_note: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(2000).nullable().optional()),
    note: optional(z.string().trim().max(1000)),
    rejection_reason: optional(z.string().trim().max(1000)),
  })
  .refine((d) => d.status !== undefined || d.priority !== undefined || d.admin_note !== undefined, {
    path: ['status'],
    message: 'Nothing to update',
  });
// Note: "a rejection reason is required" is enforced in the service, because it
// only applies when the status actually *changes* to REJECTED.

export const bulkStatusSchema = z
  .object({
    ids: z.array(z.uuid()).min(1, 'Select at least one complaint').max(100, 'At most 100 complaints at once'),
    status: statusEnum,
    note: optional(z.string().trim().max(1000)),
  })
  .refine((d) => d.status !== 'REJECTED' || Boolean(d.note), {
    path: ['note'],
    message: 'A rejection reason is required',
  });

export const adminUsersQuerySchema = z.object({
  page,
  limit: limit(100, 20),
  q: optional(z.string().trim().max(100)),
  role: optional(z.enum(USER_ROLES)),
  banned: optional(z.enum(['true', 'false'])),
});

export const roleSchema = z.object({
  role: z.enum(USER_ROLES, { message: 'Choose a valid role' }),
});

export const banSchema = z.object({
  banned: z.union([z.boolean(), z.enum(['true', 'false'])]).transform((v) => v === true || v === 'true'),
});

export const logsQuerySchema = z.object({
  page,
  limit: limit(100, 25),
});

export const geocodeReverseSchema = z.object({ lat: latitude, lng: longitude });
export const geocodeSearchSchema = z.object({ q: z.string().trim().min(2).max(120) });

export type CreateComplaintInput = z.infer<typeof createComplaintSchema>;
export type UpdateComplaintInput = z.infer<typeof updateComplaintSchema>;
export type ListComplaintsQuery = z.infer<typeof listComplaintsQuerySchema>;
export type AdminListQuery = z.infer<typeof adminListQuerySchema>;
export type AdminUpdateInput = z.infer<typeof adminUpdateComplaintSchema>;
export type BulkStatusInput = z.infer<typeof bulkStatusSchema>;
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
