import { UsersErrors } from '../errors';

/** RFC 5321 limit for a forward path. */
const MAX_EMAIL_LENGTH = 254;

/**
 * One mailbox: `local@domain.tld`, lower case. The character sets leave out whitespace, CR/LF, commas,
 * semicolons, quotes and angle brackets, so the value can never become a recipient list or carry SMTP
 * commands when it reaches a mail server.
 */
const EMAIL_PATTERN =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** The canonical form of an address (trimmed, lower case), or null when the value is not one mailbox. */
function tryNormalizeEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  return email.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(email) ? email : null;
}

/** The canonical form of an address. INVALID_ARGUMENT when the value is not one mailbox. */
function normalizeEmail(raw: string): string {
  const email = tryNormalizeEmail(raw);
  if (email === null) throw UsersErrors.invalidEmail();
  return email;
}

export { normalizeEmail, tryNormalizeEmail };
