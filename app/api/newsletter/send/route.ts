import { NextResponse } from 'next/server';
import { getAllNewsArticles, isPublishableArticle } from '@/lib/gnews';
import type { Article } from '@/lib/types';
import { categories } from '@/data/categories';
import {
  createAdminClient,
  isSupabaseAdminConfigured,
} from '@/utils/supabase/server';
import { maskEmail, sendEmail } from '@/lib/mailer';
import {
  createNewsletterToken,
  UNSUBSCRIBE_LINK_TTL_MS,
} from '@/lib/newsletter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const SITE_URL = 'https://kabarloka.vercel.app';
const DIGEST_SIZE = 8;
const MAX_PARAGRAPH_CHARS = 320;

type Edition = 'harian' | 'ekonomi' | 'mingguan';

const EDITION_ALIASES: Record<string, Edition> = {
  harian: 'harian',
  daily: 'harian',
  ekonomi: 'ekonomi',
  economy: 'ekonomi',
  mingguan: 'mingguan',
  weekly: 'mingguan',
};

const EDITION_META: Record<Edition, { subject: string; heading: string }> = {
  harian: {
    subject: 'Ringkasan Berita Hari Ini - KABARLOKA',
    heading: 'Ringkasan Berita Hari Ini',
  },
  ekonomi: {
    subject: 'Ekonomi & Pasar - KABARLOKA',
    heading: 'Ekonomi & Pasar',
  },
  mingguan: {
    subject: 'Analisis Mingguan - KABARLOKA',
    heading: 'Analisis Mingguan',
  },
};

const DATE_FORMAT = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
});

const TIME_FORMAT = new Intl.DateTimeFormat('id-ID', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Asia/Jakarta',
});

const ISSUE_DATE_FORMAT = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
});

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

/** Normalisasi daftar edisi (trim + lowercase) agar data lama tidak tergugurkan. */
function normalizeEditionList(editions: unknown): string[] {
  if (!Array.isArray(editions)) return [];
  const result: string[] = [];
  for (const item of editions) {
    if (typeof item !== 'string') continue;
    const normalized = item.trim().toLowerCase();
    if (normalized && !result.includes(normalized)) result.push(normalized);
  }
  return result;
}

/** Kategori yang relevan berdasarkan edisi yang dipilih pelanggan. */
function categoriesForEditions(editions: unknown): Set<string> | null {
  const list = normalizeEditionList(editions);
  if (list.some((e) => e === 'harian' || e === 'mingguan')) return null;
  const cats = new Set<string>();
  if (list.includes('ekonomi')) cats.add('ekonomi');
  return cats.size > 0 ? cats : null;
}

function metaForSubscriber(
  editions: unknown,
  targetEdition: Edition | null,
): { subject: string; heading: string } {
  if (targetEdition) return EDITION_META[targetEdition];
  const list = normalizeEditionList(editions);
  if (list.includes('harian')) return EDITION_META.harian;
  if (list.includes('ekonomi')) return EDITION_META.ekonomi;
  if (list.includes('mingguan')) return EDITION_META.mingguan;
  return EDITION_META.harian;
}

async function loadArticlePool(): Promise<{
  articles: Article[];
  rawCount: number;
}> {
  try {
    const all = await getAllNewsArticles('id');
    const articles = all.filter(isPublishableArticle);
    return { articles, rawCount: all.length };
  } catch (error) {
    console.warn(
      '[newsletter/send] gagal memuat artikel:',
      error instanceof Error ? error.message : 'unknown',
    );
    return { articles: [], rawCount: 0 };
  }
}

function publishedTime(article: Article): number {
  const time = new Date(article.publishedAt).getTime();
  return Number.isFinite(time) ? time : 0;
}

function pickArticles(pool: Article[], editions: unknown): Article[] {
  const cats = categoriesForEditions(editions);
  const filtered = cats === null ? pool : pool.filter((a) => cats.has(a.category));
  const sorted = [...filtered].sort(
    (a, b) => publishedTime(b) - publishedTime(a),
  );
  const seen = new Set<string>();
  const result: Article[] = [];
  for (const article of sorted) {
    if (seen.has(article.slug)) continue;
    seen.add(article.slug);
    result.push(article);
    if (result.length >= DIGEST_SIZE) break;
  }
  return result;
}

function articleUrl(article: Article): string {
  return `${SITE_URL}/artikel/${encodeURIComponent(article.slug)}`;
}

function formatArticleDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return `${DATE_FORMAT.format(date)}, ${TIME_FORMAT.format(date).replace('.', ':')} WIB`;
}

function articleMetaLine(article: Article): string {
  const parts: string[] = [];
  if (article.sourceName?.trim()) parts.push(article.sourceName.trim());
  const date = formatArticleDate(article.publishedAt);
  if (date) parts.push(date);
  return parts.length > 0 ? `Sumber: ${parts.join(' · ')}` : '';
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function cleanParagraph(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replace(/\s*\[\+\d+\s*chars?\]\s*$/i, '')
    .trim();
}

function trimParagraph(text: string, max: number): string {
  if (text.length <= max) return text;
  const slice = text.slice(0, max);
  const lastStop = Math.max(
    slice.lastIndexOf('. '),
    slice.lastIndexOf('! '),
    slice.lastIndexOf('? '),
  );
  if (lastStop >= Math.floor(max * 0.5)) {
    return slice.slice(0, lastStop + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > 0 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trim()}…`;
}

/**
 * Ambil 1–2 paragraf pembuka dari badan artikel. Excerpt hanya dipakai bila
 * artikel tidak punya paragraf isi yang layak.
 */
function getDigestParagraphs(article: Article): string[] {
  const excerptKey = normalizeText(article.excerpt ?? '');
  const blocks = article.content
    .filter((block) => block.type === 'paragraph' || block.type === 'quote')
    .map((block) => cleanParagraph(block.text ?? ''))
    .filter((text) => text.length >= 40);

  const unique: string[] = [];
  for (const block of blocks) {
    const key = normalizeText(block);
    if (!key) continue;
    if (excerptKey && key === excerptKey && blocks.length > 1) continue;
    if (unique.some((entry) => normalizeText(entry).startsWith(key.slice(0, 60)))) {
      continue;
    }
    unique.push(block);
  }

  const picked = unique
    .slice(0, 2)
    .map((paragraph) => trimParagraph(paragraph, MAX_PARAGRAPH_CHARS));
  if (picked.length > 0) return picked;

  const fallback = cleanParagraph(article.excerpt ?? '');
  return fallback ? [trimParagraph(fallback, MAX_PARAGRAPH_CHARS)] : [];
}

function safeImageUrl(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function buildArticleHtml(article: Article): string {
  const url = escapeHtml(articleUrl(article));
  const metaLine = articleMetaLine(article);
  const thumbnail = safeImageUrl(article.thumbnailUrl);
  const paragraphs = getDigestParagraphs(article);
  const paragraphHtml = paragraphs
    .map(
      (paragraph) =>
        '<p class="email-text" style="margin:0 0 10px;font-size:14px;line-height:1.65;color:#3a3a3a;">' +
        escapeHtml(paragraph) +
        '</p>',
    )
    .join('');

  const thumbHtml = thumbnail
    ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;">' +
      '<tr><td>' +
      '<a href="' +
      url +
      '" style="text-decoration:none;">' +
      '<img src="' +
      escapeHtml(thumbnail) +
      '" alt="' +
      escapeHtml(article.title) +
      '" width="548" style="display:block;width:100%;max-width:548px;height:auto;border:0;border-radius:6px;" />' +
      '</a>' +
      '</td></tr></table>'
    : '';

  return (
    '<tr><td class="email-pad" style="padding:0 26px;">' +
    '<div class="email-divider" style="border-bottom:1px solid #e5e7eb;padding:0 0 22px;margin:0 0 22px;">' +
    '<p class="email-category" style="margin:0 0 5px;font-size:11px;line-height:1.4;color:#c0392b;text-transform:uppercase;font-weight:700;letter-spacing:.06em;">' +
    escapeHtml(categoryName(article.category)) +
    '</p>' +
    '<h3 class="email-title" style="margin:0 0 8px;font-size:17px;line-height:1.4;font-weight:700;">' +
    '<a class="email-title" href="' +
    url +
    '" style="color:#1a1a1a;text-decoration:none;">' +
    escapeHtml(article.title) +
    '</a></h3>' +
    (metaLine
      ? '<p class="email-muted" style="margin:0 0 12px;font-size:12px;line-height:1.5;color:#6b7280;">' +
        escapeHtml(metaLine) +
        '</p>'
      : '') +
    thumbHtml +
    paragraphHtml +
    '<p style="margin:12px 0 0;font-size:13px;line-height:1.5;">' +
    '<a class="email-link" href="' +
    url +
    '" style="color:#c0392b;font-weight:600;text-decoration:none;">Baca selengkapnya di KABARLOKA &rarr;</a>' +
    '</p>' +
    '</div>' +
    '</td></tr>'
  );
}

function buildDigestHtml(
  articles: Article[],
  heading: string = 'Ringkasan Berita Hari Ini',
  unsubscribeUrl?: string,
): string {
  const issueDate = ISSUE_DATE_FORMAT.format(new Date());
  const list =
    articles.length > 0
      ? articles.map(buildArticleHtml).join('')
      : '<tr><td class="email-pad" style="padding:0 26px 22px;">' +
        '<p class="email-text" style="margin:0;font-size:14px;line-height:1.65;color:#3a3a3a;">Belum ada artikel yang layak ditampilkan saat ini.</p>' +
        '</td></tr>';

  return (
    '<!DOCTYPE html>' +
    '<html lang="id" xmlns="http://www.w3.org/1999/xhtml">' +
    '<head>' +
    '<meta charset="utf-8" />' +
    '<meta name="viewport" content="width=device-width,initial-scale=1" />' +
    '<meta name="x-apple-disable-message-reformatting" />' +
    '<meta name="color-scheme" content="light dark" />' +
    '<meta name="supported-color-schemes" content="light dark" />' +
    '<title>' +
    escapeHtml(heading) +
    '</title>' +
    '<style>' +
    'body{margin:0;padding:0;-webkit-text-size-adjust:100%;}' +
    'img{border:0;outline:none;text-decoration:none;}' +
    '@media (max-width:620px){' +
    '.email-container{width:100% !important;}' +
    '.email-pad{padding-left:18px !important;padding-right:18px !important;}' +
    '.email-header{padding:18px !important;}' +
    '.email-title{font-size:16px !important;line-height:1.35 !important;}' +
    '}' +
    '@media (prefers-color-scheme:dark){' +
    'body,.email-bg{background-color:#0f1115 !important;}' +
    '.email-card{background-color:#181b21 !important;}' +
    '.email-header{background-color:#8f2a1f !important;}' +
    '.email-footer{background-color:#12151a !important;}' +
    '.email-text{color:#e6e8ec !important;}' +
    '.email-muted{color:#a1a7b3 !important;}' +
    '.email-title,.email-title a{color:#f5f6f8 !important;}' +
    '.email-divider{border-color:#2a2f38 !important;}' +
    '.email-category{color:#f0857a !important;}' +
    '.email-link{color:#f0857a !important;}' +
    '.email-btn{background-color:#c0392b !important;color:#ffffff !important;}' +
    '.email-footer-text{color:#a1a7b3 !important;}' +
    '}' +
    '</style>' +
    '</head>' +
    '<body class="email-bg" style="margin:0;padding:0;background-color:#f4f4f5;font-family:Arial,Helvetica,sans-serif;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-bg" style="background-color:#f4f4f5;padding:24px 0;">' +
    '<tr><td align="center" style="padding:0 12px;">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="email-card email-container" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:10px;overflow:hidden;">' +
    '<tr><td class="email-header" style="background-color:#c0392b;padding:22px 26px;color:#ffffff;">' +
    '<h1 class="email-brand" style="margin:0;font-size:24px;line-height:1.2;font-weight:700;letter-spacing:.02em;color:#ffffff;">KABARLOKA</h1>' +
    '<p style="margin:4px 0 0;font-size:13px;line-height:1.4;color:#ffffff;opacity:.92;">' +
    escapeHtml(heading) +
    '</p>' +
    '</td></tr>' +
    '<tr><td class="email-pad" style="padding:26px 26px 18px;">' +
    '<p class="email-muted" style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#6b7280;">' +
    escapeHtml(issueDate) +
    '</p>' +
    '<p class="email-text" style="margin:0;font-size:15px;line-height:1.65;color:#333333;">' +
    'Berikut pilihan berita terbaru untuk Anda. Setiap ringkasan ditulis singkat agar bisa dibaca langsung dari email.' +
    '</p>' +
    '</td></tr>' +
    list +
    '<tr><td class="email-pad" style="padding:0 26px 26px;">' +
    '<p style="margin:0;">' +
    '<a class="email-btn" href="' +
    SITE_URL +
    '" style="display:inline-block;background-color:#c0392b;color:#ffffff;padding:11px 20px;border-radius:6px;text-decoration:none;font-size:14px;font-weight:600;">Buka KABARLOKA</a>' +
    '</p>' +
    '</td></tr>' +
    '<tr><td class="email-footer" style="padding:16px 26px;background-color:#f4f4f5;">' +
    '<p class="email-footer-text" style="margin:0;color:#6b7280;font-size:12px;line-height:1.5;">' +
    'Anda menerima email ini karena berlangganan newsletter KABARLOKA. ' +
    'Kami tidak membagikan alamat email Anda ke pihak ketiga.' +
    (unsubscribeUrl
      ? '<br /><a class="email-link" href="' +
        escapeHtml(unsubscribeUrl) +
        '" style="color:#c0392b;text-decoration:underline;">Batalkan langganan</a>'
      : '') +
    '</p>' +
    '</td></tr>' +
    '</table>' +
    '</td></tr></table>' +
    '</body></html>'
  );
}

function buildDigestText(
  articles: Article[],
  heading: string = 'Ringkasan Berita Hari Ini',
  unsubscribeUrl?: string,
): string {
  const lines: string[] = [
    'KABARLOKA',
    heading,
    ISSUE_DATE_FORMAT.format(new Date()),
    '',
    'Berikut pilihan berita terbaru untuk Anda.',
    '',
  ];

  if (articles.length === 0) {
    lines.push('Belum ada artikel yang layak ditampilkan saat ini.');
  }

  for (const article of articles) {
    lines.push(`[${categoryName(article.category).toUpperCase()}] ${article.title}`);
    const metaLine = articleMetaLine(article);
    if (metaLine) lines.push(metaLine);
    lines.push('');
    for (const paragraph of getDigestParagraphs(article)) {
      lines.push(paragraph, '');
    }
    lines.push(`Baca selengkapnya: ${articleUrl(article)}`, '', '---', '');
  }

  lines.push(`Buka KABARLOKA: ${SITE_URL}`);
  lines.push(
    'Anda menerima email ini karena berlangganan newsletter KABARLOKA. Kami tidak membagikan alamat email Anda ke pihak ketiga.',
  );
  if (unsubscribeUrl) {
    lines.push(`Batalkan langganan: ${unsubscribeUrl}`);
  }
  return lines.join('\n');
}

async function handle(request: Request) {
  const cronSecretSet = Boolean(process.env.CRON_SECRET?.trim());
  const authorized = isAuthorized(request);
  console.log(
    `[newsletter/send] auth: CRON_SECRET=${cronSecretSet ? 'set' : 'missing'} result=${authorized ? 'authorized' : 'unauthorized'}`,
  );
  if (!authorized) {
    return fail('unauthorized', 401);
  }

  const url = new URL(request.url);
  const rawEdition = url.searchParams.get('edition');
  const previewParam = url.searchParams.get('preview');
  const isPreview = previewParam === '1' || previewParam === 'true';

  let targetEdition: Edition | null = null;
  let isAll = true;
  if (rawEdition && rawEdition.trim() !== '') {
    const norm = rawEdition.trim().toLowerCase();
    if (norm !== 'all') {
      const mapped = EDITION_ALIASES[norm];
      if (!mapped) {
        console.warn(`[newsletter/send] edition tidak dikenal: "${norm}".`);
        return fail('invalid_edition', 400);
      }
      targetEdition = mapped;
      isAll = false;
    }
  }

  console.log(
    `[newsletter/send] mulai: edition=${targetEdition ?? 'all'}${isPreview ? ' mode=preview' : ''}`,
  );

  const poolResult = await loadArticlePool();
  const pool = poolResult.articles;
  console.log(
    `[newsletter/send] artikel kandidat: total=${poolResult.rawCount}, layak=${pool.length}, digugurkan=${Math.max(0, poolResult.rawCount - pool.length)}`,
  );

  const previewMeta = targetEdition ? EDITION_META[targetEdition] : EDITION_META.harian;

  if (isPreview) {
    const previewEditions = targetEdition ? [targetEdition] : null;
    const articles = pickArticles(pool, previewEditions);
    const html = buildDigestHtml(articles, previewMeta.heading);
    console.log(
      `[newsletter/send] preview: edition=${targetEdition ?? 'all'}, artikel=${articles.length}`,
    );
    return new NextResponse(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (!isSupabaseAdminConfigured()) {
    console.error(
      '[newsletter/send] Supabase admin client belum dikonfigurasi. ' +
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
        const list = normalizeEditionList(sub.editions);
        return targetEdition !== null && list.includes(targetEdition);
      });

  console.log(
    `[newsletter/send] pelanggan: total=${allSubscribers.length}, target=${targetEdition ?? 'all'}, dipilih=${subscribers.length}`,
  );

  if (subscribers.length === 0) {
    console.log('[newsletter/send] tidak ada pelanggan untuk edisi ini.');
    return NextResponse.json(
      {
        success: true,
        edition: targetEdition ?? 'all',
        total: 0,
        sent: 0,
        failed: 0,
        skipped: 0,
        pool: pool.length,
        message: 'Tidak ada pelanggan.',
      },
      { status: 200 },
    );
  }

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const sub of subscribers) {
    const email = String(sub.email ?? '').trim().toLowerCase();
    if (!email) {
      skipped += 1;
      console.warn('[newsletter/send] baris pelanggan tanpa email; dilewati.');
      continue;
    }

    const editionsForPick = isAll ? sub.editions : [targetEdition as string];
    const meta = metaForSubscriber(sub.editions, targetEdition);

    try {
      const articles = pickArticles(pool, editionsForPick);
      if (articles.length === 0) {
        skipped += 1;
        console.warn(
          `[newsletter/send] tidak ada artikel untuk ${maskEmail(email)} (editions=${
            normalizeEditionList(editionsForPick).join(',') || 'kosong'
          }); dilewati.`,
        );
        continue;
      }

      const unsubscribeToken = createNewsletterToken({
        purpose: 'unsubscribe',
        email,
        ttlMs: UNSUBSCRIBE_LINK_TTL_MS,
      });
      const unsubscribeUrl = unsubscribeToken
        ? `${SITE_URL}/api/newsletter/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`
        : undefined;
      const html = buildDigestHtml(articles, meta.heading, unsubscribeUrl);
      const text = buildDigestText(articles, meta.heading, unsubscribeUrl);
      const result = await sendEmail({
        to: email,
        subject: meta.subject,
        html,
        text,
      });

      if (result.ok) {
        sent += 1;
      } else {
        failed += 1;
        errors.push(
          `${email}: ${result.error ?? 'unknown'}${result.code ? ` [${result.code}]` : ''}`,
        );
      }
    } catch (error) {
      failed += 1;
      const message = error instanceof Error ? error.message : 'unknown error';
      errors.push(`${email}: ${message}`);
      console.error(
        '[newsletter/send] error tak terduga untuk',
        maskEmail(email),
        message,
      );
    }
  }

  console.log(
    `[newsletter/send] selesai: edition=${targetEdition ?? 'all'} pelanggan=${subscribers.length} kandidatArtikel=${pool.length} sent=${sent} failed=${failed} skipped=${skipped}`,
  );

  return NextResponse.json(
    {
      success: true,
      edition: targetEdition ?? 'all',
      total: subscribers.length,
      sent,
      failed,
      skipped,
      pool: pool.length,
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
