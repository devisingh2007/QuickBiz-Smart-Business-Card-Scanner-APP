import nodemailer from 'nodemailer';

export class MailService {
  private static createTransporter() {
    const host = process.env.SMTP_HOST?.trim();
    const port = parseInt(process.env.SMTP_PORT || '587', 10) || 587;
    const user = process.env.SMTP_USER?.trim();
    const pass = process.env.SMTP_PASS;

    if (!host) {
      return null;
    }

    return nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      ...(user && pass ? { auth: { user, pass } } : {}),
    });
  }

  public static async sendPasswordResetCode(
    email: string,
    code: string,
    name?: string
  ): Promise<void> {
    const transporter = this.createTransporter();
    const from = process.env.MAIL_FROM?.trim() || 'QuickBiz <no-reply@quickbiz.app>';

    if (!transporter) {
      if (process.env.NODE_ENV !== 'production') {
        console.log(`[MAIL DEV FALLBACK] Password reset code for ${email}: ${code}`);
      } else {
        console.error('[MAIL] SMTP configuration missing in production; password reset email not sent.');
      }
      return;
    }

    const greeting = name ? `Hi ${name},` : 'Hi,';
    const text = [
      greeting,
      '',
      `Your QuickBiz password reset code is: ${code}`,
      '',
      'This code expires in 15 minutes. If you did not request a password reset, you can safely ignore this email.',
    ].join('\n');

    await transporter.sendMail({
      from,
      to: email,
      subject: 'Your QuickBiz password reset code',
      text,
    });
  }
}
