import type { EmailMessage, EmailProvider } from '@shared/domain/providers/EmailProvider/EmailProvider';
import { trace } from '@shared/infra/decorators/trace';
import nodemailer, { type Transporter } from 'nodemailer';
import { renderTemplate } from './renderTemplate';

interface SmtpEmailConfig {
  smtpHost: string;
  smtpPort: number;
  smtpUser?: string;
  smtpPassword?: string;
  /** Refuses to send (and to authenticate) over a connection that is not encrypted. */
  requireTls: boolean;
  fromAddress: string;
  fromName: string;
}

/** The port on which SMTP servers speak TLS from the first byte; elsewhere the connection upgrades with STARTTLS. */
const IMPLICIT_TLS_PORT = 465;

const CONNECTION_TIMEOUT_MS = 10_000;
const SOCKET_TIMEOUT_MS = 20_000;

/** One mailbox: no separators that would turn the value into a list, no control characters or display name. */
const SINGLE_ADDRESS = /^[^\s,;<>"()\\]+@[^\s,;<>"()\\@]+$/;

function assertSingleRecipient(address: string): void {
  if (!SINGLE_ADDRESS.test(address)) throw new Error('email recipient must be a single address');
}

/**
 * Sends HTML emails over SMTP (MailHog in development). With `requireTls` the message is not sent
 * unless the connection is encrypted and the server certificate is valid; without it STARTTLS is used
 * only when the server offers it.
 */
class SmtpEmailProvider implements EmailProvider {
  private readonly transport: Transporter;

  constructor(private readonly config: SmtpEmailConfig) {
    this.transport = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpPort === IMPLICIT_TLS_PORT,
      requireTLS: config.requireTls,
      auth: config.smtpUser ? { user: config.smtpUser, pass: config.smtpPassword ?? '' } : undefined,
      connectionTimeout: CONNECTION_TIMEOUT_MS,
      greetingTimeout: CONNECTION_TIMEOUT_MS,
      socketTimeout: SOCKET_TIMEOUT_MS,
    });
  }

  @trace()
  async send(message: EmailMessage): Promise<void> {
    // A string would be parsed as an address list ("a@x, b@y"): one message must reach one mailbox.
    assertSingleRecipient(message.to);
    const html = await renderTemplate(message.templateName, message.data);

    await this.transport.sendMail({
      from: { name: this.config.fromName, address: this.config.fromAddress },
      to: { name: '', address: message.to },
      subject: message.subject,
      html,
    });
  }
}

export { assertSingleRecipient, type SmtpEmailConfig, SmtpEmailProvider };
