import { NextResponse } from 'next/server';
import { isMailerConfigured, maskEmail, sendEmail } from '@/lib/mailer';
import {
  buildConfirmUrl,
  createNewsletterToken,
  createRateLimiter,
  getClientKey,
  getSiteOrigin,
  isNewsletterTokenConfigured,
  normalizeEditions,
  validateEmail,
  verifyEmailDomain,
  verifyNewsletterToken,
  type NewsletterEdition,
} from '@/lib/newsletter';
import {
  createAdminClient,
  isSupabaseAdminConfigured,
} from '@/utils/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const limiter = createRateLimiter({
  max: 10,
  windowMs: 60 * 60 * 1000,
});
const emailLimiter = createRateLimiter({ max: 3, windowMs: 15 * 60 * 1000 });

const EDITION_LABELS: Record<NewsletterEdition, string> = {
  harian: 'Ringkasan Harian',
  ekonomi: 'Ekonomi & Pasar',
  mingguan: 'Analisis Mingguan',
};

function fail(
  code: string,
  status: number,
  headers?: Record<string, string>,
) {
  return NextResponse.json({ error: code }, { status, headers });
}

/** PostgREST memakai PGRST205 saat tabel belum ada; Postgres memakai 42P01. */
function isMissingTable(error: { code?: string; message?: string }): boolean {
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /schema cache/i.test(error.message ?? '')
  );
}

function logMissingTable(
  where: string,
  error: { code?: string; message?: string },
) {
  console.error(
    `[newsletter] ${where}: tabel newsletter_subscribers belum ada atau tidak dapat diakses. ` +
      'code=' +
      (error.code ?? 'unknown') +
      ', message=' +
      (error.message ?? 'unknown') +
      '. Jalankan supabase/migrations/20261202_create_newsletter_subscribers.sql.',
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

async function sendVerificationEmail(
  email: string,
  editions: NewsletterEdition[],
  confirmUrl: string,
): Promise<void> {
  const editionList = editions.map((e) => EDITION_LABELS[e]).join(', ');
  const safeUrl = escapeHtml(confirmUrl);
  const safeEditions = escapeHtml(editionList);

  const html =
    '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8" />' +
    '<meta name="viewport" content="width=device-width,initial-scale=1" /></head>' +
    '<body style="margin:0;padding:24px 12px;background-color:#f4f4f5;font-family:Arial,sans-serif;color:#1a1a1a;line-height:1.6;">' +
    '<div style="max-width:560px;margin:0 auto;background-color:#ffffff;border-radius:10px;overflow:hidden;">' +
    '<div style="background-color:#1046A8;padding:20px 24px;"><h1 style="margin:0;font-size:22px;color:#ffffff;">KABARLOKA</h1></div>' +
    '<div style="padding:24px;">' +
    '<h2 style="margin:0 0 12px;font-size:20px;">Konfirmasi Langganan Newsletter</h2>' +
    '<p style="margin:0 0 12px;">Halo,</p>' +
    '<p style="margin:0 0 12px;">Kami menerima permintaan berlangganan newsletter KABARLOKA dengan alamat email ini. Buka tautan di bawah untuk mengaktifkan langganan Anda.</p>' +
    '<p style="margin:0 0 12px;"><strong>Edisi yang dipilih:</strong> ' +
    safeEditions +
    '</p>' +
    '<p style="margin:0 0 20px;"><a href="' +
    safeUrl +
    '" style="display:inline-block;background-color:#1046A8;color:#ffffff;padding:12px 22px;border-radius:6px;text-decoration:none;font-weight:700;">Aktifkan Langganan</a></p>' +
    '<p style="margin:0 0 12px;font-size:12px;color:#6b7280;">Tautan berlaku 24 jam. Jika tombol tidak berfungsi, salin tautan ini ke browser Anda:<br />' +
    safeUrl +
    '</p>' +
    '<p style="margin:0 0 12px;font-size:13px;color:#6b7280;">Abaikan email ini jika Anda tidak merasa mendaftar. Tanpa konfirmasi, email Anda tidak tersimpan sebagai pelanggan.</p>' +
    '<p style="margin:0;">Salam,<br />Tim KABARLOKA</p>' +
    '</div></div></body></html>';

  const text = [
    'KABARLOKA - Konfirmasi Langganan Newsletter',
    '',
    'Halo,',
    'Kami menerima permintaan berlangganan newsletter KABARLOKA dengan alamat email ini.',
    'Buka tautan berikut untuk mengaktifkan langganan (berlaku 24 jam):',
    confirmUrl,
    '',
    `Edisi yang dipilih: ${editionList}`,
    '',
    'Abaikan email ini jika Anda tidak merasa mendaftar. Tanpa konfirmasi, email Anda tidak tersimpan sebagai pelanggan.',
    '',
    'Salam,',
    'Tim KABARLOKA',
  ].join('\n');

  const result = await sendEmail({
    to: email,
    subject: 'Konfirmasi Langganan Newsletter KABARLOKA',
    html,
    text,
  });

  if (result.ok) {
    console.log('[newsletter] Email verifikasi terkirim ke', maskEmail(email));
  } else {
    console.error(
      '[newsletter] Gagal mengirim email verifikasi ke',
      maskEmail(email),
      result.error,
    );
  }
}

async function sendWelcomeEmail(
  email: string,
  editions: NewsletterEdition[],
): Promise<void> {
  if (!isMailerConfigured()) return;
  const editionList = editions.map((e) => EDITION_LABELS[e]).join(', ');
  const html =
    '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8" /></head>' +
    '<body style="font-family: Arial, sans-serif; color: #1a1a1a; line-height: 1.6;">' +
    '<h2 style="color: #1046A8;">Selamat Datang di Newsletter KABARLOKA</h2>' +
    '<p>Halo,</p>' +
    '<p>Langganan Anda sudah aktif. Anda akan menerima ringkasan berita pilihan langsung ke kotak masuk Anda.</p>' +
    '<p><strong>Edisi yang Anda pilih:</strong> ' +
    escapeHtml(editionList) +
    '</p>' +
    '<p>Berhenti berlangganan kapan saja lewat tautan di footer setiap email atau halaman Newsletter.</p>' +
    '<p>Salam,<br />Tim KABARLOKA</p>' +
    '</body></html>';

  const result = await sendEmail({
    to: email,
    subject: 'Selamat Datang di Newsletter KABARLOKA',
    html,
  });

  if (result.ok) {
    console.log('[newsletter] Email sambutan terkirim ke', maskEmail(email));
  } else {
    console.error(
      '[newsletter] Gagal mengirim email sambutan ke',
      maskEmail(email),
      result.error,
    );
  }
}

function errorCodeForInvalidEmail(
  reason: 'empty' | 'format' | 'disposable',
): string {
  return reason === 'disposable' ? 'disposable_email' : 'invalid_email';
}

export async function POST(request: Request) {
  const retryAfter = limiter.consume(getClientKey(request));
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

  const { email, editions, source } = payload as {
    email?: unknown;
    editions?: unknown;
    source?: unknown;
  };

  const emailCheck = validateEmail(email);
  if (!emailCheck.ok) {
    return fail(errorCodeForInvalidEmail(emailCheck.reason), 400);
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

  const validatedEditions = normalizeEditions(editions);
  if (validatedEditions.length === 0) {
    return fail('no_editions', 400);
  }

  const validatedSource = source === 'footer' ? 'footer' : 'page';

  if (
    !isSupabaseAdminConfigured() ||
    !isMailerConfigured() ||
    !isNewsletterTokenConfigured()
  ) {
    console.error(
      '[newsletter] konfigurasi belum lengkap: supabase=' +
        (isSupabaseAdminConfigured() ? 'set' : 'missing') +
        ', mailer=' +
        (isMailerConfigured() ? 'set' : 'missing') +
        ', token=' +
        (isNewsletterTokenConfigured() ? 'set' : 'missing'),
    );
    return fail('unavailable', 503);
  }

  const supabase = createAdminClient();

  try {
    const { data: existing, error: readError } = await supabase
      .from('newsletter_subscribers')
      .select('id, editions')
      .eq('email', trimmedEmail)
      .maybeSingle();

    if (readError) {
      if (isMissingTable(readError)) {
        logMissingTable('read failed', readError);
        return fail('unavailable', 503);
      }
      console.error('[newsletter] read failed:', readError.message);
      return fail('server_error', 500);
    }

    const currentEditions =
      existing && Array.isArray(existing.editions)
        ? (existing.editions as string[])
        : [];
    const mergedEditions = normalizeEditions([
      ...currentEditions,
      ...validatedEditions,
    ]);

    const token = createNewsletterToken({
      purpose: 'subscribe',
      email: trimmedEmail,
      editions: mergedEditions,
      source: validatedSource,
    });
    if (!token) return fail('unavailable', 503);

    const origin = getSiteOrigin(request);
    const confirmUrl = buildConfirmUrl(
      origin,
      '/api/newsletter',
      token,
    );

    await sendVerificationEmail(trimmedEmail, mergedEditions, confirmUrl);

    console.log(
      '[newsletter] verifikasi langganan dikirim ke',
      maskEmail(trimmedEmail),
      '(edisi=' + mergedEditions.join(',') + ')',
    );

    // Respons seragam: tidak membocorkan apakah email sudah terdaftar.
    return NextResponse.json(
      { success: true, verificationRequired: true },
      { status: 202 },
    );
  } catch (error) {
    console.error(
      '[newsletter] unexpected error:',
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
  const redirect = (key: 'verify' | 'unsubscribe', value: string) => {
    const url = new URL('/newsletter', origin);
    url.searchParams.set(key, value);
    url.hash = key === 'verify' ? 'daftar-title' : 'batal-title';
    return NextResponse.redirect(url, 303);
  };

  const token = target.searchParams.get('token');
  const verified = verifyNewsletterToken(token, 'subscribe');
  if (!verified.ok) {
    return redirect('verify', verified.reason);
  }

  const { email } = verified.payload;
  const pickedEditions = normalizeEditions(verified.payload.editions);
  if (pickedEditions.length === 0) {
    return redirect('verify', 'invalid');
  }
  if (!isSupabaseAdminConfigured()) {
    return redirect('verify', 'unavailable');
  }

  const supabase = createAdminClient();
  try {
    const { data: existing, error: readError } = await supabase
      .from('newsletter_subscribers')
      .select('id, editions')
      .eq('email', email)
      .maybeSingle();

    if (readError) {
      if (isMissingTable(readError)) {
        logMissingTable('confirm read failed', readError);
        return redirect('verify', 'unavailable');
      }
      console.error('[newsletter] confirm read failed:', readError.message);
      return redirect('verify', 'error');
    }

    if (existing) {
      const current = Array.isArray(existing.editions)
        ? (existing.editions as string[])
        : [];
      const merged = normalizeEditions([...current, ...pickedEditions]);
      const { error: updateError } = await supabase
        .from('newsletter_subscribers')
        .update({ editions: merged, source: verified.payload.source })
        .eq('id', existing.id);
      if (updateError) {
        console.error('[newsletter] confirm update failed:', updateError.message);
        return redirect('verify', 'error');
      }
    } else {
      const { error: insertError } = await supabase
        .from('newsletter_subscribers')
        .insert({
          email,
          editions: pickedEditions,
          source: verified.payload.source,
        });
      if (insertError) {
        if (insertError.code === '23505') {
          // Sudah dibuat permintaan lain; anggap berhasil.
        } else if (isMissingTable(insertError)) {
          logMissingTable('confirm insert failed', insertError);
          return redirect('verify', 'unavailable');
        } else {
          console.error('[newsletter] confirm insert failed:', insertError.message);
          return redirect('verify', 'error');
        }
      }
    }

    console.log('[newsletter] langganan terverifikasi untuk', maskEmail(email));
    try {
      await sendWelcomeEmail(email, pickedEditions);
    } catch (emailError) {
      console.error(
        '[newsletter] unexpected welcome email error:',
        emailError instanceof Error ? emailError.message : 'unknown',
      );
    }
    return redirect('verify', 'success');
  } catch (error) {
    console.error(
      '[newsletter] confirm unexpected error:',
      error instanceof Error ? error.message : 'unknown',
    );
    return redirect('verify', 'error');
  }
}
