import { EntitySchema } from 'typeorm';

/** Row of `refresh_tokens` (migrations/V2). */
interface RefreshTokenRow {
  id: string;
  userId: number;
  userEmail: string;
  deviceId: string;
  jti: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
  used: boolean;
  usedAt: Date | null;
  rotatedFrom: string | null;
  revokedAt: Date | null;
  userAgent: string | null;
  ipAddress: string | null;
}

/** Row of `email_verification_tokens` (migrations/V4, token hashed by V11). */
interface EmailVerificationTokenRow {
  id: number;
  userId: number;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  verifiedAt: Date | null;
  used: boolean;
  createdAt: Date;
}

/** Row of `password_reset_tokens` (migrations/V5, token hashed by V11). */
interface PasswordResetTokenRow {
  id: number;
  userId: number;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  used: boolean;
  usedAt: Date | null;
  createdAt: Date;
}

const RefreshTokenEntity = new EntitySchema<RefreshTokenRow>({
  name: 'RefreshToken',
  tableName: 'refresh_tokens',
  columns: {
    id: { type: 'uuid', primary: true },
    userId: { name: 'user_id', type: 'bigint' },
    userEmail: { name: 'user_email', type: 'varchar' },
    deviceId: { name: 'device_id', type: 'varchar' },
    jti: { type: 'varchar' },
    familyId: { name: 'family_id', type: 'uuid' },
    tokenHash: { name: 'token_hash', type: 'varchar' },
    expiresAt: { name: 'expires_at', type: 'timestamp' },
    createdAt: { name: 'created_at', type: 'timestamp' },
    used: { type: 'boolean' },
    usedAt: { name: 'used_at', type: 'timestamp', nullable: true },
    rotatedFrom: { name: 'rotated_from', type: 'uuid', nullable: true },
    revokedAt: { name: 'revoked_at', type: 'timestamp', nullable: true },
    userAgent: { name: 'user_agent', type: 'varchar', nullable: true },
    ipAddress: { name: 'ip_address', type: 'varchar', nullable: true },
  },
});

const EmailVerificationTokenEntity = new EntitySchema<EmailVerificationTokenRow>({
  name: 'EmailVerificationToken',
  tableName: 'email_verification_tokens',
  columns: {
    id: { type: 'bigint', primary: true, generated: 'increment' },
    userId: { name: 'user_id', type: 'bigint' },
    email: { type: 'varchar' },
    tokenHash: { name: 'token_hash', type: 'varchar' },
    expiresAt: { name: 'expires_at', type: 'timestamptz' },
    verifiedAt: { name: 'verified_at', type: 'timestamptz', nullable: true },
    used: { type: 'boolean' },
    createdAt: { name: 'created_at', type: 'timestamptz' },
  },
});

const PasswordResetTokenEntity = new EntitySchema<PasswordResetTokenRow>({
  name: 'PasswordResetToken',
  tableName: 'password_reset_tokens',
  columns: {
    id: { type: 'bigint', primary: true, generated: 'increment' },
    userId: { name: 'user_id', type: 'bigint' },
    email: { type: 'varchar' },
    tokenHash: { name: 'token_hash', type: 'varchar' },
    expiresAt: { name: 'expires_at', type: 'timestamptz' },
    used: { type: 'boolean' },
    usedAt: { name: 'used_at', type: 'timestamptz', nullable: true },
    createdAt: { name: 'created_at', type: 'timestamptz' },
  },
});

export {
  EmailVerificationTokenEntity,
  type EmailVerificationTokenRow,
  PasswordResetTokenEntity,
  type PasswordResetTokenRow,
  RefreshTokenEntity,
  type RefreshTokenRow,
};
