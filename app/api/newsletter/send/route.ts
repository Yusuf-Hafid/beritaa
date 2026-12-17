import { timingSafeEqual } from 'node:crypto';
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
  checkEditionSchedule,
  createNewsletterToken,
  editionFromCronSchedule,
  isNewsletterTokenConfigured,
  getWibDateKey,
  getWibParts,
  NEWSLETTER_SCHEDULES,
  SCHEDULE_GRACE_MINUTES,
  UNSUBSCRIBE_LINK_TTL_MS,
} from '@/lib/newsletter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const SITE_URL = 'https://kabarloka.vercel.app';
const WEEKLY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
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

const EDITION_ARTICLE_LIMIT: Record<Edition, number> = {
  harian: 10,
  ekonomi: 8,
  mingguan: 1,
};

const EDITION_INTRO: Record<Edition, string> = {
  harian:
    'Berikut berita paling penting hari ini. Setiap ringkasan disajikan singkat dan utuh di dalam email ini.',
  ekonomi:
    'Berikut berita ekonomi dan pasar pilihan untuk Anda, disajikan lengkap di dalam email ini.',
  mingguan:
    'Satu tulisan panjang dari meja redaksi untuk Anda, disajikan utuh di dalam email ini.',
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

function isAuthorized(request: Request, secret: string): boolean {
  const auth = request.headers.get('authorization') ?? '';
  const a = Buffer.from(auth, 'utf8');
  const b = Buffer.from(`Bearer ${secret}`, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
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

function resolveEditionForSubscriber(
  editions: unknown,
  targetEdition: Edition | null,
): Edition {
  if (targetEdition) return targetEdition;
  const list = normalizeEditionList(editions);
  if (list.includes('harian')) return 'harian';
  if (list.includes('ekonomi')) return 'ekonomi';
  if (list.includes('mingguan')) return 'mingguan';
  return 'harian';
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

function pickArticles(pool: Article[], edition: Edition): Article[] {
  const filtered =
    edition === 'ekonomi'
      ? pool.filter((a) => a.category === 'ekonomi')
      : pool;
  const sorted = [...filtered].sort(
    (a, b) => publishedTime(b) - publishedTime(a),
  );
  const seen = new Set<string>();
  const unique: Article[] = [];
  for (const article of sorted) {
    if (seen.has(article.slug)) continue;
    seen.add(article.slug);
    unique.push(article);
  }

  if (edition === 'mingguan') {
    // Analisis Mingguan: satu tulisan panjang dari meja redaksi. Utamakan
    // artikel mendalam (isi utuh terpanjang) dalam sepekan terakhir.
    const weekAgo = Date.now() - WEEKLY_WINDOW_MS;
    const recent = unique.filter((a) => publishedTime(a) >= weekAgo);
    const pool7 = recent.length > 0 ? recent : unique;
    const depthPattern =
      /(analisis|mendalam|wawancara|riset|laporan|investigasi|tinjauan|kajian|prospek|data)/i;
    const inDepth = pool7.filter((a) => depthPattern.test(a.title + ' ' + a.excerpt));
    const candidates = inDepth.length > 0 ? inDepth : pool7;
    let best: Article | null = null;
    let bestScore = -1;
    for (const article of candidates) {
      let score = 0;
      for (const block of getFullArticleBlocks(article)) {
        score += block.text.length;
      }
      if (score > bestScore) {
        best = article;
        bestScore = score;
      }
    }
    return best ? [best] : [];
  }

  if (edition === 'harian') {
    // Ringkasan Harian: sepuluh berita paling penting (breaking, unggulan, terbaru).
    unique.sort((a, b) => {
      if (a.isBreaking !== b.isBreaking) return a.isBreaking ? -1 : 1;
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      return publishedTime(b) - publishedTime(a);
    });
  }

  return unique.slice(0, EDITION_ARTICLE_LIMIT[edition]);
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

interface FullArticleBlock {
  type: 'paragraph' | 'heading' | 'quote';
  text: string;
}

/** Semua blok teks artikel tanpa dipotong, untuk edisi yang dikirim utuh. */
function getFullArticleBlocks(article: Article): FullArticleBlock[] {
  const seen = new Set<string>();
  const blocks: FullArticleBlock[] = [];
  for (const block of article.content) {
    if (
      block.type !== 'paragraph' &&
      block.type !== 'heading' &&
      block.type !== 'quote'
    ) {
      continue;
    }
    const text = cleanParagraph(block.text ?? '');
    if (!text) continue;
    const key = normalizeText(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    blocks.push({ type: block.type, text });
  }
  if (blocks.length > 0) return blocks;
  const fallback = cleanParagraph(article.excerpt ?? '');
  return fallback ? [{ type: 'paragraph', text: fallback }] : [];
}

function renderFullBlock(block: FullArticleBlock): string {
  const text = escapeHtml(block.text);
  if (block.type === 'heading') {
    return (
      '<h4 class="email-heading" style="margin:18px 0 8px;font-size:15px;line-height:1.45;font-weight:700;color:#1a1a1a;">' +
      text +
      '</h4>'
    );
  }
  if (block.type === 'quote') {
    return (
      '<blockquote style="margin:12px 0;padding:8px 14px;border-left:3px solid #1046A8;color:#374151;font-size:14px;line-height:1.65;font-style:italic;">' +
      text +
      '</blockquote>'
    );
  }
  return (
    '<p class="email-text" style="margin:0 0 10px;font-size:14px;line-height:1.65;color:#3a3a3a;">' +
    text +
    '</p>'
  );
}

function safeImageUrl(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function buildArticleHtml(article: Article, edition: Edition): string {
  const metaLine = articleMetaLine(article);
  const thumbnail = safeImageUrl(article.thumbnailUrl);
  const fullContent = edition !== 'harian';

  const bodyHtml = fullContent
    ? getFullArticleBlocks(article).map(renderFullBlock).join('')
    : getDigestParagraphs(article)
        .map(
          (paragraph) =>
            '<p class="email-text" style="margin:0 0 10px;font-size:14px;line-height:1.65;color:#3a3a3a;">' +
            escapeHtml(paragraph) +
            '</p>',
        )
        .join('');

  let thumbHtml = '';
  if (thumbnail) {
    const img =
      '<img src="' +
      escapeHtml(thumbnail) +
      '" alt="' +
      escapeHtml(article.title) +
      '" width="548" style="display:block;width:100%;max-width:548px;height:auto;border:0;border-radius:6px;" />';
    thumbHtml =
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 12px;">' +
      '<tr><td>' +
      img +
      '</td></tr></table>';
  }

  const titleHtml =
    '<h3 class="email-title" style="margin:0 0 8px;font-size:17px;line-height:1.4;font-weight:700;color:#1a1a1a;">' +
    escapeHtml(article.title) +
    '</h3>';

  return (
    '<tr><td class="email-pad" style="padding:0 26px;">' +
    '<div class="email-divider" style="border-bottom:1px solid #e5e7eb;padding:0 0 22px;margin:0 0 22px;">' +
    '<p class="email-category" style="margin:0 0 5px;font-size:11px;line-height:1.4;color:#1046A8;text-transform:uppercase;font-weight:700;letter-spacing:.06em;">' +
    escapeHtml(categoryName(article.category)) +
    '</p>' +
    titleHtml +
    (metaLine
      ? '<p class="email-muted" style="margin:0 0 12px;font-size:12px;line-height:1.5;color:#6b7280;">' +
        escapeHtml(metaLine) +
        '</p>'
      : '') +
    thumbHtml +
    bodyHtml +
    '</div>' +
    '</td></tr>'
  );
}

function buildDigestHtml(
  articles: Article[],
  edition: Edition,
  heading: string,
  unsubscribeUrl?: string,
): string {
  const issueDate = ISSUE_DATE_FORMAT.format(new Date());
  const list =
    articles.length > 0
      ? articles
          .map((article) => buildArticleHtml(article, edition))
          .join('')
      : '<tr><td class="email-pad" style="padding:0 26px 22px;">' +
        '<p class="email-text" style="margin:0;font-size:14px;line-height:1.65;color:#3a3a3a;">Belum ada artikel yang layak ditampilkan saat ini.</p>' +
        '</td></tr>';
  const intro = EDITION_INTRO[edition];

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
    '.email-header{background-color:#0b2f6b !important;}' +
    '.email-footer{background-color:#12151a !important;}' +
    '.email-text{color:#e6e8ec !important;}' +
    '.email-muted{color:#a1a7b3 !important;}' +
    '.email-title,.email-title a{color:#f5f6f8 !important;}' +
    '.email-heading{color:#f5f6f8 !important;}' +
    '.email-divider{border-color:#2a2f38 !important;}' +
    '.email-category{color:#8ab4ff !important;}' +
    '.email-link{color:#8ab4ff !important;}' +
    '.email-btn{background-color:#1046A8 !important;color:#ffffff !important;}' +
    '.email-footer-text{color:#a1a7b3 !important;}' +
    '}' +
    '</style>' +
    '</head>' +
    '<body class="email-bg" style="margin:0;padding:0;background-color:#f4f4f5;font-family:Arial,Helvetica,sans-serif;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-bg" style="background-color:#f4f4f5;padding:24px 0;">' +
    '<tr><td align="center" style="padding:0 12px;">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="email-card email-container" style="width:600px;max-width:600px;background-color:#ffffff;border-radius:10px;overflow:hidden;">' +
    '<tr><td class="email-header" style="background-color:#1046A8;padding:22px 26px;color:#ffffff;">' +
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
    intro +
    '</p>' +
    '</td></tr>' +
    list +
    '<tr><td class="email-footer" style="padding:16px 26px;background-color:#f4f4f5;">' +
    '<p class="email-footer-text" style="margin:0;color:#6b7280;font-size:12px;line-height:1.5;">' +
    'Anda menerima email ini karena berlangganan newsletter KABARLOKA. ' +
    'Kami tidak membagikan alamat email Anda ke pihak ketiga.' +
    (unsubscribeUrl
      ? '<br /><a class="email-link" href="' +
        escapeHtml(unsubscribeUrl) +
        '" style="color:#1046A8;text-decoration:underline;">Batalkan newsletter</a>'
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
  edition: Edition,
  heading: string,
  unsubscribeUrl?: string,
): string {
  const lines: string[] = [
    'KABARLOKA',
    heading,
    ISSUE_DATE_FORMAT.format(new Date()),
    '',
    EDITION_INTRO[edition],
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
    if (edition !== 'harian') {
      for (const block of getFullArticleBlocks(article)) {
        lines.push(block.text, '');
      }
    } else {
      for (const paragraph of getDigestParagraphs(article)) {
        lines.push(paragraph, '');
      }
    }
    lines.push('---', '');
  }

  lines.push(
    'Anda menerima email ini karena berlangganan newsletter KABARLOKA. Kami tidak membagikan alamat email Anda ke pihak ketiga.',
  );
  if (unsubscribeUrl) {
    lines.push(`Batalkan newsletter: ${unsubscribeUrl}`);
  }
  return lines.join('\n');
}

async function handle(request: Request) {
  const url = new URL(request.url);
  const rawEdition = url.searchParams.get('edition');
  const previewParam = url.searchParams.get('preview');
  const isPreview = previewParam === '1' || previewParam === 'true';

  const cronSecret = process.env.CRON_SECRET?.trim() || '';
  const authorized = cronSecret ? isAuthorized(request, cronSecret) : false;
  console.log(
    `[newsletter/send] auth: CRON_SECRET=${cronSecret ? 'set' : 'missing'} result=${authorized ? 'authorized' : 'unauthorized'}`,
  );
  if (!authorized && !(isPreview && !cronSecret)) {
    return cronSecret
      ? fail('unauthorized', 401)
      : fail('cron_secret_missing', 503);
  }

  const cronSchedule =
    request.headers.get('x-vercel-cron-schedule')?.trim() || '';
  const isCronRequest =
    Boolean(cronSchedule) ||
    /vercel-cron/i.test(request.headers.get('user-agent') ?? '');
  const scheduledParam = url.searchParams.get('scheduled');
  const isExternalScheduled =
    scheduledParam === '1' || scheduledParam === 'true';
  const isScheduledRequest = isCronRequest || isExternalScheduled;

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
  } else if (cronSchedule) {
    // Bila scheduler tidak meneruskan query string, kenali edisi dari header
    // jadwal Vercel agar edisi tetap tepat sasaran.
    const mapped = editionFromCronSchedule(cronSchedule);
    if (mapped) {
      targetEdition = mapped;
      isAll = false;
      console.log(
        `[newsletter/send] edition dari x-vercel-cron-schedule="${cronSchedule}" -> ${mapped}`,
      );
    }
  }

  const wibNow = getWibParts();
  console.log(
    `[newsletter/send] jadwal: edition=${targetEdition ?? 'all'}, sekarang=${wibNow.hour
      .toString()
      .padStart(2, '0')}:${wibNow.minute.toString().padStart(2, '0')} WIB (hari ${wibNow.weekday})${
      isCronRequest ? ', sumber=cron' : ''
    }`,
  );

  if (!isPreview && isScheduledRequest && targetEdition) {
    const schedule = NEWSLETTER_SCHEDULES[targetEdition];
    const status = checkEditionSchedule(targetEdition, new Date());
    if (!status.onSchedule) {
      const detail =
        status.reason === 'wrong_day'
          ? `hari ini bukan ${schedule.wibDays}`
          : status.reason === 'too_early'
            ? `belum masuk jam ${schedule.wibTime} WIB`
            : `lewat ${SCHEDULE_GRACE_MINUTES} menit dari jam ${schedule.wibTime} WIB`;
      console.log(`[newsletter/send] ${targetEdition} dilewati: ${detail}.`);
      return NextResponse.json(
        {
          success: true,
          edition: targetEdition,
          total: 0,
          sent: 0,
          failed: 0,
          skipped: 0,
          message: `Di luar jadwal edisi ${schedule.label} (${schedule.wibDays}, ${schedule.wibTime} WIB): ${detail}.`,
        },
        { status: 200 },
      );
    }
  }

  console.log(
    `[newsletter/send] mulai: edition=${targetEdition ?? 'all'}${isPreview ? ' mode=preview' : ''}`,
  );

  if (!isPreview && !isNewsletterTokenConfigured()) {
    console.error(
      '[newsletter/send] NEWSLETTER_TOKEN_SECRET belum dikonfigurasi; pengiriman dibatalkan.',
    );
    return fail('unavailable', 503);
  }

  const poolResult = await loadArticlePool();
  const pool = poolResult.articles;
  console.log(
    `[newsletter/send] artikel kandidat: total=${poolResult.rawCount}, layak=${pool.length}, digugurkan=${Math.max(0, poolResult.rawCount - pool.length)}`,
  );

  if (isPreview) {
    const previewEdition: Edition = targetEdition ?? 'harian';
    const articles = pickArticles(pool, previewEdition);
    const html = buildDigestHtml(
      articles,
      previewEdition,
      EDITION_META[previewEdition].heading,
    );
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

  // Deduplikasi kirim otomatis: satu edisi hanya sekali per tanggal WIB.
  const sendDate = getWibDateKey();
  let dedupeClaimed = false;
  if (isScheduledRequest && targetEdition) {
    const { error: claimError } = await supabase
      .from('newsletter_send_log')
      .insert({ edition: targetEdition, send_date: sendDate });
    if (claimError) {
      if (claimError.code === '23505') {
        console.log(
          `[newsletter/send] ${targetEdition} ${sendDate} sudah dikirim; duplikat dilewati.`,
        );
        return NextResponse.json(
          {
            success: true,
            edition: targetEdition,
            total: subscribers.length,
            sent: 0,
            failed: 0,
            skipped: subscribers.length,
            duplicate: true,
            message: `Edisi ${targetEdition} tanggal ${sendDate} (WIB) sudah dikirim.`,
          },
          { status: 200 },
        );
      }
      console.warn(
        '[newsletter/send] deduplikasi dilewati (tabel newsletter_send_log belum siap):',
        claimError.message,
      );
    } else {
      dedupeClaimed = true;
    }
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

    const subscriberEdition = resolveEditionForSubscriber(
      sub.editions,
      targetEdition,
    );
    const meta = EDITION_META[subscriberEdition];

    try {
      const articles = pickArticles(pool, subscriberEdition);
      if (articles.length === 0) {
        skipped += 1;
        console.warn(
          `[newsletter/send] tidak ada artikel untuk ${maskEmail(email)} (edition=${subscriberEdition}); dilewati.`,
        );
        continue;
      }

      const unsubscribeToken = createNewsletterToken({
        purpose: 'unsubscribe',
        email,
        ttlMs: UNSUBSCRIBE_LINK_TTL_MS,
      });
      if (!unsubscribeToken) {
        skipped += 1;
        console.warn(
          `[newsletter/send] token unsubscribe gagal dibuat untuk ${maskEmail(email)}; dilewati.`,
        );
        continue;
      }
      const unsubscribeUrl = `${SITE_URL}/api/newsletter/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
      const html = buildDigestHtml(
        articles,
        subscriberEdition,
        meta.heading,
        unsubscribeUrl,
      );
      const text = buildDigestText(
        articles,
        subscriberEdition,
        meta.heading,
        unsubscribeUrl,
      );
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

  if (dedupeClaimed && targetEdition) {
    if (sent === 0 && failed > 0) {
      // Semua gagal: lepas klaim agar bisa dicoba ulang.
      await supabase
        .from('newsletter_send_log')
        .delete()
        .eq('edition', targetEdition)
        .eq('send_date', sendDate);
    } else {
      const { error: updateError } = await supabase
        .from('newsletter_send_log')
        .update({ sent, failed, finished_at: new Date().toISOString() })
        .eq('edition', targetEdition)
        .eq('send_date', sendDate);
      if (updateError) {
        console.warn(
          '[newsletter/send] gagal memperbarui log kirim:',
          updateError.message,
        );
      }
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
