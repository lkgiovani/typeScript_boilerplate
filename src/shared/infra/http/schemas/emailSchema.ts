import { z } from 'zod';

/** RFC 5321 limit for a forward path. */
const MAX_EMAIL_LENGTH = 254;

/** Characters that separate recipients or headers. One address never has them. */
const SEPARATORS = /[\s,;<>"()\\]/;

const address = z.email().max(MAX_EMAIL_LENGTH);

function isSingleAddress(value: string): boolean {
  return !SEPARATORS.test(value) && address.safeParse(value).success;
}

/**
 * An email address in a request body: trimmed, lower case and exactly one mailbox, so a value such as
 * `a@x.com, b@y.com` or one with CR/LF never reaches a mail server. A missing field becomes '' and is
 * left to the use case, which answers with its own "required" message.
 */
const emailField = () =>
  z
    .string()
    .default('')
    .transform(value => value.trim().toLowerCase())
    .refine(value => value === '' || isSingleAddress(value), { message: 'Invalid email address' });

export { emailField };
