/**
 * Zod schemas for authentication & profile endpoints.
 */
import { z } from 'zod';

const email = z
  .string({ message: 'Email is required' })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254, 'Email is too long')
  .pipe(z.email('Enter a valid email address'));

const strongPassword = z
  .string({ message: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters') // bcrypt limit
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[0-9]/, 'Password must contain a number');

/** Bangladeshi mobile (01XXXXXXXXX, optional +88) or a generic international number. */
const phoneNumber = z
  .string()
  .trim()
  .max(20)
  .regex(/^(\+?88)?01[3-9]\d{8}$|^\+?[1-9]\d{6,14}$/, 'Enter a valid mobile number (e.g. 01712345678)');

/** Registration: blank = not provided. */
const phone = phoneNumber.optional().or(z.literal('').transform(() => undefined));

/** Profile edit: blank = clear the stored number (null), absent = leave unchanged. */
const profilePhone = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  phoneNumber.nullable().optional(),
);

const name = z
  .string({ message: 'Name is required' })
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(80, 'Name must be at most 80 characters');

export const registerSchema = z
  .object({
    name,
    email,
    phone,
    password: strongPassword,
    confirmPassword: z.string().optional(),
  })
  .refine((d) => d.confirmPassword === undefined || d.confirmPassword === d.password, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export const loginSchema = z.object({
  email,
  password: z.string({ message: 'Password is required' }).min(1, 'Password is required').max(200),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(10).optional(),
});

const boolish = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0', 'on'])])
  .transform((v) => v === true || v === 'true' || v === '1' || v === 'on');

export const profileSchema = z
  .object({
    name: name.optional(),
    phone: profilePhone,
    currentPassword: z.string().max(200).optional().or(z.literal('').transform(() => undefined)),
    newPassword: strongPassword.optional().or(z.literal('').transform(() => undefined)),
    removeAvatar: boolish.optional(),
  })
  .refine((d) => !d.newPassword || Boolean(d.currentPassword), {
    path: ['currentPassword'],
    message: 'Enter your current password to set a new one',
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
