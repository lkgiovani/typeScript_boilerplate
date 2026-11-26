import type { Recipient, VerificationMailer } from '@modules/auth/domain/providers/TokenProvider';
import type { EmailProvider } from '@shared/domain/providers/EmailProvider/EmailProvider';

interface VerificationMailerConfig {
  /** Public URL of the API; the links point to its /auth endpoints. */
  baseUrl: string;
}

/** Builds the links and picks the templates, then hands off to the shared email provider. */
class EmailVerificationMailer implements VerificationMailer {
  constructor(
    private readonly email: EmailProvider,
    private readonly config: VerificationMailerConfig,
  ) {}

  sendEmailConfirmation(to: Recipient, token: string): Promise<void> {
    return this.email.send({
      to: to.email,
      subject: 'Confirm your email',
      templateName: 'confirmation',
      data: { name: to.name, confirmUrl: this.link('/auth/confirm-email', token) },
    });
  }

  sendPasswordReset(to: Recipient, token: string): Promise<void> {
    return this.email.send({
      to: to.email,
      subject: 'Reset your password',
      templateName: 'reset_password',
      data: { name: to.name, resetUrl: this.link('/auth/reset-password', token) },
    });
  }

  private link(path: string, token: string): string {
    return `${this.config.baseUrl.replace(/\/$/, '')}${path}?token=${encodeURIComponent(token)}`;
  }
}

export { EmailVerificationMailer, type VerificationMailerConfig };
