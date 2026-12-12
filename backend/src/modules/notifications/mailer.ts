import nodemailer from 'nodemailer';

/** Outbound email channel of the Notification Service. */
export interface Mailer {
  send(to: string, subject: string, body: string): Promise<void>;
}

/** Development stand-in: logs instead of sending. Replace with an SMTP/provider implementation. */
export class ConsoleMailer implements Mailer {
  async send(to: string, subject: string) {
    console.log(`[mail] to=${to} subject="${subject}"`);
  }
}

export interface SmtpConfig {
  host: string;
  port: number;
  /** true for port 465; the usual port 587 upgrades the connection itself. */
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
}

/** Sends real email through any SMTP server (Gmail app password, Brevo, Mailgun, ...). */
export class SmtpMailer implements Mailer {
  private transport;
  constructor(private cfg: SmtpConfig) {
    this.transport = nodemailer.createTransport({ host: cfg.host, port: cfg.port, secure: cfg.secure, auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined });
  }
  async send(to: string, subject: string, body: string) {
    await this.transport.sendMail({ from: this.cfg.from, to, subject, text: body });
  }
}

export class NullMailer implements Mailer {
  sent: { to: string; subject: string; body: string }[] = [];
  async send(to: string, subject: string, body: string) {
    this.sent.push({ to, subject, body });
  }
}
