import type { EmailMessage, EmailProvider } from '@shared/domain/providers/EmailProvider/EmailProvider';
import { trace } from '@shared/infra/decorators/trace';
import nodemailer, { type Transporter } from 'nodemailer';
import { renderTemplate } from './renderTemplate';

interface SmtpEmailConfig {
  smtpHost: string;
  smtpPort: number;
  smtpUser?: string;
  smtpPassword?: string;
  fromAddress: string;
  fromName: string;
}

/** Sends HTML emails over SMTP (MailHog in development). STARTTLS is used when the server offers it. */
class SmtpEmailProvider implements EmailProvider {
  private readonly transport: Transporter;

  constructor(private readonly config: SmtpEmailConfig) {
    this.transport = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: false,
      auth: config.smtpUser ? { user: config.smtpUser, pass: config.smtpPassword ?? '' } : undefined,
    });
  }

  @trace()
  async send(message: EmailMessage): Promise<void> {
    const html = await renderTemplate(message.templateName, message.data);

    await this.transport.sendMail({
      from: { name: this.config.fromName, address: this.config.fromAddress },
      to: message.to,
      subject: message.subject,
      html,
    });
  }
}

export { type SmtpEmailConfig, SmtpEmailProvider };
