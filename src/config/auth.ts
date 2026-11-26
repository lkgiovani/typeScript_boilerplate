import { env } from '@config/env';

export const jwtConfig = {
  accessSecret: env.JWT_ACCESS_SECRET,
  refreshSecret: env.JWT_REFRESH_SECRET,
  accessExpiryMinutes: env.JWT_ACCESS_EXPIRY_MIN,
  refreshExpiryDays: env.JWT_REFRESH_EXPIRY_DAYS,
  issuer: env.JWT_ISSUER,
};
