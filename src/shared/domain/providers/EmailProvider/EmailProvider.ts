/** An email rendered from a named template (see shared/infra/providers/EmailProvider/templates). */
interface EmailMessage {
  to: string;
  subject: string;
  templateName: string;
  data: Record<string, string>;
}

interface EmailProvider {
  send(message: EmailMessage): Promise<void>;
}

export type { EmailMessage, EmailProvider };
