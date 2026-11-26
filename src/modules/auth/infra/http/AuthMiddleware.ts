import type { AuthenticateInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import type { TokenClaims } from '@modules/auth/domain/models/Tokens';
import { accessTokenCookie } from '@modules/auth/infra/http/cookies';
import type { UseCase } from '@shared/application/UseCase';
import { type Authenticator, type AuthHook, type Principal, setPrincipal } from '@shared/infra/http/auth/httpAuth';
import type { FastifyRequest } from 'fastify';

const BEARER_PREFIX = 'Bearer ';

/** The JWT from the Authorization header (Bearer scheme), falling back to the access_token cookie. */
function extractToken(request: FastifyRequest): string {
  const authorization = request.headers.authorization;
  if (authorization?.startsWith(BEARER_PREFIX)) return authorization.slice(BEARER_PREFIX.length);
  return accessTokenCookie(request) ?? '';
}

function principalFrom(claims: TokenClaims): Principal {
  return {
    userId: claims.userId,
    email: claims.email,
    admin: claims.admin,
    tokenId: claims.tokenId,
    tokenExpiresAt: claims.expiresAt,
  };
}

/**
 * The `Authenticator` every module uses (shared/infra/http/auth). It only extracts the token and
 * attaches the principal; who is authenticated is decided by the Authenticate use case.
 */
class AuthMiddleware implements Authenticator {
  constructor(private readonly authenticate: UseCase<AuthenticateInput, TokenClaims>) {}

  /** Rejects requests without a valid, non-revoked token. */
  readonly required: AuthHook = async request => {
    const claims = await this.authenticate.execute({ accessToken: extractToken(request) });
    setPrincipal(request, principalFrom(claims));
  };

  /** Attaches the principal when a valid token is present; every other request goes through anonymously. */
  readonly optional: AuthHook = async request => {
    const accessToken = extractToken(request);
    if (!accessToken) return;
    try {
      setPrincipal(request, principalFrom(await this.authenticate.execute({ accessToken })));
    } catch {
      // invalid token: anonymous
    }
  };
}

export { AuthMiddleware };
