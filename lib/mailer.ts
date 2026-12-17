import nodemailer, { type Transporter } from 'nodemailer';

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}

export interface SendEmailResult {
  ok: boolean;
  error?: string;
  code?: string;
}

/** Samarkan alamat email agar log tidak memuat data pribadi lengkap. */
export function maskEmail(value: string): string {
  const email = value.trim();
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export function isMailerConfigured(): boolean {
  return Boolean(
    process.env.GMAIL_USER?.trim() && process.env.GMAIL_APP_PASSWORD?.trim(),
  );
}

let cachedTransporter: Transporter | null = null;
// Sidik kredensial terakhir (tidak pernah dicetak ke log). Bila env berubah,
// transporter lama dibuang dan dibuat ulang agar tidak memakai kredensial basi.
let cachedCredentialKey: string | null = null;

function credentialKey(user: string, pass: string): string {
  return `${user}\u0000${pass}`;
}

function getFromAddress(user: string): string {
  const name = process.env.NEWSLETTER_FROM_NAME?.trim() || 'KABARLOKA';
  const address = process.env.NEWSLETTER_FROM_EMAIL?.trim() || user;
  return `"${name.replace(/"/g, '')}" <${address}>`;
}

function getTransporter(): { transporter: Transporter; user: string } | null {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.trim();
  if (!user || !pass) {
    if (cachedTransporter) {
      cachedTransporter.close?.();
      cachedTransporter = null;
      cachedCredentialKey = null;
    }
    return null;
  }

  const key = credentialKey(user, pass);
  if (cachedTransporter && cachedCredentialKey === key) {
    return { transporter: cachedTransporter, user };
  }

  if (cachedTransporter) {
    cachedTransporter.close?.();
    cachedTransporter = null;
  }

  cachedTransporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });
  cachedCredentialKey = key;
  console.log(
    `[mailer] transporter SMTP Gmail dibuat untuk ${maskEmail(user)}.`,
  );

  return { transporter: cachedTransporter, user };
}

/** Ambil kode error SMTP yang aman dicatat (tanpa kredensial). */
function describeError(error: unknown): { message: string; code?: string } {
  if (!error || typeof error !== 'object') {
    return { message: 'unknown error' };
  }
  const err = error as { message?: string; code?: string; responseCode?: number };
  const code = err.code
    ? String(err.code)
    : err.responseCode
      ? `SMTP_${err.responseCode}`
      : undefined;
  return {
    message: err.message ? String(err.message) : 'unknown error',
    code,
  };
}

export async function sendEmail(
  options: SendEmailOptions,
): Promise<SendEmailResult> {
  const context = getTransporter();
  if (!context) {
    console.warn(
      '[mailer] GMAIL_USER/GMAIL_APP_PASSWORD belum dikonfigurasi; email tidak dikirim.',
    );
    return {
      ok: false,
      error: 'GMAIL_USER/GMAIL_APP_PASSWORD belum dikonfigurasi.',
      code: 'NOT_CONFIGURED',
    };
  }

  const recipients = Array.isArray(options.to) ? options.to : [options.to];
  const maskedTo = recipients.map(maskEmail).join(', ');

  try {
    await context.transporter.sendMail({
      from: getFromAddress(context.user),
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
    });
    console.log(
      `[mailer] email terkirim dari ${maskEmail(context.user)} ke ${maskedTo} (subjek: ${options.subject}).`,
    );
    return { ok: true };
  } catch (error) {
    const described = describeError(error);
    console.error(
      `[mailer] gagal mengirim email ke ${maskedTo}` +
        (described.code ? ` (kode: ${described.code})` : '') +
        `: ${described.message}`,
    );
    return {
      ok: false,
      error: described.message,
      code: described.code,
    };
  }
}
