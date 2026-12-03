import { emailField } from '@shared/infra/http/schemas/emailSchema';
import { z } from 'zod';

// Wire format (snake_case) matches the Go boilerplate. Missing fields default to '' like Go's body
// parser, so the use case answers with its own 400 message instead of a schema error.
const field = () => z.string().default('');

const registerBody = z.object({ name: field(), email: emailField(), password: field(), device_id: field() });
const loginBody = z.object({ email: emailField(), password: field(), device_id: field() });
// Optional bodies are `nullish`: Fastify hands the validator `null` when the request has no body.
/** Optional: in cookie mode the refresh token comes from the `refresh_token` cookie. */
const refreshBody = z.object({ refresh_token: field(), device_id: field() }).nullish();
const confirmEmailBody = z.object({ token: field() }).nullish();
const confirmEmailQuery = z.object({ token: z.string().optional() });
/** The token of an emailed link (GET pages). */
const linkTokenQuery = z.object({ token: z.string().optional() });
const forgotPasswordBody = z.object({ email: emailField() });
const resendVerificationBody = z.object({ email: emailField() });
const resetPasswordBody = z.object({ token: field(), new_password: field() });
const changePasswordBody = z.object({ current_password: field(), new_password: field() });

/** Same shape as GET /api/users/me. */
const userResponse = z.object({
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

const tokenPairResponse = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  /** Seconds until the access token expires. */
  expires_in: z.number(),
});

/**
 * In cookie mode (`X-Auth-Mode: cookie`) the tokens go in httpOnly cookies and `token_pair` is omitted.
 * Registration omits it too while the account email is not confirmed (REQUIRE_EMAIL_VERIFICATION).
 */
const sessionResponse = z.object({ user: userResponse, token_pair: tokenPairResponse.optional() });

/** `{ token_pair }`, or `{ message }` when the refresh token came from the cookie (cookie mode). */
const refreshResponse = z.object({ token_pair: tokenPairResponse.optional(), message: z.string().optional() });

type UserResponse = z.infer<typeof userResponse>;
type TokenPairResponse = z.infer<typeof tokenPairResponse>;
type SessionResponse = z.infer<typeof sessionResponse>;
type RefreshResponse = z.infer<typeof refreshResponse>;

export {
  changePasswordBody,
  confirmEmailBody,
  confirmEmailQuery,
  forgotPasswordBody,
  linkTokenQuery,
  loginBody,
  type RefreshResponse,
  refreshBody,
  refreshResponse,
  registerBody,
  resendVerificationBody,
  resetPasswordBody,
  type SessionResponse,
  sessionResponse,
  type TokenPairResponse,
  tokenPairResponse,
  type UserResponse,
  userResponse,
};
