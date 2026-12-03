import { describe, expect, test } from 'bun:test';
import { Writable } from 'node:stream';
import { assertSingleRecipient } from '@shared/infra/providers/EmailProvider/SmtpEmailProvider';
import { loggerOptions } from '@shared/infra/providers/LoggerProvider/PinoLoggerProvider';
import pino from 'pino';

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  return { logger: pino(loggerOptions('info'), stream), output: () => lines.join('') };
}

describe('logger redaction', () => {
  test('credentials are censored at the top level, one level down and in headers', () => {
    const { logger, output } = capture();

    logger.info(
      {
        password: 'hunter2-top',
        body: { newPassword: 'hunter2-nested', refresh_token: 'kept-name', refreshToken: 'rt-secret' },
        req: { headers: { authorization: 'Bearer jwt-secret', cookie: 'access_token=cookie-secret' } },
      },
      'request',
    );

    for (const secret of ['hunter2-top', 'hunter2-nested', 'rt-secret', 'jwt-secret', 'cookie-secret']) {
      expect(output()).not.toContain(secret);
    }
  });

  test('database errors lose their query parameters (the bcrypt hash, tokens) but keep the diagnosis', () => {
    const { logger, output } = capture();
    const error = Object.assign(new Error('duplicate key value violates unique constraint'), {
      query: 'INSERT INTO users ...',
      parameters: ['ada@example.com', '$2b$10$bcrypt-hash-value'],
      driverError: { code: '23505', constraint: 'users_email_key', detail: 'Key (email)=(ada@example.com) exists' },
    });

    logger.error({ err: error }, 'insert failed');

    expect(output()).not.toContain('bcrypt-hash-value');
    expect(output()).not.toContain('Key (email)');
    expect(output()).toContain('users_email_key');
  });
});

describe('SMTP recipient', () => {
  test('only one plain mailbox is accepted', () => {
    expect(() => assertSingleRecipient('ada@example.com')).not.toThrow();
    for (const to of [
      'a@example.com,b@example.com',
      'a@example.com; b@example.com',
      'Ada <a@example.com>',
      'a@x\r\nBcc: b@y',
    ]) {
      expect(() => assertSingleRecipient(to)).toThrow('single address');
    }
  });
});
