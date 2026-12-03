import { MAX_IMAGE_URL_LENGTH, MIN_PASSWORD_LENGTH, UsersErrors } from '../errors';
import { normalizeEmail } from './Email';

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

/** Fields the user owns. `undefined` keeps the current value; an empty `imgUrl` removes the picture. */
interface ProfileChanges {
  name?: string;
  imgUrl?: string;
}

/** The fields a save may write. `id` and `createdAt` never change. */
type UserChanges = Partial<Omit<UserSnapshot, 'id' | 'createdAt'>>;

/**
 * A profile picture is rendered by other people's browsers: only https is accepted, so the value can
 * never be a `javascript:` or `data:` URL, nor a link that downgrades the page to plain HTTP.
 */
function validateImageUrl(raw: string): string {
  if (raw.length > MAX_IMAGE_URL_LENGTH) throw UsersErrors.invalidImageUrl();

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw UsersErrors.invalidImageUrl();
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '') throw UsersErrors.invalidImageUrl();
  return raw;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

/** An account of the application: its profile and its credentials. */
class User {
  private constructor(
    private state: UserSnapshot,
    /** The state as it was loaded; null for a user not stored yet. */
    private readonly loaded: UserSnapshot | null,
  ) {}

  /** An active, unverified account without credentials. */
  static create(name: string, email: string): User {
    if (!name || !email) throw UsersErrors.missingNameOrEmail();

    return new User(
      {
        id: 0,
        name,
        email: normalizeEmail(email),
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
      },
      null,
    );
  }

  /** An account that signs in with a password. `passwordHash` must come from a validated password. */
  static createLocal(name: string, email: string, passwordHash: string): User {
    const user = User.create(name, email);
    user.state.passwordHash = passwordHash;
    return user;
  }

  /** Rebuilds a user from storage. For repositories only. */
  static restore(snapshot: UserSnapshot): User {
    return new User({ ...snapshot }, { ...snapshot });
  }

  /** The state to be persisted or presented. */
  snapshot(): UserSnapshot {
    return { ...this.state };
  }

  /**
   * The fields that differ from what was loaded. A save writes only these, so two concurrent changes
   * to different fields (a profile edit and a password change) cannot undo each other.
   */
  changes(): UserChanges {
    const { id: _id, createdAt: _createdAt, ...current } = this.state;
    if (!this.loaded) return current;

    const loaded: Record<string, unknown> = { ...this.loaded };
    return Object.fromEntries(Object.entries(current).filter(([field, value]) => !sameValue(value, loaded[field])));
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

    const imgUrl = changes.imgUrl ? validateImageUrl(changes.imgUrl) : null;

    if (changes.name !== undefined) this.state.name = changes.name;
    if (changes.imgUrl !== undefined) this.state.imgUrl = imgUrl;
  }

  get active(): boolean {
    return this.state.active;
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

export { type ProfileChanges, SOURCE_LOCAL, User, type UserChanges, type UserSnapshot, validatePassword };
