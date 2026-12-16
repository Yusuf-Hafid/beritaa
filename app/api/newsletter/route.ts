import { NextResponse } from 'next/server';
import { isMailerConfigured, maskEmail, sendEmail } from '@/lib/mailer';
import {
  createAdminClient,
  isSupabaseAdminConfigured,
} from '@/utils/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/** Edisi yang tersedia di UI; nilai lain ditolak. */
const EDITIONS = ['harian', 'ekonomi', 'mingguan'] as const;
type Edition = (typeof EDITIONS)[number];

const MAX_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 60 * 60 * 1000;
const MAX_TRACKED_CLIENTS = 5_000;

type AttemptWindow = { count: number; resetAt: number };
const attempts = new Map<string, AttemptWindow>();

/**
 * Rate limit in-memory per instance proses: cepat dan tanpa dependensi baru.
 * Catatan serverless multi-instance: kuota dihitung per instance, sehingga
 * batas efektif bisa kelipatan jumlah instance aktif. Ini tetap meredam
 * penyalahgunaan; batas global memerlukan store bersama (mis. Redis) dengan
 * kunci klien yang sama.
 */
function pruneExpired(now: number) {
  for (const [key, entry] of attempts) {
    if (entry.resetAt <= now) attempts.delete(key);
  }
}

/** Buang entri yang paling cepat kedaluwarsa agar map tetap terbatas. */
function evictSoonestExpiring() {
  let target: string | undefined;
  let soonest = Number.POSITIVE_INFINITY;
  for (const [key, entry] of attempts) {
    if (entry.resetAt < soonest) {
      soonest = entry.resetAt;
      target = key;
    }
  }
  if (target !== undefined) attempts.delete(target);
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getClientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const firstHop = forwarded?.split(',')[0]?.trim();
  return firstHop || request.headers.get('x-real-ip')?.trim() || 'unknown';
}

/**
 * Mencatat satu percobaan dan mengembalikan detik tunggu bila kuota habis.
 * `0` berarti permintaan boleh dilanjutkan.
 */
function consumeAttempt(key: string, now: number): number {
  pruneExpired(now);

  const entry = attempts.get(key);
  if (entry) {
    if (entry.count >= MAX_ATTEMPTS) {
      return Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    }
    entry.count += 1;
    return 0;
  }

  if (attempts.size >= MAX_TRACKED_CLIENTS) evictSoonestExpiring();
  attempts.set(key, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS });
  return 0;
}

/** PostgREST memakai PGRST205 saat tabel belum ada; Postgres memakai 42P01. */
function isMissingTable(error: { code?: string; message?: string }): boolean {
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    /schema cache/i.test(error.message ?? '')
  );
}

function normalizeEditions(value: unknown): Edition[] {
  if (!Array.isArray(value)) return [];
  const picked = new Set<Edition>();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const normalized = item.trim().toLowerCase();
    if ((EDITIONS as readonly string[]).includes(normalized)) {
      picked.add(normalized as Edition);
    }
  }
  // Urutan stabil sesuai daftar edisi, bukan urutan kiriman klien.
  return EDITIONS.filter((edition) => picked.has(edition));
}

/** Kode error stabil; teks yang dilihat pengguna diterjemahkan di klien. */
function fail(code: string, status: number, headers?: Record<string, string>) {
  return NextResponse.json({ error: code }, { status, headers });
}

const EDITION_LABELS: Record<Edition, string> = {
  harian: 'Ringkasan Harian',
  ekonomi: 'Ekonomi & Pasar',
  mingguan: 'Analisis Mingguan',
};

async function sendWelcomeEmail(email: string, editions: Edition[]): Promise<void> {
  if (!isMailerConfigured()) {
    console.warn('[newsletter] GMAIL_USER/GMAIL_APP_PASSWORD belum dikonfigurasi; email sambutan dilewati.');
    return;
  }

  const editionList = editions.map((e) => EDITION_LABELS[e]).join(', ');

  const html =
    '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8" /></head>' +
    '<body style="font-family: Arial, sans-serif; color: #1a1a1a; line-height: 1.6;">' +
    '<h2 style="color: #c0392b;">Selamat Datang di Newsletter KABARLOKA</h2>' +
    '<p>Halo,</p>' +
    '<p>Terima kasih telah berlangganan newsletter KABARLOKA. Anda akan menerima ringkasan berita pilihan langsung ke kotak masuk Anda.</p>' +
    '<p><strong>Edisi yang Anda pilih:</strong> ' + editionList + '</p>' +
    '<p>Kami tidak membagikan alamat email Anda ke pihak ketiga dan hanya mengirim email sesuai jadwal edisi.</p>' +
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
    console.error('[newsletter] Gagal mengirim email sambutan ke', maskEmail(email), result.error);
  }
}

export async function POST(request: Request) {
  // Batasi semua percobaan, bukan hanya yang gagal validasi.
  const retryAfter = consumeAttempt(getClientKey(request), Date.now());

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

  const trimmedEmail =
    typeof email === 'string' ? email.trim().toLowerCase() : '';

  if (!trimmedEmail || trimmedEmail.length > 254 || !EMAIL_PATTERN.test(trimmedEmail)) {
    return fail('invalid_email', 400);
  }

  const validatedEditions = normalizeEditions(editions);
  if (validatedEditions.length === 0) {
    return fail('no_editions', 400);
  }

  const validatedSource = source === 'footer' ? 'footer' : 'page';

  if (!isSupabaseAdminConfigured()) {
    console.error(
      '[newsletter] Supabase admin client belum dikonfigurasi. ' +
        'NEXT_PUBLIC_SUPABASE_URL=' +
        (process.env.NEXT_PUBLIC_SUPABASE_URL ? 'set' : 'missing') +
        ', SUPABASE_SERVICE_ROLE_KEY=' +
        (process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.SUPABASE_SERVICE_KEY ||
        process.env.SUPABASE_SECRET_KEY ||
        process.env.SUPABASE_SERVICE_ROLE
          ? 'set'
          : 'missing'),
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
        console.error(
          '[newsletter] Tabel newsletter_subscribers belum ada atau tidak dapat diakses. ' +
            'code=' +
            (readError.code ?? 'unknown') +
            ', message=' +
            (readError.message ?? 'unknown') +
            '. Jalankan supabase/migrations/20261202_create_newsletter_subscribers.sql.'
        );
        return fail('unavailable', 503);
      }
      console.error('[newsletter] read failed:', readError.message);
      return fail('server_error', 500);
    }

    if (existing) {
      const currentEditions = Array.isArray(existing.editions)
        ? (existing.editions as string[])
        : [];
      const mergedEditions = normalizeEditions([
        ...currentEditions,
        ...validatedEditions,
      ]);

      const { error: updateError } = await supabase
        .from('newsletter_subscribers')
        .update({ editions: mergedEditions, source: validatedSource })
        .eq('id', existing.id);

      if (updateError) {
        console.error('[newsletter] update failed:', updateError.message);
        return fail('server_error', 500);
      }

      try {
        await sendWelcomeEmail(trimmedEmail, mergedEditions);
      } catch (emailError) {
        console.error(
          '[newsletter] unexpected welcome email error:',
          emailError instanceof Error ? emailError.message : 'unknown',
        );
      }

      // Respons seragam agar tidak membocorkan status langganan sebuah email.
      return NextResponse.json({ success: true }, { status: 200 });
    }

    const { error: insertError } = await supabase
      .from('newsletter_subscribers')
      .insert({
        email: trimmedEmail,
        editions: validatedEditions,
        source: validatedSource,
      });

    if (insertError) {
      // Balapan dua permintaan bersamaan: baris sudah dibuat permintaan lain.
      if (insertError.code === '23505') {
        return NextResponse.json({ success: true }, { status: 200 });
      }
      if (isMissingTable(insertError)) {
        console.error(
          '[newsletter] Tabel newsletter_subscribers belum ada atau tidak dapat diakses. ' +
            'code=' +
            (insertError.code ?? 'unknown') +
            ', message=' +
            (insertError.message ?? 'unknown') +
            '. Jalankan supabase/migrations/20261202_create_newsletter_subscribers.sql.'
        );
        return fail('unavailable', 503);
      }
      console.error('[newsletter] insert failed:', insertError.message);
      return fail('server_error', 500);
    }

    try {
      await sendWelcomeEmail(trimmedEmail, validatedEditions);
    } catch (emailError) {
      console.error(
        '[newsletter] unexpected welcome email error:',
        emailError instanceof Error ? emailError.message : 'unknown',
      );
    }

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    console.error(
      '[newsletter] unexpected error:',
      error instanceof Error ? error.message : 'unknown'
    );
    return fail('server_error', 500);
  }
}
