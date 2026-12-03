import { ConflictException } from '@shared/domain/exceptions/ConflictException';
import { ExpiredException } from '@shared/domain/exceptions/ExpiredException';
import { InternalException } from '@shared/domain/exceptions/InternalException';
import { InvalidArgumentException } from '@shared/domain/exceptions/InvalidArgumentException';
import { NotFoundException } from '@shared/domain/exceptions/NotFoundException';
import { PermissionDeniedException } from '@shared/domain/exceptions/PermissionDeniedException';
import { UnauthenticatedException } from '@shared/domain/exceptions/UnauthenticatedException';

/** Every error the auth module raises. A fresh instance per call, so callers may attach a cause. */
const AuthErrors = {
  // Validation / input (400)
  missingCredentials: () => new InvalidArgumentException('Email and password are required'),
  missingRegistrationFields: () => new InvalidArgumentException('Name, email and password are required'),
  missingRefreshToken: () => new InvalidArgumentException('Refresh token is required'),
  missingLogoutFields: () => new InvalidArgumentException('User ID and token ID are required'),
  missingPasswordFields: () => new InvalidArgumentException('Current and new password are required'),
  missingResetFields: () => new InvalidArgumentException('Token and new password are required'),
  missingToken: () => new InvalidArgumentException('Token is required'),
  missingForgotEmail: () => new InvalidArgumentException('Email is required'),

  // Authentication (401)
  invalidRefreshToken: () => new UnauthenticatedException('invalid refresh token'),
  refreshTokenNotFound: () => new UnauthenticatedException('refresh token not found'),
  refreshTokenRevoked: () => new UnauthenticatedException('refresh token has been revoked'),
  tokenReuseDetected: () => new UnauthenticatedException('token reuse detected'),
  userNotFoundForAuth: () => new UnauthenticatedException('user not found'),
  missingAuthToken: () => new UnauthenticatedException('missing authentication token'),
  invalidOrExpiredAuthToken: () => new UnauthenticatedException('invalid or expired token'),
  tokenRevoked: () => new UnauthenticatedException('token has been revoked'),
  missingTokenIdentity: () => new UnauthenticatedException('missing token identity'),
  accountDisabled: () => new UnauthenticatedException('account disabled'),

  // Forbidden (403). The reason and the thresholds of a security block stay on the server: telling
  // them to the caller would teach an attacker how far it can go before being blocked.
  accountBlocked: () => new PermissionDeniedException('account blocked'),
  emailNotVerified: () => new PermissionDeniedException('email not verified'),

  // Single-use tokens
  invalidOrExpiredVerificationToken: () => new NotFoundException('Invalid or expired token'),
  tokenAlreadyUsed: () => new ConflictException('Token already used'),
  tokenExpired: () => new ExpiredException('Token has expired'),

  // Internal (500, reportable)
  failedToGenerateTokens: () => new InternalException('failed to generate tokens'),
  failedToRotateToken: () => new InternalException('failed to rotate token'),
  failedToBlacklistToken: () => new InternalException('failed to blacklist access token'),
  failedToCheckBlacklist: () => new InternalException('failed to check token blacklist'),
  failedToGenerateVerificationToken: () => new InternalException('failed to generate token'),
  failedToGenerateResetToken: () => new InternalException('failed to generate token'),

  // Storage lookups (used by repositories)
  refreshTokenStorageNotFound: () => new NotFoundException('Refresh token not found'),
  emailVerificationTokenNotFound: () => new NotFoundException('Email verification token not found'),
  passwordResetTokenNotFound: () => new NotFoundException('Password reset token not found'),
} as const;

export { AuthErrors };
