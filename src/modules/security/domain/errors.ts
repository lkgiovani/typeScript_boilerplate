import { ConflictException } from '@shared/domain/exceptions/ConflictException';
import { InvalidArgumentException } from '@shared/domain/exceptions/InvalidArgumentException';
import { NotFoundException } from '@shared/domain/exceptions/NotFoundException';

/** The user already has an active block (a concurrent BlockUser won the race). */
class AlreadyBlockedException extends ConflictException {
  constructor() {
    super('security: user already has active block');
  }
}

/** Every error the security module raises. */
const SecurityErrors = {
  /** The user has no active block (NOT_FOUND). */
  noActiveBlock: () => new NotFoundException('No active block found for user'),
  invalidActivityType: (value: string) => new InvalidArgumentException(`invalid activity type "${value}"`),
  invalidSeverity: (value: string) => new InvalidArgumentException(`invalid severity "${value}"`),
  alreadyBlocked: () => new AlreadyBlockedException(),
} as const;

export { AlreadyBlockedException, SecurityErrors };
