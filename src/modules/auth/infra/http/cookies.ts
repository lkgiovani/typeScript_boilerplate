import type { CookieSerializeOptions } from '@fastify/cookie';
import type { TokensOutput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import type { FastifyReply, FastifyRequest } from 'fastify';

const ACCESS_TOKEN_COOKIE = 'access_token';
const REFRESH_TOKEN_COOKIE = 'refresh_token';
/** The refresh token is sent back only to the endpoint that exchanges it. */
const REFRESH_COOKIE_PATH = '/auth/refresh';

interface SessionCookieConfig {
  accessMaxAgeSeconds: number;
  refreshMaxAgeSeconds: number;
}

const baseOptions: CookieSerializeOptions = { httpOnly: true, secure: true, sameSite: 'lax' };

/** Web clients ask for cookie-based delivery with `X-Auth-Mode: cookie`; API/mobile clients get the tokens in the body. */
function isCookieMode(request: FastifyRequest): boolean {
  return request.headers['x-auth-mode'] === 'cookie';
}

function setAuthCookies(reply: FastifyReply, tokens: TokensOutput, config: SessionCookieConfig): void {
  reply.setCookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...baseOptions,
    path: '/',
    maxAge: config.accessMaxAgeSeconds,
  });
  reply.setCookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...baseOptions,
    path: REFRESH_COOKIE_PATH,
    maxAge: config.refreshMaxAgeSeconds,
  });
}

function clearAuthCookies(reply: FastifyReply): void {
  reply.clearCookie(ACCESS_TOKEN_COOKIE, { ...baseOptions, path: '/' });
  reply.clearCookie(REFRESH_TOKEN_COOKIE, { ...baseOptions, path: REFRESH_COOKIE_PATH });
}

function accessTokenCookie(request: FastifyRequest): string | undefined {
  return request.cookies?.[ACCESS_TOKEN_COOKIE];
}

function refreshTokenCookie(request: FastifyRequest): string | undefined {
  return request.cookies?.[REFRESH_TOKEN_COOKIE];
}

export {
  accessTokenCookie,
  clearAuthCookies,
  isCookieMode,
  refreshTokenCookie,
  type SessionCookieConfig,
  setAuthCookies,
};
