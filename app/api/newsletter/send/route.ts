import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getAllNewsArticles, isPublishableArticle } from '@/lib/gnews';
import type { Article } from '@/lib/types';
import { getEditorialArticles } from '@/lib/get-articles';
import { categories } from '@/data/categories';
import {
  createAdminClient,
  isSupabaseAdminConfigured,
} from '@/utils/supabase/server';
import { maskEmail, redactEmails, sendEmail } from '@/lib/mailer';
import {
  buildListUnsubscribeHeaders,
  checkEditionSchedule,
  createNewsletterToken,
  decideExistingSendClaim,
  editionFromCronSchedule,
  getNewsletterSiteUrl,
  getWibDateKey,
  getWibParts,
  hashNewsletterEmail,
  isNewsletterTokenConfigured,
  NEWSLETTER_SCHEDULES,
  normalizeEditionList,
  resolveEditionForSubscriber,
  SCHEDULE_GRACE_MINUTES,
  UNSUBSCRIBE_LINK_TTL_MS,
} from '@/lib/newsletter';
import {
  getEditionDeliveryWindow,
  type NewsletterEdition,
} from '@/lib/newsletter-editions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const WEEKLY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PARAGRAPH_CHARS = 320;
const DELIVERY_LOG_MIGRATION =
  'supabase/migrations/20261219_create_newsletter_delivery_log.sql';

type Edition = NewsletterEdition;

const EDITION_ALIASES: Record<string, Edition> = {
  harian: 'harian',
  daily: 'harian',
  ekonomi: 'ekonomi',
  economy: 'ekonomi',
  mingguan: 'mingguan',
  weekly: 'mingguan',
};

const WEEKLY_DEPTH_PATTERN =
  /\b(analisis|mendalam|wawancara|riset|investigasi|tinjauan|kajian|prospek|strategi|tantangan|peluang|dampak|kebijakan|krisis|mengapa|kenapa|bagaimana|menakar|menimbang|akar|peta|potret)\b/i;
const WEEKLY_SERVICE_PATTERN =
  /\b(?:cara|daftar\w*|syarat|formasi|lowongan|pendaftar\w*|pendaftaran|resep|ucapan|link|download|kode|promo|harga|diskon|jadwal)\b/i;
const ECONOMY_KEYWORD_PATTERN =
  /\b(ekonomi|pasar|saham|ihsg|inflasi|suku bunga|bank|rupiah|investasi|bisnis|keuangan|fiskal|moneter|anggaran|ekspor|impor|umk|ump|pdb|apbn|pajak|komoditas)\b/i;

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
  return NextResponse.json({ success: false, error: code }, { status });
}

function isMissingTable(error: {
  code?: string;
  message?: string;
} | null): boolean {
  return Boolean(
    error &&
      (error.code === '42P01' ||
        error.code === 'PGRST205' ||
        /schema cache/i.test(error.message ?? '')),
  );
}

function scheduleWindowLabel(edition: Edition): string {
  return getEditionDeliveryWindow(edition, SCHEDULE_GRACE_MINUTES).windowLabel;
}

async function loadArticlePool(): Promise<{
  articles: Article[];
  rawCount: number;
}> {
  const [all, editorial] = await Promise.all([
    getAllNewsArticles('id'),
    getEditorialArticles(),
  ]);
  const editorialSlugs = new Set(editorial.map((article) => article.slug));
  const merged = [
    ...editorial,
    ...all.filter((article) => !editorialSlugs.has(article.slug)),
  ];
  const articles = merged.filter(isPublishableArticle);
  return { articles, rawCount: merged.length };
}

function publishedTime(article: Article): number {
  const time = new Date(article.publishedAt).getTime();
  return Number.isFinite(time) ? time : 0;
}

function isEditorialArticle(article: Article): boolean {
  return Boolean(article.author && !article.author.id.startsWith('source-'));
}

function pickArticles(pool: Article[], edition: Edition): Article[] {
  let filtered = pool;
  if (edition === 'ekonomi') {
    filtered = pool.filter((a) => a.category === 'ekonomi');
    if (filtered.length === 0) {
      // Jaring pengaman bila feed ekonomi kosong: pakai berita yang jelas
      // membahas ekonomi/pasar dari kategori lain.
      filtered = pool.filter((a) =>
        ECONOMY_KEYWORD_PATTERN.test(`${a.title} ${a.excerpt}`),
      );
    }
  }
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
    // artikel redaksi, lalu artikel mendalam yang bukan panduan layanan,
    // dalam sepekan terakhir.
    const weekAgo = Date.now() - WEEKLY_WINDOW_MS;
    const recent = unique.filter((a) => publishedTime(a) >= weekAgo);
    const pool7 = recent.length > 0 ? recent : unique;
    const editorial = pool7.filter(isEditorialArticle);
    const nonService = pool7.filter(
      (a) => !WEEKLY_SERVICE_PATTERN.test(a.title),
    );
    const inDepth = nonService.filter((a) =>
      WEEKLY_DEPTH_PATTERN.test(`${a.title} ${a.excerpt}`),
    );
    const candidates =
      editorial.length > 0
        ? editorial
        : inDepth.length > 0
          ? inDepth
          : nonService.length > 0
            ? nonService
            : pool7;
    let best: Article | null = null;
    let bestScore = -1;
    for (const article of candidates) {
      let score = 0;
      for (const block of getFullArticleBlocks(article)) {
        score += block.text.length;
      }
      if (WEEKLY_DEPTH_PATTERN.test(article.title)) score += 1500;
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
  return formatArticleDate(article.publishedAt);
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
  const scheduleInfo = NEWSLETTER_SCHEDULES[edition];
  const deliveryWindow = getEditionDeliveryWindow(
    edition,
    SCHEDULE_GRACE_MINUTES,
  );
  const scheduleLine =
    `Jadwal ${scheduleInfo.label}: ${scheduleInfo.wibDays}, ${scheduleInfo.wibTime} WIB. ` +
    `Pengiriman otomatis dapat berlangsung pukul ${deliveryWindow.startLabel}–${deliveryWindow.endLabel} WIB; ` +
    'di luar WIB menyesuaikan zona waktu setempat.';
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
    ' · WIB' +
    '</p>' +
    '<p class="email-text" style="margin:0;font-size:15px;line-height:1.65;color:#333333;">' +
    intro +
    '</p>' +
    '</td></tr>' +
    list +
    '<tr><td class="email-footer" style="padding:16px 26px;background-color:#f4f4f5;">' +
    '<p class="email-footer-text" style="margin:0;color:#6b7280;font-size:12px;line-height:1.5;">' +
    'Anda menerima email ini karena berlangganan newsletter KABARLOKA. ' +
    'Kami tidak membagikan alamat email Anda ke pihak ketiga.<br />' +
    escapeHtml(scheduleLine) +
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
  const scheduleInfo = NEWSLETTER_SCHEDULES[edition];
  const deliveryWindow = getEditionDeliveryWindow(
    edition,
    SCHEDULE_GRACE_MINUTES,
  );
  const scheduleLine =
    `Jadwal ${scheduleInfo.label}: ${scheduleInfo.wibDays}, ${scheduleInfo.wibTime} WIB. ` +
    `Pengiriman otomatis dapat berlangsung pukul ${deliveryWindow.startLabel}–${deliveryWindow.endLabel} WIB; ` +
    'di luar WIB menyesuaikan zona waktu setempat.';
  const lines: string[] = [
    'KABARLOKA',
    heading,
    `${ISSUE_DATE_FORMAT.format(new Date())} · WIB`,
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
    scheduleLine,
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
  const retryParam = url.searchParams.get('retry');
  const isRetry =
    !isPreview && (retryParam === '1' || retryParam?.trim().toLowerCase() === 'true');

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

  if (isRetry && isAll) {
    return fail('edition_required', 400);
  }

  const wibNow = getWibParts();
  console.log(
    `[newsletter/send] jadwal: edition=${targetEdition ?? 'all'}, sekarang=${wibNow.hour
      .toString()
      .padStart(2, '0')}:${wibNow.minute.toString().padStart(2, '0')} WIB (hari ${wibNow.weekday})${
      isCronRequest ? ', sumber=cron' : ''
    }${isRetry ? ', mode=retry' : ''}`,
  );

  if (!isPreview && !isRetry && targetEdition) {
    const schedule = NEWSLETTER_SCHEDULES[targetEdition];
    const windowLabel = scheduleWindowLabel(targetEdition);
    const status = checkEditionSchedule(targetEdition, new Date());
    if (!status.onSchedule) {
      const detail =
        status.reason === 'wrong_day'
          ? `hari ini bukan ${schedule.wibDays}`
          : status.reason === 'too_early'
            ? `belum masuk jendela ${windowLabel}`
            : `lewat jendela ${windowLabel}`;
      console.log(`[newsletter/send] ${targetEdition} dilewati: ${detail}.`);
      return NextResponse.json(
        {
          success: false,
          error: 'outside_schedule',
          edition: targetEdition,
          reason: status.reason,
          scheduleWindow: windowLabel,
          total: 0,
          sent: 0,
          failed: 0,
          skipped: 0,
          message: `Di luar jadwal edisi ${schedule.label} (${schedule.wibDays}, ${schedule.wibTime} WIB; jendela kirim ${windowLabel}): ${detail}. Gunakan ?retry=1 dengan otorisasi untuk kirim ulang manual.`,
        },
        { status: 409 },
      );
    }
  }

  console.log(
    `[newsletter/send] mulai: edition=${targetEdition ?? 'all'}${isPreview ? ' mode=preview' : ''}${isRetry ? ' mode=retry' : ''}`,
  );

  if (!isPreview && !isNewsletterTokenConfigured()) {
    console.error(
      '[newsletter/send] NEWSLETTER_TOKEN_SECRET belum dikonfigurasi; pengiriman dibatalkan.',
    );
    return fail('unavailable', 503);
  }

  let poolResult: { articles: Article[]; rawCount: number };
  try {
    poolResult = await loadArticlePool();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown';
    console.error(
      '[newsletter/send] gagal memuat artikel:',
      redactEmails(message),
    );
    return NextResponse.json(
      {
        success: false,
        error: 'article_pool_failed',
        message:
          'Gagal memuat artikel. Pengiriman dibatalkan dan tidak ada email yang dikirim.',
      },
      { status: 502 },
    );
  }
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
    console.warn(
      `[newsletter/send] tidak ada pelanggan untuk edisi ${targetEdition ?? 'all'} (total pelanggan=${allSubscribers.length}); email tidak dikirim.`,
    );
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

  // Cache artikel per edisi agar pemilihan artikel konsisten untuk semua penerima.
  const editionArticles = new Map<Edition, Article[]>();
  const getArticlesForEdition = (edition: Edition): Article[] => {
    const cached = editionArticles.get(edition);
    if (cached) return cached;
    const picked = pickArticles(pool, edition);
    editionArticles.set(edition, picked);
    return picked;
  };

  if (targetEdition && getArticlesForEdition(targetEdition).length === 0) {
    console.warn(
      `[newsletter/send] tidak ada artikel layak untuk edisi ${targetEdition}; pengiriman dibatalkan.`,
    );
    return NextResponse.json(
      {
        success: false,
        error: 'no_articles',
        edition: targetEdition,
        total: subscribers.length,
        sent: 0,
        failed: 0,
        skipped: subscribers.length,
        pool: pool.length,
        message:
          'Tidak ada artikel yang layak untuk edisi ini; tidak ada email yang dikirim.',
      },
      { status: 503 },
    );
  }

  const sendDate = getWibDateKey();
  const siteUrl = getNewsletterSiteUrl();

  // Log per penerima: hanya hash email yang disimpan, dipakai untuk melewati
  // penerima yang sudah sukses saat retry/pemulihan klaim.
  let deliveryLogReady = true;
  const sentHashes = new Set<string>();
  {
    const deliveryBase = supabase
      .from('newsletter_delivery_log')
      .select('edition, email_hash, status')
      .eq('send_date', sendDate);
    const { data: deliveryRows, error: deliveryReadError } = targetEdition
      ? await deliveryBase.eq('edition', targetEdition)
      : await deliveryBase;
    if (deliveryReadError) {
      if (isMissingTable(deliveryReadError)) {
        deliveryLogReady = false;
        console.warn(
          `[newsletter/send] tabel newsletter_delivery_log belum tersedia; pelacakan per penerima nonaktif. Jalankan ${DELIVERY_LOG_MIGRATION}.`,
        );
      } else {
        console.error(
          '[newsletter/send] gagal membaca newsletter_delivery_log:',
          deliveryReadError.message,
        );
        return fail('server_error', 500);
      }
    } else {
      const rows = (deliveryRows ?? []) as {
        edition?: unknown;
        email_hash?: unknown;
        status?: unknown;
      }[];
      for (const row of rows) {
        if (
          row?.status !== 'sent' ||
          typeof row.edition !== 'string' ||
          typeof row.email_hash !== 'string'
        ) {
          continue;
        }
        sentHashes.add(`${row.edition}:${row.email_hash}`);
      }
    }
  }

  // Klaim dedupe edisi+tanggal WIB dengan penanganan klaim basi dan retry manual.
  let claimId: string | null = null;
  let claimClaimedAt: string | null = null;
  let takeover: 'stale_claim_taken_over' | 'manual_retry' | null = null;

  if (targetEdition) {
    const { data: rawClaim, error: readClaimError } = await supabase
      .from('newsletter_send_log')
      .select('id, claimed_at, finished_at, sent, failed')
      .eq('edition', targetEdition)
      .eq('send_date', sendDate)
      .maybeSingle();

    if (readClaimError) {
      if (isMissingTable(readClaimError)) {
        console.warn(
          '[newsletter/send] tabel newsletter_send_log belum tersedia; dedupe edisi dilewati.',
        );
      } else {
        console.error(
          '[newsletter/send] gagal membaca newsletter_send_log:',
          readClaimError.message,
        );
        return fail('server_error', 500);
      }
    } else if (!rawClaim) {
      const { data: inserted, error: insertError } = await supabase
        .from('newsletter_send_log')
        .insert({
          edition: targetEdition,
          send_date: sendDate,
          claimed_at: new Date().toISOString(),
        })
        .select('id, claimed_at')
        .single();
      if (insertError) {
        if (insertError.code === '23505') {
          console.warn(
            `[newsletter/send] klaim ${targetEdition} ${sendDate} dibuat proses lain; dilewati.`,
          );
          return NextResponse.json(
            {
              success: false,
              skippedByDedupe: true,
              duplicate: true,
              error: 'send_in_progress',
              edition: targetEdition,
              total: subscribers.length,
              sent: 0,
              failed: 0,
              skipped: subscribers.length,
              message: `Klaim pengiriman ${targetEdition} tanggal ${sendDate} (WIB) baru saja dibuat proses lain.`,
            },
            { status: 409 },
          );
        }
        if (isMissingTable(insertError)) {
          console.warn(
            '[newsletter/send] tabel newsletter_send_log belum tersedia; dedupe edisi dilewati.',
          );
        } else {
          console.error(
            '[newsletter/send] gagal membuat klaim newsletter_send_log:',
            insertError.message,
          );
          return fail('server_error', 500);
        }
      } else if (inserted) {
        const insertedRow = inserted as { id: string; claimed_at: string };
        claimId = insertedRow.id;
        claimClaimedAt = insertedRow.claimed_at;
      }
    } else {
      const claim = rawClaim as {
        id: string;
        claimed_at: string;
        finished_at: string | null;
        sent: number | null;
        failed: number | null;
      };
      const action = decideExistingSendClaim(claim, { retry: isRetry });

      if (action === 'in_progress') {
        console.log(
          `[newsletter/send] ${targetEdition} ${sendDate} sedang diproses; klaim aktif dilewati.`,
        );
        return NextResponse.json(
          {
            success: false,
            skippedByDedupe: true,
            duplicate: true,
            error: 'send_in_progress',
            edition: targetEdition,
            total: subscribers.length,
            sent: 0,
            failed: 0,
            skipped: subscribers.length,
            message: `Pengiriman ${targetEdition} tanggal ${sendDate} (WIB) sedang berjalan.`,
          },
          { status: 409 },
        );
      }

      if (action === 'already_sent') {
        console.log(
          `[newsletter/send] ${targetEdition} ${sendDate} sudah selesai; duplikat dilewati.`,
        );
        return NextResponse.json(
          {
            success: true,
            skippedByDedupe: true,
            duplicate: true,
            edition: targetEdition,
            date: sendDate,
            total: subscribers.length,
            sent: 0,
            failed: 0,
            skipped: subscribers.length,
            message: `Edisi ${targetEdition} tanggal ${sendDate} (WIB) sudah diproses. Gunakan ?retry=1 dengan otorisasi untuk mencoba ulang penerima yang gagal.`,
          },
          { status: 200 },
        );
      }

      // action === 'takeover_stale' atau 'takeover_retry'
      const previousRunWasCleanlyEmpty =
        Boolean(claim.finished_at) && Number(claim.sent ?? 0) === 0;
      if (!deliveryLogReady && !previousRunWasCleanlyEmpty) {
        console.error(
          '[newsletter/send] retry/pemulihan ditolak: newsletter_delivery_log belum tersedia sehingga penerima yang sudah sukses tidak dapat dipastikan.',
        );
        return NextResponse.json(
          {
            success: false,
            error: 'delivery_log_unavailable',
            edition: targetEdition,
            message: `Tabel newsletter_delivery_log belum tersedia. Jalankan ${DELIVERY_LOG_MIGRATION} sebelum mencoba ulang agar tidak ada pengiriman ganda.`,
          },
          { status: 503 },
        );
      }

      const baseUpdate = supabase
        .from('newsletter_send_log')
        .update({
          claimed_at: new Date().toISOString(),
          finished_at: null,
          sent: 0,
          failed: 0,
        })
        .eq('id', claim.id)
        .eq('claimed_at', claim.claimed_at);
      const guardedUpdate =
        action === 'takeover_retry' && claim.finished_at
          ? baseUpdate.eq('finished_at', claim.finished_at)
          : baseUpdate.is('finished_at', null);
      const { data: taken, error: takeoverError } = await guardedUpdate
        .select('id, claimed_at')
        .maybeSingle();
      if (takeoverError) {
        console.error(
          '[newsletter/send] gagal mengambil alih klaim newsletter_send_log:',
          takeoverError.message,
        );
        return fail('server_error', 500);
      }
      if (!taken) {
        return NextResponse.json(
          {
            success: false,
            skippedByDedupe: true,
            duplicate: true,
            error: 'send_in_progress',
            edition: targetEdition,
            total: subscribers.length,
            sent: 0,
            failed: 0,
            skipped: subscribers.length,
            message: `Klaim pengiriman ${targetEdition} tanggal ${sendDate} (WIB) diambil proses lain.`,
          },
          { status: 409 },
        );
      }
      const takenRow = taken as { id: string; claimed_at: string };
      claimId = takenRow.id;
      claimClaimedAt = takenRow.claimed_at;
      takeover =
        action === 'takeover_stale' ? 'stale_claim_taken_over' : 'manual_retry';
      console.log(
        `[newsletter/send] klaim ${targetEdition} ${sendDate} diambil alih (${action}).`,
      );
    }
  }

  async function recordDelivery(input: {
    edition: Edition;
    emailHash: string;
    status: 'sent' | 'failed';
    attempts: number;
    errorCode: string | null;
    sentAt: string | null;
  }): Promise<void> {
    if (!deliveryLogReady) return;
    try {
      const { error } = await supabase.from('newsletter_delivery_log').upsert(
        {
          edition: input.edition,
          send_date: sendDate,
          email_hash: input.emailHash,
          status: input.status,
          attempts: input.attempts,
          error_code: input.errorCode,
          sent_at: input.sentAt,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'edition,send_date,email_hash' },
      );
      if (error) {
        if (isMissingTable(error)) {
          deliveryLogReady = false;
          console.warn(
            `[newsletter/send] tabel newsletter_delivery_log belum tersedia saat mencatat status; pelacakan per penerima dihentikan. Jalankan ${DELIVERY_LOG_MIGRATION}.`,
          );
        } else {
          console.warn(
            '[newsletter/send] gagal mencatat status pengiriman per penerima:',
            error.message,
          );
        }
      }
    } catch (error) {
      console.warn(
        '[newsletter/send] error tak terduga saat mencatat status pengiriman:',
        error instanceof Error ? redactEmails(error.message) : 'unknown',
      );
    }
  }

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let alreadySent = 0;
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
    const emailHash = hashNewsletterEmail(email);
    const deliveryKey = `${subscriberEdition}:${emailHash}`;
    if (sentHashes.has(deliveryKey)) {
      skipped += 1;
      alreadySent += 1;
      continue;
    }
    const meta = EDITION_META[subscriberEdition];

    try {
      const articles = getArticlesForEdition(subscriberEdition);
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
      const unsubscribeUrl = `${siteUrl}/api/newsletter/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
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
        headers: buildListUnsubscribeHeaders(unsubscribeUrl),
      });

      if (result.ok) {
        sent += 1;
        sentHashes.add(deliveryKey);
        await recordDelivery({
          edition: subscriberEdition,
          emailHash,
          status: 'sent',
          attempts: result.attempts ?? 1,
          errorCode: null,
          sentAt: new Date().toISOString(),
        });
      } else {
        failed += 1;
        const code = result.code ?? 'SMTP_ERROR';
        const transientNote = result.transient ? ' (sementara)' : '';
        const attemptsNote = result.attempts
          ? ` [${result.attempts} percobaan]`
          : '';
        errors.push(
          `${maskEmail(email)}: ${code}${transientNote}${attemptsNote}`,
        );
        console.error(
          `[newsletter/send] gagal mengirim ke ${maskEmail(email)}: ${code}${transientNote}${attemptsNote}.`,
        );
        await recordDelivery({
          edition: subscriberEdition,
          emailHash,
          status: 'failed',
          attempts: result.attempts ?? 1,
          errorCode: code,
          sentAt: null,
        });
      }
    } catch (error) {
      failed += 1;
      const message = error instanceof Error ? error.message : 'unknown error';
      errors.push(`${maskEmail(email)}: UNEXPECTED`);
      console.error(
        '[newsletter/send] error tak terduga untuk',
        maskEmail(email),
        redactEmails(message),
      );
      await recordDelivery({
        edition: subscriberEdition,
        emailHash,
        status: 'failed',
        attempts: 1,
        errorCode: 'UNEXPECTED',
        sentAt: null,
      });
    }
  }

  if (claimId && claimClaimedAt) {
    const { data: updatedRows, error: updateError } = await supabase
      .from('newsletter_send_log')
      .update({
        sent: sentHashes.size,
        failed,
        finished_at: new Date().toISOString(),
      })
      .eq('id', claimId)
      .eq('claimed_at', claimClaimedAt)
      .select('id');
    if (updateError) {
      console.warn(
        '[newsletter/send] gagal memperbarui log kirim:',
        updateError.message,
      );
    } else if (!updatedRows || updatedRows.length === 0) {
      console.warn(
        '[newsletter/send] klaim newsletter_send_log berubah sebelum selesai; status akhir tidak tersimpan.',
      );
    }
  }

  const allAlreadySent =
    sent === 0 && failed === 0 && alreadySent > 0 && skipped === alreadySent;
  const allSkipped =
    sent === 0 && failed === 0 && skipped > 0 && !allAlreadySent;
  const success = failed === 0 && !allSkipped;
  const responseStatus = failed > 0 ? 500 : allSkipped ? 503 : 200;

  console.log(
    `[newsletter/send] selesai: edition=${targetEdition ?? 'all'} pelanggan=${subscribers.length} kandidatArtikel=${pool.length} sent=${sent} failed=${failed} skipped=${skipped} alreadySent=${alreadySent}${takeover ? ` takeover=${takeover}` : ''}`,
  );

  return NextResponse.json(
    {
      success,
      edition: targetEdition ?? 'all',
      date: sendDate,
      total: subscribers.length,
      sent,
      failed,
      skipped,
      alreadySent,
      pool: pool.length,
      ...(takeover ? { takeover } : {}),
      ...(isRetry ? { retry: true } : {}),
      ...(failed > 0
        ? { error: 'send_failed' }
        : allSkipped
          ? { error: 'no_articles_sent' }
          : {}),
      message:
        failed > 0
          ? 'Sebagian atau seluruh email gagal dikirim. Periksa errors lalu coba ulang dengan ?retry=1.'
          : allAlreadySent
            ? 'Semua penerima pada edisi ini sudah sukses menerima email; tidak ada yang dikirim ulang.'
            : allSkipped
              ? 'Tidak ada email yang terkirim.'
              : undefined,
      errors: errors.length > 0 ? errors : undefined,
    },
    { status: responseStatus },
  );
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
