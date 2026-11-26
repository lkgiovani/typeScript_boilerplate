import { describe, expect, test } from 'bun:test';
import { RefreshToken, type RefreshTokenParams, UNKNOWN_DEVICE } from '@modules/auth/domain/models/RefreshToken';
import { hashToken } from '@modules/auth/domain/models/Tokens';
import {
  EMAIL_VERIFICATION_TTL_MS,
  EmailVerificationToken,
  PASSWORD_RESET_TTL_MS,
  PasswordResetToken,
} from '@modules/auth/domain/models/VerificationTokens';
import { ExceptionCode } from '@shared/domain/enums/ExceptionCode';

const now = new Date('2026-01-01T12:00:00Z');

function params(overrides: Partial<RefreshTokenParams> = {}): RefreshTokenParams {
  return {
    userId: 7,
    userEmail: 'ada@example.com',
    deviceId: 'phone',
    jti: 'jti-1',
    rawToken: 'raw-refresh-token',
    expiresAt: new Date(now.getTime() + 7 * 24 * 3600_000),
    userAgent: 'test-agent',
    ipAddress: '',
    ...overrides,
  };
}

describe('RefreshToken', () => {
  test('issue hashes the raw token and starts a new family', () => {
    const token = RefreshToken.issue(params(), now);
    const state = token.snapshot();

    expect(state.tokenHash).toBe(hashToken('raw-refresh-token'));
    expect(state.tokenHash).not.toContain('raw-refresh-token');
    expect(state.familyId).toMatch(/^[0-9a-f-]{36}$/);
    expect(state.familyId).not.toBe(state.id);
    expect(state).toMatchObject({ used: false, rotatedFrom: null, revokedAt: null, ipAddress: null, createdAt: now });
  });

  test('an empty device id defaults to "unknown"', () => {
    expect(RefreshToken.issue(params({ deviceId: '' }), now).deviceId).toBe(UNKNOWN_DEVICE);
  });

  test('a token is consumed exactly once; the second attempt is a replay', () => {
    const token = RefreshToken.issue(params(), now);

    token.consume(now);
    expect(token.isUsed).toBe(true);
    expect(token.snapshot().usedAt).toEqual(now);

    expect(() => token.consume(now)).toThrow('token reuse detected');
    expect(token.replayDetected()).toBe(true);
  });

  test('a revoked token is rejected but is not a replay', () => {
    const token = RefreshToken.restore({ ...RefreshToken.issue(params(), now).snapshot(), used: true, revokedAt: now });

    expect(() => token.consume(now)).toThrow('refresh token has been revoked');
    expect(token.replayDetected()).toBe(false);
  });

  test('the successor stays in the family, links to its predecessor and keeps the device when none is given', () => {
    const first = RefreshToken.issue(params(), now);
    const next = first.successor(params({ deviceId: '', jti: 'jti-2', rawToken: 'other' }), now);

    expect(next.familyId).toBe(first.familyId);
    expect(next.id).not.toBe(first.id);
    expect(next.snapshot()).toMatchObject({ rotatedFrom: first.id, deviceId: 'phone', jti: 'jti-2' });
  });
});

describe('verification tokens', () => {
  test('email confirmation: valid for 24h, single use', () => {
    const token = EmailVerificationToken.create(7, 'ada@example.com', 'abc', now);
    expect(token.snapshot().expiresAt).toEqual(new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS));

    token.consume(now);
    expect(token.snapshot()).toMatchObject({ used: true, verifiedAt: now });
    expect(() => token.consume(now)).toThrow(expect.objectContaining({ code: ExceptionCode.Conflict }));
  });

  test('password reset: valid for 1h, expired tokens are GONE', () => {
    const token = PasswordResetToken.create(7, 'ada@example.com', 'abc', now);
    const later = new Date(now.getTime() + PASSWORD_RESET_TTL_MS + 1);

    expect(() => token.consume(later)).toThrow(expect.objectContaining({ code: ExceptionCode.Expired }));
    token.consume(now);
    expect(token.snapshot()).toMatchObject({ used: true, usedAt: now });
  });
});
