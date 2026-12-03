import { emailField } from '@shared/infra/http/schemas/emailSchema';
import { z } from 'zod';

// Wire format (snake_case) matches the Go boilerplate, so both APIs are interchangeable for clients.

const userIdParams = z.object({ id: z.coerce.number().int().positive() });

// Missing fields default to '' so the domain answers 400 ("Name and email are required"), as in Go.
const createUserBody = z.object({
  name: z.string().default(''),
  email: emailField(),
});

/** Width of the `img_url` column. */
const MAX_IMAGE_URL_LENGTH = 500;

/** Rendered by other people's browsers: https only (never `javascript:`, `data:` or plain http). */
function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.username === '' && url.password === '';
  } catch {
    return false;
  }
}

const updateMeBody = z.object({
  name: z.string().optional(),
  /** An https URL. An empty string removes the picture. */
  img_url: z
    .string()
    .max(MAX_IMAGE_URL_LENGTH)
    .refine(value => value === '' || isHttpsUrl(value), { message: 'img_url must be an https URL' })
    .optional(),
});

const userSummaryResponse = z.object({
  id: z.number(),
  name: z.string(),
  email: z.string(),
});

const profileResponse = z.object({
  id: z.number(),
  name: z.string(),
  email: z.string(),
  img_url: z.string().nullable(),
  admin: z.boolean(),
  active: z.boolean(),
  email_verified: z.boolean(),
  source: z.string(),
  metadata: z.unknown().optional(),
  last_access: z.iso.datetime().optional(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime().optional(),
});

type UserIdParams = z.infer<typeof userIdParams>;
type CreateUserBody = z.infer<typeof createUserBody>;
type UpdateMeBody = z.infer<typeof updateMeBody>;
type UserSummaryResponse = z.infer<typeof userSummaryResponse>;
type ProfileResponse = z.infer<typeof profileResponse>;

export {
  type CreateUserBody,
  createUserBody,
  type ProfileResponse,
  profileResponse,
  type UpdateMeBody,
  type UserIdParams,
  type UserSummaryResponse,
  updateMeBody,
  userIdParams,
  userSummaryResponse,
};
