import { ConflictException } from '@shared/domain/exceptions/ConflictException';
import { FailedPreconditionException } from '@shared/domain/exceptions/FailedPreconditionException';
import { InternalException } from '@shared/domain/exceptions/InternalException';
import { InvalidArgumentException } from '@shared/domain/exceptions/InvalidArgumentException';
import { NotFoundException } from '@shared/domain/exceptions/NotFoundException';
import { UnauthenticatedException } from '@shared/domain/exceptions/UnauthenticatedException';

const MIN_PASSWORD_LENGTH = 8;
/** Width of the `img_url` column. */
const MAX_IMAGE_URL_LENGTH = 500;

/** Every error the users module raises. A fresh instance per call, so callers may attach a cause. */
const UsersErrors = {
  missingNameOrEmail: () => new InvalidArgumentException('Name and email are required'),
  nameCannotBeEmpty: () => new InvalidArgumentException('Name cannot be empty'),
  invalidEmail: () => new InvalidArgumentException('Invalid email address'),
  invalidImageUrl: () =>
    new InvalidArgumentException(`img_url must be an https URL of at most ${MAX_IMAGE_URL_LENGTH} characters`),
  noFieldsToUpdate: () => new InvalidArgumentException('No fields to update'),
  missingRegistrationFields: () => new InvalidArgumentException('Name, email and password are required'),
  passwordTooShort: () => new InvalidArgumentException(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`),
  newPasswordTooShort: () =>
    new InvalidArgumentException(`New password must be at least ${MIN_PASSWORD_LENGTH} characters`),

  emailTaken: (email: string) => new ConflictException(`email ${email} already in use`),
  userNotFound: () => new NotFoundException('User not found'),

  invalidCredentials: () => new UnauthenticatedException('invalid credentials'),
  accountDisabled: () => new UnauthenticatedException('account disabled'),
  currentPasswordIncorrect: () => new UnauthenticatedException('Current password is incorrect'),
  /** The account exists but signs in through another source. */
  noLocalPassword: () => new FailedPreconditionException('User has no local password'),

  failedToHashPassword: (cause: unknown) => new InternalException('failed to hash password').withCause(cause),
} as const;

export { MAX_IMAGE_URL_LENGTH, MIN_PASSWORD_LENGTH, UsersErrors };
