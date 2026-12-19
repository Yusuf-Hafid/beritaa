import nodemailer, { type Transporter } from 'nodemailer';

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  headers?: Record<string, string>;
}

export interface SendEmailResult {
  ok: boolean;
  error?: string;
  code?: string;
  /** Jumlah percobaan SMTP yang dilakukan (termasuk retry). */
  attempts?: number;
  /** Apakah kegagalan terakhir tergolong error sementara yang layak di-retry. */
  transient?: boolean;
}

const SMTP_MAX_ATTEMPTS = 3;
const SMTP_RETRY_BASE_DELAY_MS = 400;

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

/** Samarkan semua alamat email yang mungkin muncul di pesan error SMTP. */
export function redactEmails(value: string): string {
  return value.replace(
    /[a-z0-9!#$%&'*+/=?^_`{|}~.-]+@[a-z0-9.-]+\.[a-z]{2,24}/gi,
    (match) => maskEmail(match),
  );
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

function responseCodeOf(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const raw = (error as { responseCode?: unknown }).responseCode;
  const numeric = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : undefined;
}

/**
 * Error SMTP sementara: balasan 4xx (mis. 421/450/451/452/454) atau gangguan
 * koneksi/timeout. Error autentikasi (5xx/EAUTH) dan alamat ditolak (5xx)
 * dianggap permanen sehingga tidak di-retry.
 */
export function isTransientSmtpError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const responseCode = responseCodeOf(error);
  if (responseCode !== undefined) {
    return responseCode >= 400 && responseCode < 500;
  }

  const rawCode = (error as { code?: unknown }).code;
  const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';
  return [
    'ETIMEDOUT',
    'ETIMEOUT',
    'ESOCKET',
    'ECONNECTION',
    'ECONNRESET',
    'ECONNREFUSED',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EAI_AGAIN',
    'EPIPE',
  ].includes(code);
}

/** Ambil kode error SMTP yang aman dicatat (tanpa kredensial/email). */
function describeError(error: unknown): { message: string; code?: string } {
  if (!error || typeof error !== 'object') {
    return { message: 'unknown error' };
  }
  const err = error as { message?: string; code?: string };
  const responseCode = responseCodeOf(error);
  const rawCode =
    typeof err.code === 'string' && err.code.trim()
      ? err.code.trim().replace(/[^A-Za-z0-9_]/g, '').slice(0, 40)
      : '';
  const code = responseCode ? `SMTP_${responseCode}` : rawCode || undefined;
  return {
    message: redactEmails(err.message ? String(err.message) : 'unknown error'),
    code,
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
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
      attempts: 0,
      transient: false,
    };
  }

  const recipients = Array.isArray(options.to) ? options.to : [options.to];
  const maskedTo = recipients.map(maskEmail).join(', ');

  let lastFailure: SendEmailResult = {
    ok: false,
    error: 'unknown error',
    attempts: 0,
    transient: false,
  };

  for (let attempt = 1; attempt <= SMTP_MAX_ATTEMPTS; attempt += 1) {
    try {
      await context.transporter.sendMail({
        from: getFromAddress(context.user),
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
        headers: options.headers,
      });
      console.log(
        `[mailer] email terkirim dari ${maskEmail(context.user)} ke ${maskedTo} (subjek: ${options.subject}, percobaan ${attempt}/${SMTP_MAX_ATTEMPTS}).`,
      );
      return { ok: true, attempts: attempt };
    } catch (error) {
      const described = describeError(error);
      const transient = isTransientSmtpError(error);
      const willRetry = transient && attempt < SMTP_MAX_ATTEMPTS;
      lastFailure = {
        ok: false,
        error: described.message,
        code: described.code,
        attempts: attempt,
        transient,
      };
      console.error(
        `[mailer] gagal mengirim email ke ${maskedTo} (percobaan ${attempt}/${SMTP_MAX_ATTEMPTS}` +
          (described.code ? `, kode: ${described.code}` : '') +
          (willRetry ? ', mencoba ulang' : ', tidak di-retry') +
          `): ${described.message}`,
      );
      if (!willRetry) return lastFailure;
      await delay(SMTP_RETRY_BASE_DELAY_MS * 2 ** (attempt - 1));
    }
  }

  return lastFailure;
}
