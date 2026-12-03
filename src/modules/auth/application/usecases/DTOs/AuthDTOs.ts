import type { Account } from '@modules/users/contract/Accounts';

/** The device a session is created from. Empty strings when unknown. */
interface ClientInfo {
  deviceId: string;
  userAgent: string;
  ipAddress: string;
}

/** The token pair handed to the client. */
interface TokensOutput {
  accessToken: string;
  refreshToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
}

/**
 * The result of a successful sign-in or registration. `tokens` is null when the account was created
 * but may not sign in yet (its email is not confirmed).
 */
interface SessionOutput {
  account: Account;
  tokens: TokensOutput | null;
}

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  client: ClientInfo;
}

interface LoginInput {
  email: string;
  password: string;
  client: ClientInfo;
}

interface RefreshTokenInput {
  refreshToken: string;
  client: ClientInfo;
}

/** Identifies the session being closed; the values come from the authenticated principal. */
interface LogoutInput {
  userId: number;
  tokenId: string;
  tokenExpiresAt: Date;
}

interface ConfirmEmailInput {
  token: string;
}

interface ForgotPasswordInput {
  email: string;
}

interface ResendVerificationInput {
  email: string;
}

interface ResetPasswordInput {
  token: string;
  newPassword: string;
}

interface ChangePasswordInput {
  userId: number;
  currentPassword: string;
  newPassword: string;
}

/** The raw access token of a request. */
interface AuthenticateInput {
  accessToken: string;
}

export type {
  AuthenticateInput,
  ChangePasswordInput,
  ClientInfo,
  ConfirmEmailInput,
  ForgotPasswordInput,
  LoginInput,
  LogoutInput,
  RefreshTokenInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  SessionOutput,
  TokensOutput,
};
