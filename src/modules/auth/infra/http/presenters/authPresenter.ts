import type { TokensOutput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import type { TokenPairResponse, UserResponse } from '@modules/auth/infra/http/schemas/authSchemas';
import type { Account } from '@modules/users/contract/Accounts';

// The explicit return types tie the use case output to the HTTP schema: if one drifts, tsc fails.

function presentUser(account: Account): UserResponse {
  return {
    id: account.id,
    name: account.name,
    email: account.email,
    img_url: account.imgUrl,
    admin: account.admin,
    active: account.active,
    email_verified: account.emailVerified,
    source: account.source,
    metadata: account.metadata ?? undefined,
    last_access: account.lastAccess?.toISOString(),
    created_at: account.createdAt.toISOString(),
    updated_at: account.updatedAt?.toISOString(),
  };
}

function presentTokenPair(tokens: TokensOutput): TokenPairResponse {
  return { access_token: tokens.accessToken, refresh_token: tokens.refreshToken, expires_in: tokens.expiresIn };
}

export { presentTokenPair, presentUser };
