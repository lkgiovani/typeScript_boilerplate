import { ensureNotBlocked } from '@modules/auth/application/services/ensureNotBlocked';
import { SessionIssuer } from '@modules/auth/application/services/SessionIssuer';
import type { ClientInfo, RefreshTokenInput, TokensOutput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import type { RefreshToken } from '@modules/auth/domain/models/RefreshToken';
import { hashToken, type RefreshClaims } from '@modules/auth/domain/models/Tokens';
import type { TokenProvider } from '@modules/auth/domain/providers/TokenProvider';
import type { RefreshTokenRepository } from '@modules/auth/domain/repositories/RefreshTokenRepository';
import {
  type Activity,
  type ActivityReporter,
  type BlockChecker,
  ReportedActivityType,
  ReportedSeverity,
} from '@modules/security/contract/SecurityContract';
import type { Account, Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import type { TxManager } from '@shared/domain/providers/TxManager/TxManager';

interface ReplayedToken {
  userId: number;
  familyId: string;
}

type Exchange =
  | { kind: 'rotated'; tokens: TokensOutput }
  | { kind: 'replayed'; replay: ReplayedToken }
  | { kind: 'disabled' };

/** Exchanges a refresh token for a new pair. Each token can be exchanged once; a replay revokes the whole family. */
class RefreshTokenUseCase implements UseCase<RefreshTokenInput, TokensOutput> {
  private readonly sessions: SessionIssuer;

  constructor(
    private readonly accounts: Accounts,
    private readonly blocks: BlockChecker,
    private readonly reporter: ActivityReporter,
    private readonly tokens: TokenProvider,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly tx: TxManager,
    private readonly logger: LoggerProvider,
  ) {
    this.sessions = new SessionIssuer(tokens, refreshTokens);
  }

  async execute(input: RefreshTokenInput): Promise<TokensOutput> {
    if (!input.refreshToken) throw AuthErrors.missingRefreshToken();

    let claims: RefreshClaims;
    try {
      claims = this.tokens.validateRefreshToken(input.refreshToken);
    } catch {
      throw AuthErrors.invalidRefreshToken();
    }

    const now = new Date();

    // The stored token is locked for the whole exchange, so of N concurrent requests with the same
    // token exactly one rotates it.
    const exchange = await this.tx.withinTx(async (): Promise<Exchange> => {
      const stored = await this.lock(hashToken(input.refreshToken));

      try {
        stored.consume(now);
      } catch (error) {
        if (!stored.replayDetected()) throw error;
        // Theft: condemn the family. Returning (instead of throwing) commits the revocation; the
        // rejection is reported after the transaction.
        await this.refreshTokens.revokeFamily(stored.familyId, now);
        return { kind: 'replayed', replay: { userId: stored.userId, familyId: stored.familyId } };
      }

      const account = await this.account(claims.userId);
      if (!account.active) {
        // A disabled account keeps no session: end them all. Returning commits the revocation; the
        // rejection is raised after the transaction.
        await this.refreshTokens.revokeAllForUser(account.id, now);
        return { kind: 'disabled' };
      }
      await ensureNotBlocked(this.blocks, account.id);

      try {
        await this.refreshTokens.save(stored);
      } catch (error) {
        throw AuthErrors.failedToRotateToken().withCause(error);
      }
      return { kind: 'rotated', tokens: await this.sessions.issue(account, input.client, stored, now) };
    });

    if (exchange.kind === 'replayed') {
      await this.reportReplay(exchange.replay, input.client);
      throw AuthErrors.tokenReuseDetected();
    }
    if (exchange.kind === 'disabled') throw AuthErrors.accountDisabled();
    return exchange.tokens;
  }

  private async lock(tokenHash: string): Promise<RefreshToken> {
    try {
      return await this.refreshTokens.lockByTokenHash(tokenHash);
    } catch (error) {
      if (isNotFound(error)) throw AuthErrors.refreshTokenNotFound();
      throw error;
    }
  }

  private async account(userId: number): Promise<Account> {
    try {
      return await this.accounts.get(userId);
    } catch (error) {
      if (isNotFound(error)) throw AuthErrors.userNotFoundForAuth();
      throw error;
    }
  }

  /** Best effort: a failure to report must not hide the rejection from the client. */
  private async reportReplay(replay: ReplayedToken, client: ClientInfo): Promise<void> {
    this.logger.warn('refresh token replay detected, family revoked', {
      userId: replay.userId,
      familyId: replay.familyId,
    });

    const activity: Activity = {
      userId: replay.userId,
      userIsAdmin: false,
      type: ReportedActivityType.UnauthorizedAccess,
      severity: ReportedSeverity.Critical,
      endpoint: 'auth.refresh_token',
      ipAddress: client.ipAddress || null,
      userAgent: client.userAgent || null,
    };

    try {
      activity.userIsAdmin = (await this.accounts.get(replay.userId)).admin;
    } catch {
      // unknown user: report as a regular account
    }

    try {
      await this.reporter.report(activity);
    } catch (error) {
      this.logger.warn('failed to report refresh token replay', { userId: replay.userId, err: error });
    }
  }
}

export { RefreshTokenUseCase };
