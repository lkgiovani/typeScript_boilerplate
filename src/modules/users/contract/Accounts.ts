/**
 * Public API of the users module. Other modules import only this folder, never the users domain or
 * repository. Errors are domain exceptions; the codes listed below are part of the contract.
 */

/** The view of a user that other modules are allowed to see. It never carries credentials. */
interface Account {
  id: number;
  name: string;
  email: string;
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

/** The data needed to create a local (password) account. */
interface RegisterAccountInput {
  name: string;
  email: string;
  password: string;
}

interface Accounts {
  /** Creates a local account. INVALID_ARGUMENT when the data or the password policy is violated, CONFLICT when the email is taken. */
  register(input: RegisterAccountInput): Promise<Account>;
  /** Verifies credentials. UNAUTHENTICATED when they are wrong or the account is disabled. */
  authenticate(email: string, password: string): Promise<Account>;
  /** NOT_FOUND when the account does not exist. */
  get(id: number): Promise<Account>;
  /** NOT_FOUND when the account does not exist. */
  getByEmail(email: string): Promise<Account>;
  /** Marks the account email as verified. */
  confirmEmail(id: number): Promise<void>;
  /** Replaces the password after checking the current one. */
  changePassword(id: number, current: string, next: string): Promise<void>;
  /** Replaces the password without the current one: the caller already proved ownership (e.g. a reset token). */
  resetPassword(id: number, next: string): Promise<void>;
  /** Stores the instant of the latest successful sign-in. */
  recordAccess(id: number, at: Date): Promise<void>;
}

export type { Account, Accounts, RegisterAccountInput };
