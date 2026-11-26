/** Hides the password hashing algorithm from the application. */
interface PasswordHasher {
  hash(plain: string): Promise<string>;
  /** Whether `plain` corresponds to `hash`. */
  matches(hash: string, plain: string): Promise<boolean>;
}

export type { PasswordHasher };
