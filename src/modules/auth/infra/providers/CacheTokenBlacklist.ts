import type { TokenBlacklist } from '@modules/auth/domain/providers/TokenProvider';
import type { CacheProvider } from '@shared/domain/providers/CacheProvider/CacheProvider';

const BLACKLIST_KEY_PREFIX = 'blacklist:';

/** TokenBlacklist on the shared cache: the key expires together with the token it rejects. */
class CacheTokenBlacklist implements TokenBlacklist {
  constructor(private readonly cache: CacheProvider) {}

  async revoke(tokenId: string, ttlMs: number): Promise<void> {
    await this.cache.save(BLACKLIST_KEY_PREFIX + tokenId, '1', Math.max(1, Math.ceil(ttlMs / 1000)));
  }

  isRevoked(tokenId: string): Promise<boolean> {
    return this.cache.exists(BLACKLIST_KEY_PREFIX + tokenId);
  }
}

export { CacheTokenBlacklist };
