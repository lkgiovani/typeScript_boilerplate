import type { ProfileOutput, UserOutput } from '@modules/users/application/usecases/DTOs/UserDTOs';
import type { ProfileResponse, UserSummaryResponse } from '@modules/users/infra/http/schemas/userSchemas';

// The explicit return types tie the use case output to the HTTP schema: if one drifts, tsc fails.

function presentUserSummary(user: UserOutput): UserSummaryResponse {
  return { id: user.id, name: user.name, email: user.email };
}

function presentProfile(profile: ProfileOutput): ProfileResponse {
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    img_url: profile.imgUrl,
    admin: profile.admin,
    active: profile.active,
    email_verified: profile.emailVerified,
    source: profile.source,
    metadata: profile.metadata ?? undefined,
    last_access: profile.lastAccess?.toISOString(),
    created_at: profile.createdAt.toISOString(),
    updated_at: profile.updatedAt?.toISOString(),
  };
}

export { presentProfile, presentUserSummary };
