import { EntitySchema } from 'typeorm';

/** Row of the `users` table (migrations/V1__create_users.sql). */
interface UserRow {
  id: number;
  name: string;
  email: string;
  password: string | null;
  imgUrl: string | null;
  admin: boolean;
  active: boolean;
  emailVerified: boolean;
  source: string;
  metadata: unknown;
  lastAccess: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
}

const UserEntity = new EntitySchema<UserRow>({
  name: 'User',
  tableName: 'users',
  columns: {
    id: { type: 'bigint', primary: true, generated: 'increment' },
    name: { type: 'varchar' },
    email: { type: 'varchar' },
    password: { type: 'varchar', nullable: true },
    imgUrl: { name: 'img_url', type: 'varchar', nullable: true },
    admin: { type: 'boolean' },
    active: { type: 'boolean' },
    emailVerified: { name: 'email_verified', type: 'boolean' },
    source: { type: 'varchar' },
    metadata: { type: 'jsonb', nullable: true },
    lastAccess: { name: 'last_access', type: 'timestamp', nullable: true },
    createdAt: { name: 'created_at', type: 'timestamp' },
    updatedAt: { name: 'updated_at', type: 'timestamp', nullable: true },
  },
});

export { UserEntity, type UserRow };
