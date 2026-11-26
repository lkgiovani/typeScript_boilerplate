import type { PasswordHasher } from '@modules/users/domain/providers/PasswordHasher';

const DEFAULT_COST = 12;

/** bcrypt through `Bun.password`. Hashes are interchangeable with golang.org/x/crypto/bcrypt. */
class BcryptPasswordHasher implements PasswordHasher {
  constructor(private readonly cost: number = DEFAULT_COST) {}

  hash(plain: string): Promise<string> {
    return Bun.password.hash(plain, { algorithm: 'bcrypt', cost: this.cost });
  }

  async matches(hash: string, plain: string): Promise<boolean> {
    try {
      return await Bun.password.verify(plain, hash, 'bcrypt');
    } catch {
      return false; // malformed hash
    }
  }
}

export { BcryptPasswordHasher };
