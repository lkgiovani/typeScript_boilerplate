import { EntitySchema } from 'typeorm';

/** Row of `suspicious_activities` (migrations V3 + V7). */
interface SuspiciousActivityRow {
  id: number;
  userId: number;
  activityType: string;
  endpoint: string;
  ipAddress: string | null;
  userAgent: string | null;
  requestCount: number;
  details: unknown;
  severity: string;
  createdAt: Date;
}

/** Row of `user_security_blocks` (migrations V3 + V7). */
interface UserSecurityBlockRow {
  id: number;
  userId: number;
  reason: string;
  suspiciousActivityCount: number;
  blockedAt: Date;
  blockedUntil: Date | null;
  unblockedAt: Date | null;
  unblockedBy: number | null;
  notes: string | null;
}

const SuspiciousActivityEntity = new EntitySchema<SuspiciousActivityRow>({
  name: 'SuspiciousActivity',
  tableName: 'suspicious_activities',
  columns: {
    id: { type: 'bigint', primary: true, generated: 'increment' },
    userId: { name: 'user_id', type: 'bigint' },
    activityType: { name: 'activity_type', type: 'varchar' },
    endpoint: { type: 'varchar' },
    ipAddress: { name: 'ip_address', type: 'varchar', nullable: true },
    userAgent: { name: 'user_agent', type: 'text', nullable: true },
    requestCount: { name: 'request_count', type: 'integer' },
    details: { type: 'jsonb', nullable: true },
    severity: { type: 'varchar' },
    createdAt: { name: 'created_at', type: 'timestamptz' },
  },
});

const UserSecurityBlockEntity = new EntitySchema<UserSecurityBlockRow>({
  name: 'UserSecurityBlock',
  tableName: 'user_security_blocks',
  columns: {
    id: { type: 'bigint', primary: true, generated: 'increment' },
    userId: { name: 'user_id', type: 'bigint' },
    reason: { type: 'varchar' },
    suspiciousActivityCount: { name: 'suspicious_activity_count', type: 'integer' },
    blockedAt: { name: 'blocked_at', type: 'timestamptz' },
    blockedUntil: { name: 'blocked_until', type: 'timestamptz', nullable: true },
    unblockedAt: { name: 'unblocked_at', type: 'timestamptz', nullable: true },
    unblockedBy: { name: 'unblocked_by', type: 'bigint', nullable: true },
    notes: { type: 'text', nullable: true },
  },
});

export { SuspiciousActivityEntity, type SuspiciousActivityRow, UserSecurityBlockEntity, type UserSecurityBlockRow };
