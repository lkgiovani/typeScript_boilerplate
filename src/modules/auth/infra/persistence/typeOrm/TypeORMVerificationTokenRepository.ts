import { AuthErrors } from '@modules/auth/domain/errors';
import { EmailVerificationToken, PasswordResetToken } from '@modules/auth/domain/models/VerificationTokens';
import type { VerificationTokenRepository } from '@modules/auth/domain/repositories/VerificationTokenRepository';
import { trace } from '@shared/infra/decorators/trace';
import { fromTypeORM } from '@shared/infra/persistence/errors';
import { currentManager } from '@shared/infra/persistence/transaction';
import type { DataSource, Repository } from 'typeorm';
import {
  EmailVerificationTokenEntity,
  type EmailVerificationTokenRow,
  PasswordResetTokenEntity,
  type PasswordResetTokenRow,
} from './AuthEntities';

/** Two tables, so it talks to the transaction-aware manager directly instead of extending TypeORMRepository. */
class TypeORMVerificationTokenRepository implements VerificationTokenRepository {
  constructor(private readonly dataSource: DataSource) {}

  private get emailTokens(): Repository<EmailVerificationTokenRow> {
    return currentManager(this.dataSource).getRepository(EmailVerificationTokenEntity);
  }

  private get resetTokens(): Repository<PasswordResetTokenRow> {
    return currentManager(this.dataSource).getRepository(PasswordResetTokenEntity);
  }

  private async run<T>(entityName: string, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      throw fromTypeORM(error, entityName);
    }
  }

  @trace('auth.VerificationTokenRepository.addEmailToken')
  addEmailToken(token: EmailVerificationToken): Promise<void> {
    return this.run('EmailVerificationToken', async () => {
      const { id: _new, ...row } = token.snapshot();
      await this.emailTokens.insert(row);
    });
  }

  @trace('auth.VerificationTokenRepository.lockEmailToken')
  lockEmailToken(tokenHash: string): Promise<EmailVerificationToken> {
    return this.run('EmailVerificationToken', async () => {
      const row = await this.emailTokens.findOne({ where: { tokenHash }, lock: { mode: 'pessimistic_write' } });
      if (!row) throw AuthErrors.emailVerificationTokenNotFound();
      return EmailVerificationToken.restore(row);
    });
  }

  @trace('auth.VerificationTokenRepository.saveEmailToken')
  saveEmailToken(token: EmailVerificationToken): Promise<void> {
    return this.run('EmailVerificationToken', async () => {
      const { id, createdAt: _immutable, ...changes } = token.snapshot();
      const result = await this.emailTokens.update({ id }, changes);
      if (!result.affected) throw AuthErrors.emailVerificationTokenNotFound();
    });
  }

  @trace('auth.VerificationTokenRepository.invalidateEmailTokens')
  invalidateEmailTokens(userId: number, at: Date): Promise<void> {
    return this.run('EmailVerificationToken', async () => {
      await this.emailTokens.update({ userId, used: false }, { used: true, verifiedAt: at });
    });
  }

  @trace('auth.VerificationTokenRepository.addPasswordResetToken')
  addPasswordResetToken(token: PasswordResetToken): Promise<void> {
    return this.run('PasswordResetToken', async () => {
      const { id: _new, ...row } = token.snapshot();
      await this.resetTokens.insert(row);
    });
  }

  @trace('auth.VerificationTokenRepository.lockPasswordResetToken')
  lockPasswordResetToken(tokenHash: string): Promise<PasswordResetToken> {
    return this.run('PasswordResetToken', async () => {
      const row = await this.resetTokens.findOne({ where: { tokenHash }, lock: { mode: 'pessimistic_write' } });
      if (!row) throw AuthErrors.passwordResetTokenNotFound();
      return PasswordResetToken.restore(row);
    });
  }

  @trace('auth.VerificationTokenRepository.savePasswordResetToken')
  savePasswordResetToken(token: PasswordResetToken): Promise<void> {
    return this.run('PasswordResetToken', async () => {
      const { id, createdAt: _immutable, ...changes } = token.snapshot();
      const result = await this.resetTokens.update({ id }, changes);
      if (!result.affected) throw AuthErrors.passwordResetTokenNotFound();
    });
  }

  @trace('auth.VerificationTokenRepository.invalidatePasswordResetTokens')
  invalidatePasswordResetTokens(userId: number, at: Date): Promise<void> {
    return this.run('PasswordResetToken', async () => {
      await this.resetTokens.update({ userId, used: false }, { used: true, usedAt: at });
    });
  }
}

export { TypeORMVerificationTokenRepository };
