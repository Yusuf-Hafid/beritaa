import { NextResponse } from 'next/server';
import { isPublishableArticle } from '@/lib/gnews';
import { getAllNewsArticles } from '@/lib/gnews';
import type { Article } from '@/lib/types';
import { categories } from '@/data/categories';
import {
  createAdminClient,
  isSupabaseAdminConfigured,
} from '@/utils/supabase/server';
import { sendEmail } from '@/lib/mailer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SITE_URL = 'https://kabarloka.vercel.app';
const DIGEST_SIZE = 8;

const EDITION_ALIASES: Record<string, 'harian' | 'ekonomi' | 'mingguan'> = {
  harian: 'harian',
  daily: 'harian',
  ekonomi: 'ekonomi',
  economy: 'ekonomi',
  mingguan: 'mingguan',
  weekly: 'mingguan',
};

const EDITION_META: Record<'harian' | 'ekonomi' | 'mingguan', { subject: string; heading: string }> = {
  harian: { subject: 'Ringkasan Berita Hari Ini - KABARLOKA', heading: 'Ringkasan Berita Hari Ini' },
  ekonomi: { subject: 'Ekonomi & Pasar - KABARLOKA', heading: 'Ekonomi & Pasar' },
  mingguan: { subject: 'Analisis Mingguan - KABARLOKA', heading: 'Analisis Mingguan' },
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function categoryName(slug: string): string {
  return categories.find((c) => c.slug === slug)?.name ?? slug;
}

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return true;
  const auth = request.headers.get('authorization') ?? '';
  return auth === `Bearer ${secret}`;
}

function fail(code: string, status: number) {
  return NextResponse.json({ error: code }, { status });
}

/** Kategori yang relevan berdasarkan edisi yang dipilih pelanggan. */
function categoriesForEditions(editions: unknown): Set<string> | null {
  const list = Array.isArray(editions)
    ? editions.map((e) => String(e).toLowerCase())
    : [];
  if (list.some((e) => e === 'harian' || e === 'mingguan')) return null;
  const cats = new Set<string>();
  if (list.includes('ekonomi')) cats.add('ekonomi');
  return cats.size > 0 ? cats : null;
}

async function loadArticlePool(): Promise<Article[]> {
  try {
    const all = await getAllNewsArticles('id');
    return all.filter(isPublishableArticle);
  } catch (error) {
    console.warn(
      '[newsletter/send] gagal memuat artikel:',
      error instanceof Error ? error.message : 'unknown',
    );
    return [];
  }
}

function pickArticles(pool: Article[], editions: unknown): Article[] {
  const cats = categoriesForEditions(editions);
  const filtered =
    cats === null
      ? pool
      : pool.filter((a) => cats.has(a.category));
  const sorted = [...filtered].sort(
    (a, b) =>
      new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );
  const seen = new Set<string>();
  const result: Article[] = [];
  for (const a of sorted) {
    if (seen.has(a.slug)) continue;
    seen.add(a.slug);
    result.push(a);
    if (result.length >= DIGEST_SIZE) break;
  }
  return result;
}

function buildArticleHtml(article: Article): string {
  const url = `${SITE_URL}/artikel/${encodeURIComponent(article.slug)}`;
  const excerpt = escapeHtml((article.excerpt || '').slice(0, 220));
  return (
    '<div style="margin:0 0 20px;padding:0 0 20px;border-bottom:1px solid #eee;">' +
    '<p style="margin:0 0 4px;font-size:11px;color:#c0392b;text-transform:uppercase;font-weight:700;letter-spacing:.04em;">' +
    escapeHtml(categoryName(article.category)) +
    '</p>' +
    '<h3 style="margin:0 0 6px;font-size:16px;line-height:1.4;">' +
    '<a href="' +
    url +
    '" style="color:#1a1a1a;text-decoration:none;">' +
    escapeHtml(article.title) +
    '</a></h3>' +
    '<p style="margin:0 0 10px;color:#555;font-size:14px;line-height:1.6;">' +
    excerpt +
    '</p>' +
    '<a href="' +
    url +
    '" style="color:#c0392b;font-size:13px;font-weight:600;text-decoration:none;">Baca Selengkapnya &rarr;</a>' +
    '</div>'
  );
}

function buildDigestHtml(articles: Article[], heading: string = 'Ringkasan Berita Hari Ini'): string {
  const list = articles.map(buildArticleHtml).join('');
  return (
    '<!DOCTYPE html><html lang="id"><head><meta charset="utf-8" />' +
    '<meta name="viewport" content="width=device-width,initial-scale=1" /></head>' +
    '<body style="margin:0;padding:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 0;">' +
    '<tr><td align="center">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:10px;overflow:hidden;max-width:600px;">' +
    '<tr><td style="background:#c0392b;padding:22px 26px;color:#ffffff;">' +
    '<h1 style="margin:0;font-size:24px;font-weight:700;">KABARLOKA</h1>' +
    '<p style="margin:4px 0 0;font-size:13px;opacity:.92;">' + escapeHtml(heading) + '</p>' +
    '</td></tr>' +
    '<tr><td style="padding:26px;">' +
    '<p style="margin:0 0 18px;color:#333;font-size:15px;line-height:1.6;">Berikut ringkasan berita terbaru pilihan untuk Anda hari ini.</p>' +
    list +
    '<p style="margin:24px 0 0;">' +
    '<a href="' +
    SITE_URL +
    '" style="display:inline-block;background:#c0392b;color:#ffffff;padding:11px 20px;border-radius:6px;text-decoration:none;font-size:14px;font-weight:600;">Buka KABARLOKA</a>' +
    '</p>' +
    '</td></tr>' +
    '<tr><td style="padding:16px 26px;background:#f4f4f5;color:#6b7280;font-size:12px;line-height:1.5;">' +
    'Anda menerima email ini karena berlangganan newsletter KABARLOKA. ' +
    'Kami tidak membagikan alamat email Anda ke pihak ketiga.' +
    '</td></tr>' +
    '</table></td></tr></table></body></html>'
  );
}

async function handle(request: Request) {
  if (!isAuthorized(request)) {
    return fail('unauthorized', 401);
  }

  if (!isSupabaseAdminConfigured()) {
    console.error('[newsletter/send] Supabase admin client belum dikonfigurasi.');
    return fail('unavailable', 503);
  }

  const supabase = createAdminClient();

  const url = new URL(request.url);
  const rawEdition = url.searchParams.get('edition');
  let targetEdition: 'harian' | 'ekonomi' | 'mingguan' | null = null;
  let isAll = true;
  if (rawEdition && rawEdition.trim() !== '') {
    const norm = rawEdition.trim().toLowerCase();
    if (norm === 'all') {
      isAll = true;
    } else {
      const mapped = EDITION_ALIASES[norm];
      if (!mapped) return fail('invalid_edition', 400);
      targetEdition = mapped;
      isAll = false;
    }
  }

  let allSubscribers: { email: string; editions: unknown }[] = [];
  try {
    const { data, error } = await supabase
      .from('newsletter_subscribers')
      .select('email, editions');
    if (error) {
      console.error('[newsletter/send] read failed:', error.message);
      return fail('server_error', 500);
    }
    allSubscribers = (data ?? []) as { email: string; editions: unknown }[];
  } catch (error) {
    console.error(
      '[newsletter/send] unexpected read error:',
      error instanceof Error ? error.message : 'unknown',
    );
    return fail('server_error', 500);
  }

  const subscribers = isAll
    ? allSubscribers
    : allSubscribers.filter((sub) => {
        const list = Array.isArray(sub.editions)
          ? sub.editions.map((e) => String(e).toLowerCase())
          : [];
        return targetEdition !== null && list.includes(targetEdition);
      });

  if (subscribers.length === 0) {
    return NextResponse.json(
      { success: true, sent: 0, message: 'Tidak ada pelanggan.' },
      { status: 200 },
    );
  }

  const pool = await loadArticlePool();

  let sent = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const sub of subscribers) {
    const email = String(sub.email ?? '').trim().toLowerCase();
    if (!email) continue;

    const editionsForPick = isAll ? sub.editions : [targetEdition as string];
    const articles = pickArticles(pool, editionsForPick);
    if (articles.length === 0) {
      console.warn('[newsletter/send] tidak ada artikel untuk', email);
      continue;
    }

    const meta = isAll
      ? { subject: 'Ringkasan Berita Hari Ini - KABARLOKA', heading: 'Ringkasan Berita Hari Ini' }
      : EDITION_META[targetEdition as 'harian' | 'ekonomi' | 'mingguan'];
    const html = buildDigestHtml(articles, meta.heading);
    const result = await sendEmail({
      to: email,
      subject: meta.subject,
      html,
    });

    if (result.ok) {
      sent += 1;
      console.log('[newsletter/send] digest terkirim ke', email);
    } else {
      failed += 1;
      errors.push(`${email}: ${result.error ?? 'unknown'}`);
      console.error('[newsletter/send] gagal kirim ke', email, result.error);
    }
  }

  return NextResponse.json(
    {
      success: true,
      total: subscribers.length,
      sent,
      failed,
      errors: errors.length > 0 ? errors : undefined,
    },
    { status: 200 },
  );
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
