import { MIN_PASSWORD_LENGTH, UsersErrors } from '../errors';

/** Accounts that sign in with a password kept by this system. */
const SOURCE_LOCAL = 'LOCAL';

/** The persisted state of a User. */
interface UserSnapshot {
  id: number;
  name: string;
  email: string;
  passwordHash: string | null;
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

/** Fields the user owns. `undefined` keeps the current value. */
interface ProfileChanges {
  name?: string;
  imgUrl?: string;
}

/** An account of the application: its profile and its credentials. */
class User {
  private constructor(private state: UserSnapshot) {}

  /** An active, unverified account without credentials. */
  static create(name: string, email: string): User {
    if (!name || !email) throw UsersErrors.missingNameOrEmail();

    return new User({
      id: 0,
      name,
      email,
      passwordHash: null,
      imgUrl: null,
      admin: false,
      active: true,
      emailVerified: false,
      source: SOURCE_LOCAL,
      metadata: null,
      lastAccess: null,
      createdAt: new Date(),
      updatedAt: null,
    });
  }

  /** An account that signs in with a password. `passwordHash` must come from a validated password. */
  static createLocal(name: string, email: string, passwordHash: string): User {
    const user = User.create(name, email);
    user.state.passwordHash = passwordHash;
    return user;
  }

  /** Rebuilds a user from storage. For repositories only. */
  static restore(snapshot: UserSnapshot): User {
    return new User({ ...snapshot });
  }

  /** The state to be persisted or presented. */
  snapshot(): UserSnapshot {
    return { ...this.state };
  }

  get id(): number {
    return this.state.id;
  }

  get name(): string {
    return this.state.name;
  }

  get email(): string {
    return this.state.email;
  }

  /** The stored hash; null for accounts with no local password (e.g. created by an identity provider). */
  get passwordHash(): string | null {
    return this.state.passwordHash;
  }

  updateProfile(changes: ProfileChanges): void {
    if (changes.name === undefined && changes.imgUrl === undefined) throw UsersErrors.noFieldsToUpdate();
    if (changes.name !== undefined && changes.name === '') throw UsersErrors.nameCannotBeEmpty();

    if (changes.name !== undefined) this.state.name = changes.name;
    if (changes.imgUrl !== undefined) this.state.imgUrl = changes.imgUrl;
  }

  /** Rejects accounts that were disabled. */
  ensureCanSignIn(): void {
    if (!this.state.active) throw UsersErrors.accountDisabled();
  }

  /** Replaces the credentials. The plain password must have passed `validatePassword` before being hashed. */
  setPasswordHash(hash: string): void {
    this.state.passwordHash = hash;
  }

  /** The user proved ownership of the email. */
  verifyEmail(): void {
    this.state.emailVerified = true;
  }

  /** The instant of the latest successful sign-in. */
  recordAccess(at: Date): void {
    this.state.lastAccess = at;
  }
}

/** Password policy, applied to the plain password before hashing. */
function validatePassword(plain: string): void {
  if (plain.length < MIN_PASSWORD_LENGTH) throw UsersErrors.passwordTooShort();
}

export { type ProfileChanges, SOURCE_LOCAL, User, type UserSnapshot, validatePassword };
