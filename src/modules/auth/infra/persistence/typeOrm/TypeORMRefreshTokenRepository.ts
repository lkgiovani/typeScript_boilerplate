import { AuthErrors } from '@modules/auth/domain/errors';
import { RefreshToken } from '@modules/auth/domain/models/RefreshToken';
import type { RefreshTokenRepository } from '@modules/auth/domain/repositories/RefreshTokenRepository';
import { trace } from '@shared/infra/decorators/trace';
import { TypeORMRepository } from '@shared/infra/persistence/repository/TypeORMRepository';
import type { DataSource } from 'typeorm';
import { RefreshTokenEntity, type RefreshTokenRow } from './AuthEntities';

class TypeORMRefreshTokenRepository extends TypeORMRepository<RefreshTokenRow> implements RefreshTokenRepository {
  constructor(dataSource: DataSource) {
    super(dataSource, RefreshTokenEntity, 'RefreshToken');
  }

  @trace('auth.RefreshTokenRepository.add')
  async add(token: RefreshToken): Promise<void> {
    await this.query(rows => rows.insert(token.snapshot()));
  }

  @trace('auth.RefreshTokenRepository.save')
  async save(token: RefreshToken): Promise<void> {
    const { id, createdAt: _immutable, ...changes } = token.snapshot();
    if (!(await this.updateById(id, changes))) throw AuthErrors.refreshTokenStorageNotFound();
  }

  @trace('auth.RefreshTokenRepository.lockByTokenHash')
  async lockByTokenHash(tokenHash: string): Promise<RefreshToken> {
    const row = await this.query(rows => rows.findOne({ where: { tokenHash }, lock: { mode: 'pessimistic_write' } }));
    if (!row) throw AuthErrors.refreshTokenStorageNotFound();
    return RefreshToken.restore(row);
  }

  @trace('auth.RefreshTokenRepository.revokeFamily')
  async revokeFamily(familyId: string, at: Date): Promise<void> {
    await this.revokeWhere('family_id = :familyId', { familyId }, at);
  }

  @trace('auth.RefreshTokenRepository.revokeAllForUser')
  async revokeAllForUser(userId: number, at: Date): Promise<void> {
    await this.revokeWhere('user_id = :userId', { userId }, at);
  }

  private async revokeWhere(condition: string, parameters: Record<string, unknown>, at: Date): Promise<void> {
    await this.query(rows =>
      rows
        .createQueryBuilder()
        .update()
        .set({ revokedAt: at })
        .where(`${condition} AND revoked_at IS NULL`, parameters)
        .execute(),
    );
  }
}

export { TypeORMRefreshTokenRepository };
