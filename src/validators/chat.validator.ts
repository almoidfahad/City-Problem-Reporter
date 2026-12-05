/**
 * Zod schemas for the AI assistant endpoints (/api/chat/*).
 * Text is length-capped here and sanitised again in chat.service before it
 * is stored or sent to OpenAI.
 */
import { z } from 'zod';

const sessionId = z.uuid({ message: 'Invalid chat session' });

export const chatSessionParamSchema = z.object({ sessionId });

export const chatSessionBodySchema = z.object({ sessionId });

export const chatMessageSchema = z
  .object({
    sessionId,
    message: z.string().max(2000, 'Message is too long').optional().default(''),
    location: z
      .object({
        latitude: z.coerce.number().min(-90).max(90),
        longitude: z.coerce.number().min(-180).max(180),
      })
      .optional()
      .nullable(),
    photo: z.boolean().optional().default(false),
  })
  .refine((d) => d.message.trim().length > 0 || Boolean(d.location) || d.photo, {
    path: ['message'],
    message: 'Message is empty',
  });

export type ChatMessageInput = z.infer<typeof chatMessageSchema>;
