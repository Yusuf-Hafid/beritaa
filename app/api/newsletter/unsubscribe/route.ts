import { NextResponse } from 'next/server';
import { isMailerConfigured, maskEmail, sendEmail } from '@/lib/mailer';
import {
  buildConfirmUrl,
  createNewsletterToken,
  createRateLimiter,
  getClientKey,
  getSiteOrigin,
  isNewsletterTokenConfigured,
  validateEmail,
  verifyEmailDomain,
  verifyNewsletterToken,
} from '@/lib/newsletter';
import {
  createAdminClient,
  isSupabaseAdminConfigured,
} from '@/utils/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ipLimiter = createRateLimiter({ max: 5, windowMs: 60 * 60 * 1000 });
const emailLimiter = createRateLimiter({ max: 3, windowMs: 15 * 60 * 1000 });

function fail(
  code: string,
  status: number,
  headers?: Record<string, string>,
) {
  return NextResponse.json({ error: code }, { status, headers });
}

function isMissingTable(error: { code?: string; message?: string }): boolean {
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /schema cache/i.test(error.message ?? '')
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendUnsubscribeEmail(
  email: string,
  confirmUrl: string,
): Promise<boolean> {
  const safeUrl = escapeHtml(confirmUrl);
  const html =
    '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8" />' +
    '<meta name="viewport" content="width=device-width,initial-scale=1" /></head>' +
    '<body style="margin:0;padding:24px 12px;background-color:#f4f4f5;font-family:Arial,sans-serif;color:#1a1a1a;line-height:1.6;">' +
    '<div style="max-width:560px;margin:0 auto;background-color:#ffffff;border-radius:10px;overflow:hidden;">' +
    '<div style="background-color:#1046A8;padding:20px 24px;"><h1 style="margin:0;font-size:22px;color:#ffffff;">KABARLOKA</h1></div>' +
    '<div style="padding:24px;">' +
    '<h2 style="margin:0 0 12px;font-size:20px;">Konfirmasi Pembatalan Langganan</h2>' +
    '<p style="margin:0 0 12px;">Halo,</p>' +
    '<p style="margin:0 0 12px;">Kami menerima permintaan untuk berhenti berlangganan newsletter KABARLOKA dengan alamat email ini. Buka tautan di bawah untuk menyelesaikan pembatalan.</p>' +
    '<p style="margin:0 0 20px;"><a href="' +
    safeUrl +
    '" style="display:inline-block;background-color:#1046A8;color:#ffffff;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:700;">Batalkan Langganan</a></p>' +
    '<p style="margin:0 0 12px;font-size:12px;color:#6b7280;">Tautan berlaku 24 jam. Jika tombol tidak berfungsi, salin tautan ini ke browser Anda:<br />' +
    safeUrl +
    '</p>' +
    '<p style="margin:0 0 12px;font-size:13px;color:#6b7280;">Jika Anda tidak merasa meminta pembatalan, abaikan email ini. Langganan Anda tetap aktif.</p>' +
    '<p style="margin:0;">Salam,<br />Tim KABARLOKA</p>' +
    '</div></div></body></html>';

  const text = [
    'KABARLOKA - Konfirmasi Pembatalan Langganan',
    '',
    'Halo,',
    'Kami menerima permintaan untuk berhenti berlangganan newsletter KABARLOKA dengan alamat email ini.',
    'Buka tautan berikut untuk menyelesaikan pembatalan (berlaku 24 jam):',
    confirmUrl,
    '',
    'Jika Anda tidak merasa meminta pembatalan, abaikan email ini. Langganan Anda tetap aktif.',
    '',
    'Salam,',
    'Tim KABARLOKA',
  ].join('\n');

  const result = await sendEmail({
    to: email,
    subject: 'Konfirmasi Pembatalan Langganan KABARLOKA',
    html,
    text,
  });

  if (result.ok) {
    console.log('[newsletter/unsubscribe] Email konfirmasi terkirim ke', maskEmail(email));
    return true;
  }
  console.error(
    '[newsletter/unsubscribe] Gagal mengirim email konfirmasi ke',
    maskEmail(email),
    result.error,
  );
  return false;
}

/** Batalkan langganan langsung dari token (tautan GET maupun one-click POST). */
async function unsubscribeWithToken(
  token: string | null,
): Promise<
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'expired' | 'unavailable' | 'error' }
> {
  const verified = verifyNewsletterToken(token, 'unsubscribe');
  if (!verified.ok) return { ok: false, reason: verified.reason };

  if (!isSupabaseAdminConfigured()) return { ok: false, reason: 'unavailable' };

  const supabase = createAdminClient();
  try {
    const { error } = await supabase
      .from('newsletter_subscribers')
      .delete()
      .eq('email', verified.payload.email);
    if (error) {
      if (isMissingTable(error)) return { ok: false, reason: 'unavailable' };
      console.error('[newsletter/unsubscribe] delete failed:', error.message);
      return { ok: false, reason: 'error' };
    }
    console.log(
      '[newsletter/unsubscribe] langganan dibatalkan untuk',
      maskEmail(verified.payload.email),
    );
    return { ok: true };
  } catch (error) {
    console.error(
      '[newsletter/unsubscribe] unexpected delete error:',
      error instanceof Error ? error.message : 'unknown',
    );
    return { ok: false, reason: 'error' };
  }
}

export async function POST(request: Request) {
  let target: URL;
  try {
    target = new URL(request.url);
  } catch {
    return fail('invalid_request', 400);
  }

  // RFC 8058 one-click unsubscribe: mail client mengirim POST ke URL token
  // pada header List-Unsubscribe (tanpa body JSON/email dari pengguna).
  const token = target.searchParams.get('token');
  if (token) {
    const result = await unsubscribeWithToken(token);
    if (result.ok) {
      return NextResponse.json(
        { success: true, unsubscribed: true },
        { status: 200 },
      );
    }
    const status =
      result.reason === 'unavailable'
        ? 503
        : result.reason === 'error'
          ? 500
          : 400;
    const code =
      result.reason === 'invalid' || result.reason === 'expired'
        ? `token_${result.reason}`
        : result.reason;
    return fail(code, status);
  }

  const retryAfter = ipLimiter.consume(getClientKey(request));
  if (retryAfter > 0) {
    return fail('rate_limited', 429, { 'Retry-After': String(retryAfter) });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return fail('invalid_request', 400);
  }
  if (!payload || typeof payload !== 'object') {
    return fail('invalid_request', 400);
  }

  const { email } = payload as { email?: unknown };
  const emailCheck = validateEmail(email);
  if (!emailCheck.ok) {
    return fail(
      emailCheck.reason === 'disposable'
        ? 'disposable_email'
        : 'invalid_email',
      400,
    );
  }
  const trimmedEmail = emailCheck.email;

  const emailWait = emailLimiter.consume('email:' + trimmedEmail);
  if (emailWait > 0) {
    return fail('rate_limited', 429, { 'Retry-After': String(emailWait) });
  }

  const domainCheck = await verifyEmailDomain(trimmedEmail);
  if (!domainCheck.ok) {
    return fail('undeliverable_domain', 400);
  }

  if (
    !isSupabaseAdminConfigured() ||
    !isMailerConfigured() ||
    !isNewsletterTokenConfigured()
  ) {
    console.error('[newsletter/unsubscribe] konfigurasi belum lengkap.');
    return fail('unavailable', 503);
  }

  const supabase = createAdminClient();
  try {
    const { data: existing, error: readError } = await supabase
      .from('newsletter_subscribers')
      .select('id')
      .eq('email', trimmedEmail)
      .maybeSingle();

    if (readError) {
      if (isMissingTable(readError)) {
        console.error('[newsletter/unsubscribe] tabel pelanggan tidak tersedia.');
        return fail('unavailable', 503);
      }
      console.error('[newsletter/unsubscribe] read failed:', readError.message);
      return fail('server_error', 500);
    }

    if (existing) {
      const token = createNewsletterToken({
        purpose: 'unsubscribe',
        email: trimmedEmail,
      });
      if (!token) return fail('unavailable', 503);
      const confirmUrl = buildConfirmUrl(
        getSiteOrigin(request),
        '/api/newsletter/unsubscribe',
        token,
      );
      const sent = await sendUnsubscribeEmail(trimmedEmail, confirmUrl);
      if (!sent) return fail('email_failed', 502);
    } else {
      console.log(
        '[newsletter/unsubscribe] permintaan untuk email tidak terdaftar; tidak ada email dikirim.',
      );
    }

    // Respons seragam: tidak membocorkan status keberadaan email.
    return NextResponse.json(
      { success: true, confirmationRequired: true },
      { status: 202 },
    );
  } catch (error) {
    console.error(
      '[newsletter/unsubscribe] unexpected error:',
      error instanceof Error ? error.message : 'unknown',
    );
    return fail('server_error', 500);
  }
}

export async function GET(request: Request) {
  let target: URL;
  try {
    target = new URL(request.url);
  } catch {
    return fail('invalid_request', 400);
  }

  const origin = getSiteOrigin(request);
  const redirect = (value: string) => {
    const url = new URL('/newsletter', origin);
    url.searchParams.set('unsubscribe', value);
    url.hash = 'batal-title';
    return NextResponse.redirect(url, 303);
  };

  const result = await unsubscribeWithToken(target.searchParams.get('token'));
  if (result.ok) return redirect('success');
  return redirect(result.reason);
}
