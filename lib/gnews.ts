import { isValidArticleSlug } from '@/lib/article-route';
import type { Article, ArticleContent, CategorySlug } from '@/lib/types';
import { fetchNytMostPopular, fetchNytSearch, fetchNytTopStories, type NytRawArticle } from '@/lib/nyt';
import { translateTexts } from '@/lib/translate';

/**
 * Klien berita eksternal portal.
 *
 * Sumber utama adalah RSS dari portal berita Indonesia (Antara, Tempo, CNN
 * Indonesia). RSS dibaca langsung di server, digabung per kategori, lalu
 * dinormalisasi dengan pipeline yang sama. Pencarian memakai NewsAPI.org
 * (`NEWSINDO_API_KEY`) lebih dulu; GNews → NewsAPI → Currents → MediaStack
 * dipakai sebagai cadangan bila RSS kosong atau seluruh feed gagal.
 *
 * Halaman detail artikel Antara, CNN Indonesia, dan Detik diperkaya dari
 * halaman sumber aslinya (dengan cache dan fallback ke ringkasan). Tidak ada
 * artikel, penulis, atau tanggal yang dikarang. Semua API key dibaca di server.
 */

const GNEWS_API = 'https://gnews.io/api/v4';
const NEWSAPI_API = 'https://newsapi.org/v2';

export const NEWS_REVALIDATE = 600;

/** Batas artikel per kategori/pencarian. */
const MAX_ARTICLES = 10;

/** Kandidat yang diperiksa sebelum disaring; feed bisa berisi teaser saja. */
const MAX_CANDIDATES = MAX_ARTICLES * 3;

/**
 * Kategori portal → endpoint GNews (cadangan).
 *
 * GNews tidak punya kategori `politik`, `lifestyle`, atau `hukum`, sehingga:
 * - nasional  → top-headlines `nation`, dibatasi `country=id`
 * - gaya-hidup → top-headlines `health`
 * - hukum     → endpoint search `hukum internasional OR pengadilan`
 *
 * Hanya `nasional` yang memakai `country=id`; tujuh kategori lain sengaja
 * tanpa batas negara agar cakupannya global (tetap `lang=id`).
 */
type FeedTarget =
  | { endpoint: 'top-headlines'; category: string }
  | { endpoint: 'search'; q: string };

export const CATEGORY_FEED: Record<CategorySlug, FeedTarget> = {
  nasional: { endpoint: 'top-headlines', category: 'nation' },
  internasional: { endpoint: 'top-headlines', category: 'world' },
  ekonomi: { endpoint: 'top-headlines', category: 'business' },
  olahraga: { endpoint: 'top-headlines', category: 'sports' },
  teknologi: { endpoint: 'top-headlines', category: 'technology' },
  hiburan: { endpoint: 'top-headlines', category: 'entertainment' },
  'gaya-hidup': { endpoint: 'top-headlines', category: 'health' },
  hukum: { endpoint: 'search', q: 'hukum internasional OR pengadilan' },
};

/**
 * Feed RSS terverifikasi (Nov 2026): satu sampai dua kanal per kategori.
 *
 * - Antara menyediakan kanal XML per topik.
 * - Tempo hanya membuka `/nasional` dan `/bisnis`; kanal lain 403 Cloudflare.
 * - CNN Indonesia memakai satu feed gabungan; item difilter dari segmen
 *   pertama path URL (`/olahraga/`, `/teknologi/`, dst.).
 */
interface RssFeed {
  url: string;
  source: string;
  category: CategorySlug;
  /** Segmen path pertama yang wajib cocok (feed gabungan CNN). */
  section?: string;
  /** Kategori diturunkan dari path URL, bukan dari konfigurasi feed. */
  deriveCategory?: boolean;
}

const CNN_RSS = 'https://www.cnnindonesia.com/rss';

const RSS_CHANNELS: Record<CategorySlug, RssFeed[]> = {
  nasional: [
    {
      url: 'https://www.antaranews.com/rss/politik.xml',
      source: 'Antara News',
      category: 'nasional',
    },
    {
      url: 'https://rss.tempo.co/nasional',
      source: 'Tempo.co',
      category: 'nasional',
    },
  ],
  internasional: [
    {
      url: 'https://www.antaranews.com/rss/dunia-internasional.xml',
      source: 'Antara News',
      category: 'internasional',
    },
    {
      url: CNN_RSS,
      source: 'CNN Indonesia',
      category: 'internasional',
      section: 'internasional',
    },
  ],
  ekonomi: [
    {
      url: 'https://www.antaranews.com/rss/ekonomi.xml',
      source: 'Antara News',
      category: 'ekonomi',
    },
    {
      url: 'https://rss.tempo.co/bisnis',
      source: 'Tempo.co',
      category: 'ekonomi',
    },
  ],
  olahraga: [
    {
      url: 'https://www.antaranews.com/rss/olahraga.xml',
      source: 'Antara News',
      category: 'olahraga',
    },
    {
      url: CNN_RSS,
      source: 'CNN Indonesia',
      category: 'olahraga',
      section: 'olahraga',
    },
  ],
  teknologi: [
    {
      url: 'https://www.antaranews.com/rss/tekno.xml',
      source: 'Antara News',
      category: 'teknologi',
    },
    {
      url: CNN_RSS,
      source: 'CNN Indonesia',
      category: 'teknologi',
      section: 'teknologi',
    },
  ],
  hiburan: [
    {
      url: 'https://www.antaranews.com/rss/hiburan.xml',
      source: 'Antara News',
      category: 'hiburan',
    },
    {
      url: CNN_RSS,
      source: 'CNN Indonesia',
      category: 'hiburan',
      section: 'hiburan',
    },
  ],
  'gaya-hidup': [
    {
      url: 'https://www.antaranews.com/rss/lifestyle.xml',
      source: 'Antara News',
      category: 'gaya-hidup',
    },
    {
      url: CNN_RSS,
      source: 'CNN Indonesia',
      category: 'gaya-hidup',
      section: 'gaya-hidup',
    },
  ],
  hukum: [
    {
      url: 'https://www.antaranews.com/rss/hukum.xml',
      source: 'Antara News',
      category: 'hukum',
    },
  ],
};

/**
 * Pencarian memakai semua kanal unik. Feed gabungan CNN hanya didaftarkan
 * sekali dan kategorinya diturunkan dari path tiap item.
 */
const RSS_SEARCH_FEEDS: RssFeed[] = (() => {
  const seen = new Set<string>();
  const feeds: RssFeed[] = [];

  for (const channel of Object.values(RSS_CHANNELS)) {
    for (const feed of channel) {
      if (seen.has(feed.url)) continue;
      seen.add(feed.url);
      feeds.push(
        feed.url === CNN_RSS
          ? {
              url: feed.url,
              source: feed.source,
              category: 'nasional',
              deriveCategory: true,
            }
          : feed,
      );
    }
  }

  return feeds;
})();

/**
 * Slug artikel eksternal: `<judul>-<8 hex>`.
 * Hash URL dipakai agar id stabil tanpa bergantung pada `article_id` penyedia.
 */
const EXTERNAL_SLUG_PATTERN = /-([0-9a-f]{8})$/i;

interface GNewsRawArticle {
  title?: string | null;
  description?: string | null;
  content?: string | null;
  url?: string | null;
  image?: string | null;
  publishedAt?: string | null;
  source?: { name?: string | null; url?: string | null } | null;
}

/** Artikel dari sumber mana pun setelah dinormalisasi ke bentuk internal. */
interface RawArticle {
  title?: string | null;
  description?: string | null;
  content?: string | null;
  url?: string | null;
  image?: string | null;
  publishedAt?: string | null;
  sourceName?: string | null;
  authorName?: string | null;
  /** Bahasa asli teks artikel (ISO 639-1). Default: `id`. */
  language?: string | null;
}

export interface NewsFeedResult {
  articles: Article[];
  /** GNews tidak menyediakan pagination pada paket gratis. */
  nextPage: null;
}

export function isNewsArticleSlug(slug: string): boolean {
  return EXTERNAL_SLUG_PATTERN.test(slug);
}

function apiKey(): string | null {
  const key = process.env.GNEWS_API_KEY?.trim();
  return key ? key : null;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 70)
    .replace(/^-|-$/g, '');
}

/** Hash djb2 → 8 karakter hex, stabil antar-render. */
function urlHash(value: string): string {
  let hash = 5381;

  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(index)) >>> 0;
  }

  return hash.toString(16).padStart(8, '0');
}

function cleanText(value?: string | null): string {
  if (!value) return '';

  return value
    .replace(/\.{2,}\s*\[\+?\d+\s*chars\]/gi, '')
    .replace(/\[\+?\d+\s*chars\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Buang footer kredit dan larangan crawling/pengindeksan AI milik ANTARA dari
 * satu blok teks isi berita. Footer selalu berada di akhir blok, jadi teks
 * dipotong sejak penanda footer pertama; blok yang seluruhnya footer menjadi
 * string kosong dan tidak dirender.
 */
export function stripAntaraBoilerplate(value: string): string {
  if (!value) return '';

  let cut = value.length;

  for (const pattern of [
    /\b(?:Penerjemah|Pewarta|Editor)\s*:/i,
    /\bCopyright\s*©?\s*(?:ANTARA|\d{4}\s+ANTARA)\b/i,
  ]) {
    const match = pattern.exec(value);
    if (match && match.index < cut) cut = match.index;
  }

  const prohibited = /\bDilarang\s+keras\b/i.exec(value);
  if (
    prohibited &&
    prohibited.index < cut &&
    /(?:crawling|pengindeksan|Kantor\s+Berita\s+ANTARA|\bAI\b|izin\s+tertulis|mengambil\s+konten)/i.test(
      value.slice(prohibited.index),
    )
  ) {
    cut = prohibited.index;
  }

  // Variasi kalimat larangan yang tidak diawali "Dilarang keras".
  if (cut > 0 && /crawling|pengindeksan/i.test(value.slice(0, cut))) {
    const notice =
      /(?:^|[.!?]\s+)([^.!?]*\b(?:crawling|pengindeksan)\b[^.!?]*(?:Kantor\s+Berita\s+ANTARA|izin\s+tertulis)[^.!?]*[.!?]?)/i.exec(
        value,
      );
    if (notice) {
      const start = notice.index + (notice[0].length - notice[1].length);
      if (start < cut) cut = start;
    }
  }

  return value.slice(0, cut).trim();
}

/** Sebagian API mengirim string `"None"`/`"null"` sebagai pengganti nilai kosong. */
function blankToNull(value?: string | null): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : '';

  if (!trimmed || /^(none|null|undefined)$/i.test(trimmed)) return null;

  return trimmed;
}

function normalizeDate(value?: string | null): string | undefined {
  const raw = blankToNull(value);
  if (!raw) return undefined;

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

/** URL dari Currents kadang dikirim tanpa skema (`kompas.com/...`). */
function withScheme(value?: string | null): string | null {
  const raw = blankToNull(value);
  if (!raw) return null;

  return /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
}

const LEET_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
};

function guardedBody(keyword: string): string {
  // Setiap karakter dipisah pemisah pendek (` `, `-`, `.`, `*`, dst.) agar
  // trik `s l o t` / `max-win` tertangkap, tanpa melompati kata lain.
  return keyword
    .split('')
    .map((char) => char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^a-z0-9]{0,3}');
}

function buildGuardedPattern(keyword: string): RegExp {
  // Akhiran angka dibiarkan lolos (`slot88`), tetapi bukan huruf, supaya kata
  // biasa seperti `deposito` tidak ikut tersaring.
  return new RegExp(`(?<![a-z])${guardedBody(keyword)}(?![a-z])`);
}

/** Frasa multi-kata; spasi boleh hilang (`slotgacor`) atau jadi pemisah. */
function buildPhrasePattern(phrase: string): RegExp {
  const body = phrase
    .trim()
    .split(/\s+/)
    .map((word) => guardedBody(word))
    .join('[^a-z0-9]{0,3}');

  return new RegExp(`(?<![a-z])${body}(?![a-z])`);
}

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/([a-z])([013457]+)(?=[a-z])/g, (match) => {
      const lead = match.charAt(0);
      const digits = match.slice(1);

      return (
        lead +
        [...digits].map((digit) => LEET_MAP[digit] ?? digit).join('')
      );
    });
}

function decodeUrl(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Frasa yang sudah sangat khas judi online. Frasa ini selalu ditolak.
 * Kata ambigu seperti `slot`, `deposit`, `poker`, dan `domino` tidak langsung
 * ditolak agar artikel sah seperti "slot waktu", "deposit bank", atau
 * "Toto Wolff" tetap lolos.
 */
const STRONG_GAMBLING_PHRASES = [
  'gacor',
  'judol',
  'maxwin',
  'togel',
  'sbobet',
  'judi',
  'perjudian',
  'slot online',
  'situs slot',
  'link slot',
  'daftar slot',
  'bandar slot',
  'slot gacor',
  'slot 88',
  'slot 77',
  'slot 99',
  'slot demo',
  'slot mahjong',
  'mahjong ways',
  'mahjong wins',
  'mahjong slot',
  'mahjong gacor',
  'gates of olympus',
  'sweet bonanza',
  'starlight princess',
  'judi online',
  'bandar judi',
  'situs judi',
  'link judi',
  'toto online',
  'bandar toto',
  'toto 4d',
  'poker online',
  'domino online',
  'casino online',
  'kasino online',
  'pragmatic play',
  'scatter hitam',
  'scatter slot',
  'zeus slot',
  'slot zeus',
  'rtp slot',
  'slot rtp',
  'jackpot slot',
  'slot jackpot',
  'bonus slot',
  'slot bonus',
  'bonus deposit',
  'deposit bonus',
  'minimal deposit',
  'deposit pulsa',
  'deposit qris',
  'deposit ovo',
  'deposit gopay',
  'deposit 10rb',
  'deposit 20rb',
  'deposit 50rb',
  'slot deposit',
  'deposit slot',
  'slot pulsa',
  'slot dana',
  'slot qris',
  'anti rungkad',
];

const STRONG_GAMBLING_PATTERNS = STRONG_GAMBLING_PHRASES.map(buildPhrasePattern);

/**
 * Frasa sah yang mengandung kata ambigu. Dibuang sebelum pengecekan agar
 * "slot waktu", "deposit bank", "poker face", dan "efek domino" tidak
 * dianggap judi.
 */
const SAFE_SLOT_PATTERN =
  /(?<![a-z])slot[^a-z0-9]{1,3}(?:waktu|parkir|penerbangan|terbang|anggaran|kebijakan|acara|siaran|produksi|jadwal|jam|ruang|lahan|pekerjaan|posisi|kuota|alokasi|investasi|pembangunan|proyek|tender|kontrak|memori|kartu|sim|usb|ekspansi|pci|server|hardware|perangkat|layanan|bisnis|pasar|regulasi|tarif|biaya|pajak|subsidi|bantuan|distribusi|logistik|energi|listrik|air|jaringan|internet|frekuensi|kanal|program|kelas|ujian|wawancara|terapi|operasi)(?![a-z])/g;

const SAFE_DEPOSIT_PATTERN =
  /(?<![a-z])deposit[^a-z0-9]{1,3}(?:bank|perbankan|fidusia|berjangka|giro|tabungan|nasabah|on[^a-z0-9]{1,3}call|insurance|guarantee|ratio|dana[^a-z0-9]{1,3}pihak[^a-z0-9]{1,3}ketiga|valuta|devisa|penjaminan|simpanan|sertifikat|lps)(?![a-z])/g;

const SAFE_POKER_PATTERN =
  /(?<![a-z])poker[^a-z0-9]{1,3}face(?![a-z])/g;

const SAFE_DOMINO_PATTERN =
  /(?<![a-z])(?:efek|teori)[^a-z0-9]{1,3}domino(?![a-z])|(?<![a-z])domino'?s(?![a-z])|(?<![a-z])domino[^a-z0-9]{1,3}(?:effect|pizza)(?![a-z])/g;

const SLOT_PATTERN = buildGuardedPattern('slot');
const SLOTS_PATTERN = buildGuardedPattern('slots');
const DEPOSIT_PATTERN = buildGuardedPattern('deposit');
const DEPOSITS_PATTERN = buildGuardedPattern('deposits');
const POKER_PATTERN = buildGuardedPattern('poker');
const DOMINO_PATTERN = buildGuardedPattern('domino');
const DOMINOES_PATTERN = buildGuardedPattern('dominoes');

/** Konteks yang membuat `deposit`/`poker`/`domino` jelas mengarah ke judi. */
const GAMBLING_CONTEXT_PATTERNS = [
  'slot',
  'gacor',
  'maxwin',
  'judi',
  'judol',
  'togel',
  'taruhan',
  'bandar',
  'depo',
  'wd',
  'withdraw',
  'spin',
  'putaran',
  'pulsa',
  'qris',
  'dana',
  'ovo',
  'gopay',
  'uang',
  'mahjong',
  'zeus',
  'scatter',
  'rtp',
  'jackpot',
  'casino',
  'kasino',
].map(buildGuardedPattern);

function stripSafePhrases(value: string): string {
  return value
    .replace(SAFE_SLOT_PATTERN, ' ')
    .replace(SAFE_DEPOSIT_PATTERN, ' ')
    .replace(SAFE_POKER_PATTERN, ' ')
    .replace(SAFE_DOMINO_PATTERN, ' ');
}

function hasGamblingSignal(value?: string | null): boolean {
  if (!value) return false;

  const normalized = stripSafePhrases(normalizeForMatch(decodeUrl(value)));

  if (STRONG_GAMBLING_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return true;
  }

  // Sisa `slot` setelah frasa sah dibuang tetap dianggap sinyal judi.
  if (SLOT_PATTERN.test(normalized) || SLOTS_PATTERN.test(normalized)) {
    return true;
  }

  const hasContext = GAMBLING_CONTEXT_PATTERNS.some((pattern) =>
    pattern.test(normalized),
  );
  if (!hasContext) return false;

  return (
    DEPOSIT_PATTERN.test(normalized) ||
    DEPOSITS_PATTERN.test(normalized) ||
    POKER_PATTERN.test(normalized) ||
    DOMINO_PATTERN.test(normalized) ||
    DOMINOES_PATTERN.test(normalized)
  );
}

/** Deteksi kata kunci judi/spam pada satu atau beberapa nilai teks. */
function containsGamblingSignal(
  ...values: (string | null | undefined)[]
): boolean {
  return values.some((value) => hasGamblingSignal(value));
}

/**
 * Validasi URL gambar: hanya `http:`/`https:` absolut yang sehat yang dipakai.
 * URL kosong, tidak valid, non-http, atau terindikasi judi/spam → `null`.
 */
function sanitizeImageUrl(value?: string | null): string | null {
  const raw = value?.trim();
  if (!raw) return null;

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (!parsed.hostname.includes('.')) return null;

  if (
    containsGamblingSignal(
      parsed.hostname,
      parsed.pathname,
      parsed.search,
    )
  ) {
    return null;
  }

  return parsed.toString();
}

function buildContent(description: string, content: string): ArticleContent[] {
  const blocks: ArticleContent[] = [];
  const normalize = (value: string) =>
    value.toLowerCase().replace(/[^a-z0-9]/g, '');
  const cleanDescription = stripAntaraBoilerplate(description);

  if (cleanDescription) {
    blocks.push({ type: 'paragraph', text: cleanDescription });
  }

  content
    .split(/\n+/)
    .map((paragraph) => cleanText(stripAntaraBoilerplate(paragraph)))
    .filter((paragraph) => paragraph.length >= 40 && paragraph !== cleanDescription)
    .forEach((paragraph) => {
      // `content` GNews sering mengulang deskripsi di awal kalimat. Bila begitu,
      // simpan versi terpanjang dan jangan tampilkan paragraf kembar.
      const excerptKey = normalize(cleanDescription).slice(0, 60);
      const repeatsExcerpt =
        excerptKey.length > 0 &&
        (normalize(paragraph).startsWith(excerptKey) ||
          excerptKey.startsWith(normalize(paragraph).slice(0, 60)));

      if (repeatsExcerpt) {
        if (blocks.length > 0 && paragraph.length > description.length) {
          blocks[0] = { type: 'paragraph', text: paragraph };
        }
        return;
      }

      blocks.push({ type: 'paragraph', text: paragraph });
    });

  return blocks;
}

function estimateReadTime(content: ArticleContent[], excerpt: string): number {
  const text = [...content.map((block) => block.text ?? ''), excerpt]
    .join(' ')
    .trim();

  if (!text) return 1;

  return Math.max(1, Math.ceil(text.split(/\s+/).length / 200));
}

function cleanSourceName(value?: string | null): string {
  const text = cleanText(value);
  if (!text) return '';

  try {
    return new URL(text).hostname.replace(/^www\./i, '') || text;
  } catch {
    return text;
  }
}

function mapArticle(
  raw: RawArticle,
  fallbackCategory: CategorySlug,
  defaultSource: string,
): Article | null {
  raw = {
    ...raw,
    url: raw.url ? (withScheme(raw.url) ?? undefined) : undefined,
    publishedAt: normalizeDate(raw.publishedAt) ?? undefined,
  };
  const title = cleanText(raw.title);
  const url = raw.url?.trim();
  const publishedAt = raw.publishedAt;

  // Tanggal wajib valid: artikel tanpa waktu terbit dilewati, bukan diberi
  // waktu sekarang sebagai tanggal palsu.
  if (!title || !url || !publishedAt) return null;

  // Buang artikel yang judul, ringkasan, isi, URL, atau gambar sumbernya
  // mengandung indikasi judi online / slot / spam sebelum masuk aplikasi.
  if (
    containsGamblingSignal(
      title,
      raw.description,
      raw.content,
      url,
      raw.image,
    )
  ) {
    return null;
  }

  const excerpt =
    stripAntaraBoilerplate(cleanText(raw.description)) ||
    stripAntaraBoilerplate(cleanText(raw.content)).slice(0, 240);
  const content = buildContent(excerpt, raw.content ?? '');

  // Tanpa ringkasan maupun isi, halaman detail akan kosong. Lebih baik
  // dilewati daripada menampilkan artikel tanpa badan berita.
  if (!excerpt && content.length === 0) return null;

  const sourceName = cleanSourceName(raw.sourceName) || defaultSource;
  const authorName = cleanText(raw.authorName) || sourceName;
  const slug = `${slugify(title) || 'berita'}-${urlHash(url)}`;
  if (!isValidArticleSlug(slug)) return null;

  const ageHours =
    (Date.now() - new Date(publishedAt).getTime()) / (1000 * 60 * 60);

  return {
    id: urlHash(url),
    slug,
    title,
    excerpt,
    content,
    category: fallbackCategory,
    author: {
      id: `source-${urlHash(url)}`,
      name: authorName,
      role: `Sumber: ${sourceName}`,
      avatarUrl: '',
    },
    publishedAt,
    readTime: estimateReadTime(content, excerpt),
    thumbnailUrl: sanitizeImageUrl(raw.image) ?? '',
    thumbnailAlt: title,
    tags: [fallbackCategory],
    isBreaking: ageHours >= 0 && ageHours <= 3,
    isFeatured: false,
    sourceUrl: url,
    sourceName,
    contentLanguage: raw.language ?? 'id',
  };
}

/* ------------------------------------------------------------------------- *
 * Cache slug → artikel
 *
 * Slug kartu di berita dihitung dari hash URL. Saat pengguna mengklik kartu,
 * halaman detail bisa saja memuat feed yang lebih baru (atau gagal karena
 * rate limit), sehingga artikel yang tadi tampil tidak lagi ada di pool →
 * 404. Setiap artikel yang pernah lolos pemetaan diingat di sini agar halaman
 * detail selalu bisa menemukannya.
 * ------------------------------------------------------------------------- */

// Kartu dari halaman yang masih terbuka bisa diklik lama setelah feed berganti;
// simpan lebih lama agar resolusi detail tidak bergantung pada feed terkini.
const ARTICLE_CACHE_TTL = 6 * 60 * 60_000;
const ARTICLE_CACHE_LIMIT = 600;

const articleCache = new Map<
  string,
  { article: Article; expiresAt: number }
>();

function rememberArticle(article: Article): void {
  if (articleCache.size >= ARTICLE_CACHE_LIMIT) {
    const oldest = articleCache.keys().next().value;
    if (oldest) articleCache.delete(oldest);
  }

  articleCache.set(article.slug, {
    article,
    expiresAt: Date.now() + ARTICLE_CACHE_TTL,
  });
}

function cachedArticleBySlug(slug: string): Article | null {
  const entry = articleCache.get(slug);
  if (!entry) return null;

  if (entry.expiresAt <= Date.now()) {
    articleCache.delete(slug);
    return null;
  }

  return entry.article;
}

/* ------------------------------------------------------------------------- *
 * Kelayakan isi berita
 *
 * Feed RSS/API umumnya hanya mengirim teaser satu kalimat. Artikel seperti
 * itu tidak layak tampil sebagai berita: pembaca membuka halaman detail dan
 * hanya menemukan ringkasan yang sama dengan excerpt. Dua tingkat dipakai:
 *
 * - `hasFullStory`     → ada badan berita nyata di luar teaser/excerpt.
 * - `hasReadableStory` → ada isi tambahan di luar teaser sehingga artikel
 *   ringkasan tetap punya dua kalimat; hanya dipakai bila tanpa artikel
 *   seperti itu seluruh feed akan kosong. Ringkasan yang diulang selalu gugur.
 *
 * `selectPublishableArticles` membuang artikel pendek dari daftar, hero,
 * slider, pencarian, dan indeks. Halaman detail memakai aturan yang sama.
 * ------------------------------------------------------------------------- */

const STORY_GALLERY_PATTERN = /^(?:galeri|foto|video|infografik|grafis)\b/i;
const MIN_STORY_CHARS = 320;
const MIN_STORY_WORDS = 40;
const MIN_STORY_SENTENCES = 2;
const MIN_READABLE_CHARS = 200;
const MIN_READABLE_SENTENCES = 2;
/** Isi tambahan minimal di luar teaser sebelum artikel boleh jadi cadangan. */
const MIN_READABLE_EXTRA_CHARS = 140;

function normalizeBlockText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function articleTextBlocks(article: Article): string[] {
  return article.content
    .filter((block) => block.type !== 'image')
    .map((block) => (block.text ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function countSentences(text: string): number {
  // Tanda akhir kalimat boleh diikuti tanda kutip/penutup sebelum spasi.
  return (text.match(/[.!?…]+(?=["'”’)\]]*(?:\s|$))/g) ?? []).length;
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Galeri foto/video tidak punya badan berita, walau teksnya panjang. */
function isGalleryOnly(article: Article): boolean {
  return (
    STORY_GALLERY_PATTERN.test(article.title.trim()) ||
    STORY_GALLERY_PATTERN.test(article.excerpt.trim())
  );
}

/**
 * Badan berita tanpa paragraf yang sekadar mengulang excerpt/teaser. Bila
 * seluruh isi artikel sama dengan teaser, hasilnya string kosong.
 */
function bodyBeyondTeaser(article: Article): string {
  const teaserKey = normalizeBlockText(article.excerpt).slice(0, 80);

  return articleTextBlocks(article)
    .filter((text) => {
      if (!teaserKey) return true;

      const blockKey = normalizeBlockText(text);
      if (!blockKey) return false;

      return (
        !blockKey.startsWith(teaserKey) &&
        !teaserKey.startsWith(blockKey.slice(0, 80))
      );
    })
    .join(' ');
}

/** Artikel punya isi berita utuh di luar ringkasan singkat. */
export function hasFullStory(article: Article): boolean {
  if (isGalleryOnly(article)) return false;

  const body = bodyBeyondTeaser(article);

  return (
    body.length >= MIN_STORY_CHARS &&
    countWords(body) >= MIN_STORY_WORDS &&
    countSentences(body) >= MIN_STORY_SENTENCES
  );
}

/**
 * Cadangan agar feed tidak kosong total: artikel harus punya isi tambahan
 * nyata di luar teaser (minimal satu kalimat bermakna). Artikel yang
 * `content`-nya sekadar mengulang excerpt tidak pernah lolos.
 */
export function hasReadableStory(article: Article): boolean {
  if (isGalleryOnly(article)) return false;

  const body = bodyBeyondTeaser(article);
  if (body.length < MIN_READABLE_EXTRA_CHARS) return false;
  if (countSentences(body) < 1) return false;

  const text = `${article.excerpt.trim()} ${body}`.trim();

  return (
    text.length >= MIN_READABLE_CHARS &&
    countSentences(text) >= MIN_READABLE_SENTENCES
  );
}

/** Artikel layak ditampilkan di daftar maupun halaman detail. */
export function isPublishableArticle(article: Article): boolean {
  return hasFullStory(article) || hasReadableStory(article);
}

const ROUTABLE_CATEGORIES = new Set<string>(Object.keys(CATEGORY_FEED));

/**
 * Identitas artikel bisa diresolusi oleh `/artikel/[slug]`: id terisi, slug
 * URL-safe (satu segmen path, cocok persis dengan `params.slug`), kategori
 * dikenal, judul terisi, serta tanggal terbit valid. Murah — tanpa memindai isi.
 */
function hasValidArticleRoute(article: Article): boolean {
  return (
    typeof article.id === 'string' &&
    article.id.trim().length > 0 &&
    isValidArticleSlug(article.slug) &&
    ROUTABLE_CATEGORIES.has(article.category) &&
    typeof article.title === 'string' &&
    article.title.trim().length > 0 &&
    typeof article.publishedAt === 'string' &&
    !Number.isNaN(Date.parse(article.publishedAt))
  );
}

/**
 * Kelayakan rute artikel — aturan tunggal untuk daftar, tautan, dan resolver
 * halaman detail. Artikel lolos bila isinya layak tampil DAN identitasnya bisa
 * diresolusi oleh `/artikel/[slug]`.
 */
export function isRoutableArticle(article: Article): boolean {
  return hasValidArticleRoute(article) && isPublishableArticle(article);
}

/**
 * Saring artikel: utamakan yang berisi utuh; artikel ringkasan hanya dipakai
 * bila tanpa itu feed akan kosong. Artikel dengan rute tidak valid selalu
 * dibuang agar tidak pernah tampil sebagai tautan yang berujung 404.
 */
export function selectPublishableArticles(articles: Article[]): Article[] {
  const routable = articles.filter(hasValidArticleRoute);
  const full = routable.filter((article) => hasFullStory(article));
  if (full.length > 0) return full;

  return routable.filter((article) => hasReadableStory(article));
}

/**
 * Artikel satwa liar / kejadian alam / taman nasional tidak relevan untuk
 * gaya-hidup; arahkan ke kategori hiburan.
 */
function isWildlifeOrNatureArticle(raw: RawArticle): boolean {
  const title = cleanText(raw.title) || '';
  const excerpt =
    cleanText(raw.description) || cleanText(raw.content).slice(0, 240);
  const haystack = normalizeForMatch(`${title} ${excerpt}`).toLowerCase();

  return /\b(ular|piton|satwa|reptil|tanjung puting|taman nasional)\b/.test(
    haystack,
  );
}

/** Pemetaan + penyaringan yang sama untuk semua sumber berita. */
function mapArticles(
  raws: RawArticle[],
  category: CategorySlug,
  provider: string,
): Article[] {
  const articles = raws
    .map((raw) => {
      const effectiveCategory =
        category === 'gaya-hidup' && isWildlifeOrNatureArticle(raw)
          ? 'hiburan'
          : category;
      return mapArticle(raw, effectiveCategory, provider);
    })
    .filter((article): article is Article => article !== null);

  articles.forEach(rememberArticle);

  const dropped = raws.length - articles.length;
  if (dropped > 0) {
    console.warn(
      `[news] ${provider}: ${dropped} artikel disaring (indikasi judi/spam atau data tidak valid) dari ${raws.length}`,
    );
  }

  return articles;
}

/* ------------------------------------------------------------------------- *
 * Sumber internasional: The New York Times
 *
 * Berita dunia dari NYT digabung ke kategori Internasional dan ke alur
 * gabungan (beranda). Bahasanya ditandai `en` agar lapisan terjemahan tahu
 * artikel mana yang perlu disajikan dalam Bahasa Indonesia.
 * ------------------------------------------------------------------------- */

function fromNyt(article: NytRawArticle): RawArticle {
  const body = [article.abstract, article.leadParagraph]
    .map((part) => cleanText(part))
    .filter(Boolean)
    .join('\n\n');

  return {
    title: article.title,
    description: article.abstract || article.leadParagraph,
    content: body,
    url: article.url,
    image: article.image ?? undefined,
    publishedAt: article.publishedAt,
    sourceName: 'The New York Times',
    authorName: article.byline || 'The New York Times',
    language: 'en',
  };
}

/** Top Stories bagian `world` → kategori Internasional. */
async function requestNytWorld(): Promise<Article[]> {
  try {
    const raws = await fetchNytTopStories('world');
    return mapArticles(raws.map(fromNyt), 'internasional', 'nyt');
  } catch (error) {
    console.warn(
      '[news] NYT World gagal:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return [];
  }
}

/** Article Search NYT → kategori Internasional. */
async function requestNytSearch(query: string): Promise<Article[]> {
  try {
    const raws = await fetchNytSearch(query);
    return mapArticles(raws.map(fromNyt), 'internasional', 'nyt');
  } catch (error) {
    console.warn(
      '[news] NYT Search gagal:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return [];
  }
}

/** Most Popular NYT → sumber berita populer (jalur data berbeda dari agregat 8 kategori). */
async function requestNytMostPopular(): Promise<Article[]> {
  const raws = await fetchNytMostPopular('7');
  return sortByDate(dedupe(mapArticles(raws.map(fromNyt), 'internasional', 'nyt')));
}

/* ------------------------------------------------------------------------- *
 * Terjemahan konten berita
 *
 * Judul + ringkasan + beberapa paragraf awal diterjemahkan ke bahasa
 * tampilan. Teks yang gagal diterjemahkan dibiarkan apa adanya.
 * ------------------------------------------------------------------------- */

const FEED_TRANSLATED_BLOCKS = 2;
const ARTICLE_TRANSLATED_BLOCKS = 12;

interface LocalizeSpan {
  article: Article;
  title: number;
  excerpt: number;
  blocks: number[];
}

async function translateGroup(
  group: Article[],
  source: string,
  lang: string,
  maxBlocks: number,
): Promise<Map<string, Article>> {
  const texts: string[] = [];
  const spans: LocalizeSpan[] = [];

  for (const article of group) {
    const span: LocalizeSpan = { article, title: -1, excerpt: -1, blocks: [] };

    span.title = texts.length;
    texts.push(article.title);

    if (article.excerpt) {
      span.excerpt = texts.length;
      texts.push(article.excerpt);
    }

    article.content.slice(0, maxBlocks).forEach((block, index) => {
      if (!block.text) {
        span.blocks[index] = -1;
        return;
      }
      span.blocks[index] = texts.length;
      texts.push(block.text);
    });

    spans.push(span);
  }

  const values = await translateTexts(texts, lang, source);
  const localized = new Map<string, Article>();

  for (const span of spans) {
    const { article } = span;
    const title = values[span.title]?.trim() || article.title;
    const excerpt =
      span.excerpt >= 0
        ? values[span.excerpt]?.trim() || article.excerpt
        : article.excerpt;

    const content = article.content.map((block, index) => {
      const textIndex = span.blocks[index];
      if (textIndex === undefined || textIndex < 0) return block;

      const value = values[textIndex]?.trim();
      return value ? { ...block, text: value } : block;
    });

    localized.set(article.slug, {
      ...article,
      title,
      excerpt,
      content,
      thumbnailAlt: title,
      readTime: estimateReadTime(content, excerpt),
      contentLanguage: lang,
    });
  }

  return localized;
}

/**
 * Terjemahkan artikel ke bahasa tampilan. Artikel yang sudah berbahasa
 * tujuan dilewati, sehingga aman dipanggil berulang.
 */
export async function localizeArticles(
  articles: Article[],
  lang: string,
  maxBlocks = FEED_TRANSLATED_BLOCKS,
): Promise<Article[]> {
  if (!lang) return articles;

  const groups = new Map<string, Article[]>();

  for (const article of articles) {
    const source = article.contentLanguage ?? 'id';
    if (source === lang) continue;

    const list = groups.get(source);
    if (list) list.push(article);
    else groups.set(source, [article]);
  }

  if (groups.size === 0) return articles;

  const localized = new Map<string, Article>();

  for (const [source, group] of groups) {
    const translated = await translateGroup(group, source, lang, maxBlocks);
    for (const [slug, article] of translated) localized.set(slug, article);
  }

  return articles.map((article) => localized.get(article.slug) ?? article);
}

interface FeedRequest {
  category?: CategorySlug;
  q?: string;
  sortby?: 'publishedAt' | 'relevance';
  /** Bahasa tampilan tujuan (default `id`). */
  lang?: string;
}

function resolveTarget(request: FeedRequest): FeedTarget {
  if (request.q) {
    return { endpoint: 'search', q: request.q };
  }

  if (request.category) {
    return CATEGORY_FEED[request.category];
  }

  return { endpoint: 'top-headlines', category: 'general' };
}

/**
 * Memo tingkat proses: komponen yang meminta feed sama dalam satu render
 * berbagi satu hasil, dan kegagalan tidak diulang pada setiap render.
 */
const MEMO_TTL = 60_000;
const FAILURE_TTL = 5 * 60_000;

const feedMemo = new Map<
  string,
  { expiresAt: number; value: NewsFeedResult }
>();

function memoKey(target: FeedTarget, request: FeedRequest): string {
  const suffix = `:lang:${request.lang ?? 'id'}`;

  return target.endpoint === 'top-headlines'
    ? `headlines:${target.category}${suffix}`
    : `search:${target.q}:${request.sortby ?? 'publishedAt'}${suffix}`;
}

/* ------------------------------------------------------------------------- *
 * RSS utama
 *
 * Parser sengaja ringan (regex, tanpa dependency) karena feed yang dipakai
 * adalah RSS 2.0 yang stabil. Setiap item tetap melewati `mapArticle`, jadi
 * filter judi/spam dan sanitasi gambar tidak berbeda dari sumber API.
 * ------------------------------------------------------------------------- */

const RSS_HEADERS = {
  accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
  'user-agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  middot: '·',
  bull: '•',
  deg: '°',
  times: '×',
  divide: '÷',
};

function decodeCodePoint(
  value: string,
  radix: number,
  fallback: string,
): string {
  const codePoint = Number.parseInt(value, radix);

  if (!Number.isFinite(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
    return fallback;
  }

  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return fallback;
  }
}

/** Lepas CDATA dan decode entity XML/HTML umum tanpa dependency. */
function decodeXmlEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (match, hex: string) =>
      decodeCodePoint(hex, 16, match),
    )
    .replace(/&#(\d+);/g, (match, decimal: string) =>
      decodeCodePoint(decimal, 10, match),
    )
    .replace(
      /&([a-z][a-z0-9]+);/gi,
      (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match,
    );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tagContent(block: string, tag: string): string {
  const escaped = escapeRegExp(tag);
  const match = block.match(
    new RegExp(`<${escaped}\\b[^>]*>([\\s\\S]*?)<\\/${escaped}>`, 'i'),
  );

  return match?.[1] ?? '';
}

function tagAttribute(block: string, tag: string, attribute: string): string {
  const tagPattern = new RegExp(`<${escapeRegExp(tag)}\\b([^>]*)>`, 'gi');
  const attributePattern = new RegExp(
    `(?:^|\\s)${escapeRegExp(attribute)}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    'i',
  );

  for (const match of block.matchAll(tagPattern)) {
    const attributes = match[1] ?? '';
    const attributeMatch = attributePattern.exec(attributes);

    if (attributeMatch) {
      const value =
        attributeMatch[1] ?? attributeMatch[2] ?? attributeMatch[3] ?? '';
      const decoded = decodeXmlEntities(value).trim();

      if (decoded) return decoded;
    }
  }

  return '';
}

/** HTML feed → teks dengan pemisah paragraf, tanpa script/style. */
function htmlToText(value: string): string {
  if (!value) return '';

  const withoutMarkup = decodeXmlEntities(value)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote|tr|section|article)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  return decodeXmlEntities(withoutMarkup)
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function resolveImageUrl(value: string, baseUrl: string): string | null {
  const raw = decodeXmlEntities(value).trim();
  if (!raw) return null;

  try {
    return sanitizeImageUrl(new URL(raw, baseUrl).toString());
  } catch {
    return null;
  }
}

function firstHtmlImageUrl(html: string, baseUrl: string): string | null {
  if (!html) return null;

  const decoded = decodeXmlEntities(html);
  const sourcePattern =
    /<img\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

  for (const match of decoded.matchAll(sourcePattern)) {
    const source = match[1] ?? match[2] ?? match[3] ?? '';
    const image = resolveImageUrl(source, baseUrl);

    if (image) return image;
  }

  // Sebagian feed (Tempo) memakai <img>URL</img>, bukan atribut src.
  const innerMatch = decoded.match(/<img\b[^>]*>([\s\S]*?)<\/img>/i);
  if (innerMatch) {
    const inner = htmlToText(innerMatch[1] ?? '');

    if (/^https?:\/\//i.test(inner)) {
      const image = resolveImageUrl(inner, baseUrl);
      if (image) return image;
    }
  }

  return null;
}

function readImage(block: string, link: string): string {
  for (const tag of ['enclosure', 'media:content', 'media:thumbnail']) {
    const image = resolveImageUrl(tagAttribute(block, tag, 'url'), link);
    if (image) return image;
  }

  const direct = htmlToText(tagContent(block, 'img'));
  if (direct) {
    const image = resolveImageUrl(direct, link);
    if (image) return image;
  }

  const description =
    tagContent(block, 'description') || tagContent(block, 'summary');
  const content =
    tagContent(block, 'content:encoded') || tagContent(block, 'content');

  return firstHtmlImageUrl(`${description}\n${content}`, link) ?? '';
}

function extractItems(xml: string): string[] {
  const items = [
    ...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi),
  ].map((match) => match[1] ?? '');

  if (items.length > 0) return items;

  return [...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map(
    (match) => match[1] ?? '',
  );
}

function readLink(block: string): string {
  const link = decodeXmlEntities(tagContent(block, 'link')).trim();
  if (link) return link;

  const href = tagAttribute(block, 'link', 'href');
  if (href) return href;

  for (const tag of ['guid', 'id']) {
    const value = decodeXmlEntities(tagContent(block, tag)).trim();
    if (/^https?:\/\//i.test(value)) return value;
  }

  return '';
}

function readDate(block: string): string | undefined {
  for (const tag of ['pubDate', 'published', 'updated', 'dc:date']) {
    const value = normalizeDate(htmlToText(tagContent(block, tag)));
    if (value) return value;
  }

  return undefined;
}

function readAuthor(block: string): string {
  for (const tag of ['dc:creator', 'author']) {
    const value = htmlToText(tagContent(block, tag));
    if (value) return value;
  }

  return '';
}

function itemSection(url: string): string {
  try {
    return new URL(url).pathname.split('/').filter(Boolean)[0] ?? '';
  } catch {
    return '';
  }
}

const CNN_SECTION_CATEGORY: Record<string, CategorySlug> = {
  nasional: 'nasional',
  internasional: 'internasional',
  ekonomi: 'ekonomi',
  olahraga: 'olahraga',
  teknologi: 'teknologi',
  hiburan: 'hiburan',
  'gaya-hidup': 'gaya-hidup',
};

interface ParsedRssItem {
  raw: RawArticle;
  category: CategorySlug;
  source: string;
}

function parseRssFeed(xml: string, feed: RssFeed): ParsedRssItem[] {
  const items: ParsedRssItem[] = [];

  for (const block of extractItems(xml)) {
    const title = htmlToText(tagContent(block, 'title'));
    const link = readLink(block);
    const publishedAt = readDate(block);

    // Tanpa tanggal valid, item dilewati agar tidak memakai waktu sekarang
    // sebagai tanggal palsu.
    if (!title || !link || !publishedAt) continue;

    const section = itemSection(link);
    if (feed.section && section !== feed.section) continue;

    let category = feed.category;
    if (feed.deriveCategory) {
      const derived = CNN_SECTION_CATEGORY[section];
      if (!derived) continue;
      category = derived;
    }

    const description = htmlToText(
      tagContent(block, 'description') || tagContent(block, 'summary'),
    );
    const content = htmlToText(
      tagContent(block, 'content:encoded') || tagContent(block, 'content'),
    );

    items.push({
      raw: {
        title,
        description,
        content,
        url: link,
        image: readImage(block, link),
        publishedAt,
        sourceName: feed.source,
        authorName: readAuthor(block),
      },
      category,
      source: feed.source,
    });
  }

  return items;
}

function normalizeForSearch(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function matchesQuery(article: Article, query: string): boolean {
  const terms = normalizeForSearch(query)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

  if (terms.length === 0) return true;

  const haystack = normalizeForSearch(
    [
      article.title,
      article.excerpt,
      ...article.content.map((block) => block.text ?? ''),
    ].join(' '),
  );

  return terms.every((term) => haystack.includes(term));
}

function mapRssItems(items: ParsedRssItem[], label: string): Article[] {
  const articles: Article[] = [];

  for (const item of items) {
    const effectiveCategory =
      item.category === 'gaya-hidup' && isWildlifeOrNatureArticle(item.raw)
        ? 'hiburan'
        : item.category;
    const article = mapArticle(item.raw, effectiveCategory, item.source);
    if (article) {
      rememberArticle(article);
      articles.push(article);
    }
  }

  const dropped = items.length - articles.length;
  if (dropped > 0) {
    console.warn(
      `[rss] ${label}: ${dropped} artikel disaring (indikasi judi/spam atau data tidak valid) dari ${items.length}`,
    );
  }

  return articles;
}

const rssTextMemo = new Map<
  string,
  { expiresAt: number; promise: Promise<string | null> }
>();

function fetchRssText(url: string): Promise<string | null> {
  const cached = rssTextMemo.get(url);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const promise = (async (): Promise<string | null> => {
    try {
      const response = await fetch(url, {
        next: { revalidate: NEWS_REVALIDATE },
        headers: RSS_HEADERS,
        signal: AbortSignal.timeout(6000),
      });

      if (!response.ok) {
        console.warn(`[rss] HTTP ${response.status} untuk ${url}`);
        return null;
      }

      return await response.text();
    } catch (error) {
      console.warn(
        `[rss] gagal mengambil ${url}:`,
        error instanceof Error ? error.message : 'unknown error',
      );
      return null;
    }
  })();

  const entry = { expiresAt: Date.now() + MEMO_TTL, promise };
  rssTextMemo.set(url, entry);

  void promise.then((text) => {
    if (!text && rssTextMemo.get(url) === entry) {
      entry.expiresAt = Date.now() + FAILURE_TTL;
    }
  });

  return promise;
}

async function fetchRssFeed(feed: RssFeed): Promise<ParsedRssItem[]> {
  const xml = await fetchRssText(feed.url);
  if (!xml) return [];

  try {
    return parseRssFeed(xml, feed);
  } catch (error) {
    console.warn(
      `[rss] gagal mem-parsing ${feed.url}:`,
      error instanceof Error ? error.message : 'unknown error',
    );
    return [];
  }
}

async function requestRssFeeds(
  feeds: RssFeed[],
  label: string,
): Promise<Article[]> {
  const results = await Promise.all(feeds.map((feed) => fetchRssFeed(feed)));
  return mapRssItems(results.flat(), label);
}

async function requestRssCategory(category: CategorySlug): Promise<Article[]> {
  const articles = await requestRssFeeds(
    RSS_CHANNELS[category],
    `kategori ${category}`,
  );

  return sortByDate(dedupe(articles)).slice(0, MAX_CANDIDATES);
}

async function requestRssAggregate(query?: string): Promise<Article[]> {
  const articles = await requestRssFeeds(
    RSS_SEARCH_FEEDS,
    query ? `pencarian "${query}"` : 'semua kanal',
  );
  const filtered = query
    ? articles.filter((article) => matchesQuery(article, query))
    : articles;

  return sortByDate(dedupe(filtered)).slice(0, MAX_CANDIDATES);
}

async function requestRss(request: FeedRequest): Promise<Article[]> {
  if (request.q) return requestRssAggregate(request.q);
  if (request.category) return requestRssCategory(request.category);
  return requestRssAggregate();
}

interface ProviderAttempt {
  articles: Article[];
  /** True bila GNews gagal, tanpa key, atau kosong setelah disaring. */
  needsFallback: boolean;
}

/**
 * GNews membatasi satu request per detik. Fallback kategori dijalankan
 * paralel, jadi request diserialkan agar tidak langsung kena 429.
 */
let gnewsLastRequestAt = 0;

async function throttleGNews(): Promise<void> {
  const wait = 1100 - (Date.now() - gnewsLastRequestAt);
  if (wait > 0) {
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  gnewsLastRequestAt = Date.now();
}

async function requestGNews(
  target: FeedTarget,
  request: FeedRequest,
  category: CategorySlug,
): Promise<ProviderAttempt> {
  const key = apiKey();

  if (!key) {
    console.warn('[gnews] GNEWS_API_KEY tidak tersedia di environment');
    return { articles: [], needsFallback: true };
  }

  const url = new URL(`${GNEWS_API}/${target.endpoint}`);
  url.searchParams.set('apikey', key);
  url.searchParams.set('lang', 'id');
  url.searchParams.set('max', String(MAX_ARTICLES));

  // Berita nasional dibatasi ke Indonesia; kategori lain bersifat global.
  if (request.category === 'nasional') {
    url.searchParams.set('country', 'id');
  }

  if (target.endpoint === 'top-headlines') {
    url.searchParams.set('category', target.category);
  } else {
    url.searchParams.set('q', target.q);
    url.searchParams.set('sortby', request.sortby ?? 'publishedAt');
  }

  try {
    await throttleGNews();

    const response = await fetch(url.toString(), {
      next: { revalidate: NEWS_REVALIDATE },
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const reason =
        response.status === 401 || response.status === 403
          ? 'API key GNews tidak valid'
          : response.status === 429
            ? 'kuota/rate limit GNews tercapai'
            : `HTTP ${response.status}`;
      console.warn(`[gnews] ${reason} untuk ${target.endpoint}`);
      return { articles: [], needsFallback: true };
    }

    const payload = (await response.json()) as {
      articles?: GNewsRawArticle[];
      errors?: string[];
    };

    if (!Array.isArray(payload.articles)) {
      const message = payload.errors?.[0] ?? 'respons GNews tidak dikenali';
      console.warn(`[gnews] ${message}`);
      return { articles: [], needsFallback: true };
    }

    const articles = mapArticles(
      payload.articles.map((raw) => ({
        ...raw,
        sourceName: raw.source?.name,
      })),
      category,
      'gnews',
    );

    return { articles, needsFallback: articles.length === 0 };
  } catch (error) {
    console.warn(
      '[gnews] gagal mengambil berita:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return { articles: [], needsFallback: true };
  }
}

/* ------------------------------------------------------------------------- *
 * Sumber cadangan
 *
 * Dipakai hanya saat RSS dan GNews tidak menghasilkan artikel. Setiap artikel
 * melewati `mapArticles` yang sama, sehingga filter judi/spam dan sanitasi
 * gambar tetap berlaku. Kuota cadangan juga kecil, jadi kegagalan sebuah
 * penyedia menutupnya sementara (cooldown) agar tidak boros request.
 * ------------------------------------------------------------------------- */

type FallbackOutcome =
  | { status: 'unavailable' }
  | { status: 'error' }
  | { status: 'ok'; articles: Article[] };

const CURRENTS_API = 'https://api.currentsapi.services/v1';
/** Paket gratis MediaStack tidak melayani HTTPS, jadi endpoint HTTP dipakai. */
const MEDIASTACK_API = 'http://api.mediastack.com/v1/news';

/** Cooldown untuk 429/key ditolak, dan untuk error lain yang mungkin sementara. */
const PROVIDER_COOLDOWN = 60 * 60_000;
const PROVIDER_RETRY = 5 * 60_000;

const providerBlockedUntil = new Map<string, number>();

function isProviderBlocked(provider: string): boolean {
  return (providerBlockedUntil.get(provider) ?? 0) > Date.now();
}

function blockProvider(provider: string, cooldown: number): void {
  providerBlockedUntil.set(provider, Date.now() + cooldown);
}

/* ------------------------------------------------------------------------- *
 * NewsAPI.org (`NEWSINDO_API_KEY`)
 *
 * Plan yang tersedia tidak punya top-headlines Indonesia (country/language
 * `id` selalu kosong), tetapi `everything?language=id` berfungsi. Karena itu
 * NewsAPI dipakai untuk pencarian dan cadangan kategori, bukan feed kategori
 * utama. `content` dari plan ini tetap terpotong; halaman detail Antara/CNN/
 * Detik diperkaya terpisah dari halaman sumber aslinya.
 * ------------------------------------------------------------------------- */

const NEWSAPI_CATEGORY_QUERY: Record<CategorySlug, string> = {
  nasional: 'Indonesia',
  internasional: 'internasional OR dunia OR global',
  ekonomi: 'ekonomi OR bisnis OR investasi OR "pasar modal"',
  olahraga: 'olahraga OR "sepak bola" OR motogp OR bulu tangkis',
  teknologi: 'teknologi OR gadget OR "kecerdasan buatan" OR startup',
  hiburan: 'hiburan OR selebriti OR film OR musik',
  'gaya-hidup': '"gaya hidup" OR kesehatan OR kuliner OR wisata',
  hukum: 'hukum OR pengadilan OR kejaksaan OR "mahkamah agung"',
};

interface NewsApiRawArticle {
  title?: string | null;
  description?: string | null;
  content?: string | null;
  url?: string | null;
  urlToImage?: string | null;
  publishedAt?: string | null;
  author?: string | null;
  source?: { id?: string | null; name?: string | null } | null;
}

function fromNewsApi(raw: NewsApiRawArticle): RawArticle {
  return {
    title: raw.title,
    description: raw.description,
    content: raw.content,
    url: raw.url,
    image: raw.urlToImage,
    publishedAt: raw.publishedAt,
    sourceName: raw.source?.name,
    authorName: raw.author,
  };
}

function newsApiKey(): string | null {
  // Nama resmi di brief adalah NEWSINDO_API_KEY. Sebagian environment lokal
  // memakai alias NEWSDATA_API_KEY untuk key NewsAPI.org yang sama.
  const key =
    process.env.NEWSINDO_API_KEY?.trim() ||
    process.env.NEWSDATA_API_KEY?.trim();

  return key || null;
}

async function requestNewsApi(
  request: FeedRequest,
  category: CategorySlug,
): Promise<ProviderAttempt> {
  const key = newsApiKey();

  if (!key) {
    console.warn(
      '[newsapi] NEWSINDO_API_KEY/NEWSDATA_API_KEY tidak tersedia di environment',
    );
    return { articles: [], needsFallback: true };
  }

  if (isProviderBlocked('newsapi')) {
    return { articles: [], needsFallback: true };
  }

  const url = new URL(`${NEWSAPI_API}/everything`);
  url.searchParams.set('apiKey', key);
  url.searchParams.set('language', 'id');
  url.searchParams.set('pageSize', String(MAX_ARTICLES));
  url.searchParams.set(
    'sortBy',
    request.sortby === 'relevance' ? 'relevancy' : 'publishedAt',
  );

  if (request.q) {
    url.searchParams.set('q', request.q);
  } else {
    url.searchParams.set('q', NEWSAPI_CATEGORY_QUERY[category]);
    url.searchParams.set('searchIn', 'title,description');

    // Batasi cadangan kategori ke sepekan terakhir agar tidak menyajikan
    // berita lama sebagai feed terkini.
    const from = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    url.searchParams.set('from', from);
  }

  try {
    const response = await fetch(url.toString(), {
      next: { revalidate: NEWS_REVALIDATE },
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      const reason =
        response.status === 401 || response.status === 403
          ? 'API key NewsAPI tidak valid'
          : response.status === 429
            ? 'kuota NewsAPI habis'
            : response.status === 426
              ? 'plan NewsAPI tidak mendukung endpoint ini'
              : `HTTP ${response.status}`;
      console.warn(`[newsapi] ${reason}`);

      const permanent =
        response.status === 401 ||
        response.status === 403 ||
        response.status === 426;
      blockProvider(
        'newsapi',
        permanent || response.status === 429
          ? PROVIDER_COOLDOWN
          : PROVIDER_RETRY,
      );
      return { articles: [], needsFallback: true };
    }

    const payload = (await response.json()) as {
      status?: string;
      articles?: NewsApiRawArticle[];
      code?: string;
      message?: string;
    };

    if (!Array.isArray(payload.articles)) {
      console.warn(
        `[newsapi] ${payload.message ?? 'respons NewsAPI tidak dikenali'}`,
      );
      blockProvider('newsapi', PROVIDER_RETRY);
      return { articles: [], needsFallback: true };
    }

    const articles = mapArticles(
      payload.articles.map(fromNewsApi),
      category,
      'newsapi',
    );

    return { articles, needsFallback: articles.length === 0 };
  } catch (error) {
    console.warn(
      '[newsapi] gagal mengambil berita:',
      error instanceof Error ? error.message : 'unknown error',
    );
    blockProvider('newsapi', PROVIDER_RETRY);
    return { articles: [], needsFallback: true };
  }
}

/** Kategori portal → kategori Currents (tersedia: world, politics, lifestyle, ...). */
const CURRENTS_CATEGORY: Record<CategorySlug, string> = {
  nasional: 'general',
  internasional: 'world',
  ekonomi: 'business',
  olahraga: 'sports',
  teknologi: 'technology',
  hiburan: 'entertainment',
  'gaya-hidup': 'lifestyle',
  hukum: 'politics',
};

interface CurrentsRawArticle {
  title?: string | null;
  description?: string | null;
  url?: string | null;
  image?: string | null;
  published?: string | null;
  author?: string | null;
  source?: string | null;
}

function fromCurrents(raw: CurrentsRawArticle): RawArticle {
  return {
    title: raw.title,
    description: raw.description,
    url: raw.url,
    image: raw.image,
    publishedAt: raw.published,
    sourceName: raw.source ?? raw.author,
    authorName: raw.author,
  };
}

async function fetchCurrentsFeed(
  request: FeedRequest,
  category: CategorySlug,
): Promise<FallbackOutcome> {
  // Currents API memakai header `Authorization: Bearer <apiKey>`; proyek ini
  // menyimpan kuncinya sebagai `CURRENT_API_KEY` (`.env.local`), sedangkan
  // nama `CURRENTS_API_KEY` hanya dipertahankan untuk kompatibilitas.
  const key =
    process.env.CURRENT_API_KEY?.trim() ||
    process.env.CURRENTS_API_KEY?.trim();
  if (!key || isProviderBlocked('currents')) return { status: 'unavailable' };

  const url = new URL(`${CURRENTS_API}/${request.q ? 'search' : 'latest-news'}`);
  url.searchParams.set('language', 'id');
  url.searchParams.set('page_size', String(MAX_ARTICLES));

  if (request.q) {
    url.searchParams.set('keywords', request.q);
  } else {
    url.searchParams.set('category', CURRENTS_CATEGORY[category]);
    if (category === 'nasional') url.searchParams.set('country', 'ID');
  }

  try {
    const response = await fetch(url.toString(), {
      next: { revalidate: NEWS_REVALIDATE },
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${key}`,
      },
    });

    if (!response.ok) {
      const quota =
        response.status === 429 ||
        response.status === 401 ||
        response.status === 403;
      console.warn(
        `[currents] HTTP ${response.status} — sumber cadangan dilewati`,
      );
      blockProvider('currents', quota ? PROVIDER_COOLDOWN : PROVIDER_RETRY);
      return { status: 'error' };
    }

    const payload = (await response.json()) as {
      status?: string;
      message?: string;
      news?: CurrentsRawArticle[];
    };

    if (!Array.isArray(payload.news)) {
      console.warn(
        `[currents] ${payload.message ?? 'respons tidak dikenali'}`,
      );
      blockProvider('currents', PROVIDER_RETRY);
      return { status: 'error' };
    }

    return {
      status: 'ok',
      articles: mapArticles(payload.news.map(fromCurrents), category, 'currents'),
    };
  } catch (error) {
    console.warn(
      '[currents] gagal mengambil berita:',
      error instanceof Error ? error.message : 'unknown error',
    );
    blockProvider('currents', PROVIDER_RETRY);
    return { status: 'error' };
  }
}

/** MediaStack tidak punya kategori politik/world; `hukum` memakai kata kunci. */
const MEDIASTACK_CATEGORY: Record<CategorySlug, string | null> = {
  nasional: 'general',
  internasional: 'general',
  ekonomi: 'business',
  olahraga: 'sports',
  teknologi: 'technology',
  hiburan: 'entertainment',
  'gaya-hidup': 'health',
  hukum: null,
};

interface MediaStackRawArticle {
  title?: string | null;
  description?: string | null;
  url?: string | null;
  image?: string | null;
  published_at?: string | null;
  author?: string | null;
  source?: string | null;
}

function fromMediaStack(raw: MediaStackRawArticle): RawArticle {
  return {
    title: raw.title,
    description: raw.description,
    url: raw.url,
    image: raw.image,
    publishedAt: raw.published_at,
    sourceName: raw.source ?? raw.author,
    authorName: raw.author,
  };
}

async function fetchMediaStackFeed(
  request: FeedRequest,
  category: CategorySlug,
): Promise<FallbackOutcome> {
  const key = process.env.MEDIASTACK_API_KEY?.trim();
  if (!key || isProviderBlocked('mediastack')) {
    return { status: 'unavailable' };
  }

  const url = new URL(MEDIASTACK_API);
  url.searchParams.set('access_key', key);
  url.searchParams.set('languages', 'id');
  url.searchParams.set('limit', String(MAX_ARTICLES));
  url.searchParams.set('sort', 'published_desc');

  const mapped = MEDIASTACK_CATEGORY[category];
  if (mapped) url.searchParams.set('categories', mapped);
  if (category === 'nasional') url.searchParams.set('countries', 'id');
  if (request.q) url.searchParams.set('keywords', request.q);
  else if (category === 'hukum') url.searchParams.set('keywords', 'hukum');

  try {
    const response = await fetch(url.toString(), {
      next: { revalidate: NEWS_REVALIDATE },
      headers: { accept: 'application/json' },
    });

    if (!response.ok) {
      const quota =
        response.status === 429 ||
        response.status === 401 ||
        response.status === 403;
      console.warn(
        `[mediastack] HTTP ${response.status} — sumber cadangan dilewati`,
      );
      blockProvider(
        'mediastack',
        quota ? PROVIDER_COOLDOWN : PROVIDER_RETRY,
      );
      return { status: 'error' };
    }

    const payload = (await response.json()) as {
      data?: MediaStackRawArticle[];
      error?: { message?: string };
    };

    if (!Array.isArray(payload.data)) {
      console.warn(
        `[mediastack] ${payload.error?.message ?? 'respons tidak dikenali'}`,
      );
      blockProvider('mediastack', PROVIDER_RETRY);
      return { status: 'error' };
    }

    return {
      status: 'ok',
      articles: mapArticles(
        payload.data.map(fromMediaStack),
        category,
        'mediastack',
      ),
    };
  } catch (error) {
    console.warn(
      '[mediastack] gagal mengambil berita:',
      error instanceof Error ? error.message : 'unknown error',
    );
    blockProvider('mediastack', PROVIDER_RETRY);
    return { status: 'error' };
  }
}

const FALLBACK_PROVIDERS: ((
  request: FeedRequest,
  category: CategorySlug,
) => Promise<FallbackOutcome>)[] = [fetchCurrentsFeed, fetchMediaStackFeed];

/** Coba penyedia cadangan berurutan; hasil pertama yang berisi artikel menang. */
async function requestFallback(
  request: FeedRequest,
  category: CategorySlug,
): Promise<Article[]> {
  for (const provider of FALLBACK_PROVIDERS) {
    const outcome = await provider(request, category);
    if (outcome.status === 'ok' && outcome.articles.length > 0) {
      return outcome.articles;
    }
  }

  return [];
}

/**
 * Ambil isi halaman sumber untuk artikel daftar. Tanpa langkah ini artikel
 * RSS hanya membawa teaser sehingga tidak bisa dibedakan dari ringkasan
 * satu kalimat. Enrichment dibatasi global agar banyak feed yang dirender
 * bersamaan tidak membanjiri situs sumber.
 */
const LIST_ENRICH_CONCURRENCY = 8;
let activeEnrichments = 0;
/** Maksimum kandidat yang diperkaya per feed agar tidak memicu puluhan fetch. */
const MAX_ENRICH_SCAN = 6;
const enrichmentQueue: (() => void)[] = [];

async function withEnrichmentSlot<T>(work: () => Promise<T>): Promise<T> {
  if (activeEnrichments >= LIST_ENRICH_CONCURRENCY) {
    await new Promise<void>((resolve) => enrichmentQueue.push(resolve));
  }

  activeEnrichments += 1;

  try {
    return await work();
  } finally {
    activeEnrichments -= 1;
    enrichmentQueue.shift()?.();
  }
}

/**
 * Ambil isi halaman sumber sampai cukup artikel berisi utuh terkumpul.
 * Kandidat dipindai berurutan dan berhenti setelah `limit` artikel lolos,
 * sehingga feed yang penuh teaser tidak memicu puluhan request.
 */
async function enrichListing(
  articles: Article[],
  limit: number,
): Promise<Article[]> {
  const full: { index: number; article: Article }[] = [];
  let next = 0;

  const worker = async (): Promise<void> => {
    while (next < articles.length && next < MAX_ENRICH_SCAN && full.length < limit) {
      const index = next;
      next += 1;

      const article = articles[index];
      if (!article) continue;

      const enriched = await withEnrichmentSlot(() =>
        enrichArticleWithFullText(article),
      );

      rememberArticle(enriched);

      if (hasFullStory(enriched)) {
        full.push({ index, article: enriched });
      }
    }
  };

  await Promise.all(
    Array.from(
      { length: Math.min(LIST_ENRICH_CONCURRENCY, articles.length) },
      () => worker(),
    ),
  );

  return full.sort((a, b) => a.index - b.index).map((entry) => entry.article);
}

async function computeFeed(
  request: FeedRequest,
): Promise<NewsFeedResult> {
  const empty: NewsFeedResult = { articles: [], nextPage: null };
  const target = resolveTarget(request);
  const cacheKey = memoKey(target, request);
  const category: CategorySlug = request.category ?? 'nasional';
  const lang = request.lang ?? 'id';

  const remember = (value: NewsFeedResult, ttl: number): NewsFeedResult => {
    feedMemo.set(cacheKey, { expiresAt: Date.now() + ttl, value });
    return value;
  };

  const finish = async (articles: Article[]): Promise<NewsFeedResult> => {
    // Ambil isi penuh (Antara/CNN/Detik) lebih dulu agar artikel yang hanya
    // berisi teaser satu kalimat bisa dibuang, bukan ditampilkan.
    const full = await enrichListing(articles, MAX_ARTICLES);
    // `full`/`hasReadableStory` sudah menjamin isi layak; cukup cek rute.
    const selected = (
      full.length > 0 ? full : articles.filter(hasReadableStory)
    ).filter(hasValidArticleRoute);

    const dropped = articles.length - selected.length;
    if (dropped > 0) {
      console.warn(
        `[news] ${cacheKey}: ${dropped} artikel dibuang karena isi berita tidak lengkap`,
      );
    }

    const result: NewsFeedResult = {
      articles: await localizeArticles(selected, lang),
      nextPage: null,
    };

    // Hasil kosong tidak di-cache agar requestFeed bisa mencoba sumber lain.
    return result.articles.length > 0 ? remember(result, MEMO_TTL) : result;
  };


  // Pencarian: NewsAPI.org didahulukan, lalu RSS, lalu GNews. Hasil NYT
  // digabung di setiap tahap agar berita internasional ikut tampil.
  if (request.q) {
    const [nytArticles, newsApi] = await Promise.all([
      requestNytSearch(request.q),
      requestNewsApi(request, category),
    ]);
    const merge = (articles: Article[]): Article[] =>
      sortByDate(dedupe([...articles, ...nytArticles])).slice(
        0,
        MAX_CANDIDATES,
      );

    const attempt = async (articles: Article[]): Promise<NewsFeedResult | null> => {
      if (articles.length === 0) return null;
      const result = await finish(merge(articles));
      return result.articles.length > 0 ? result : null;
    };

    if (!newsApi.needsFallback) {
      const result = await attempt(newsApi.articles);
      if (result) return result;
    }

    const rssResult = await attempt(await requestRss(request));
    if (rssResult) return rssResult;

    const gnews = await requestGNews(target, request, category);
    if (!gnews.needsFallback) {
      const result = await attempt(gnews.articles);
      if (result) return result;
    }

    const result = await attempt(await requestFallback(request, category));
    if (result) return result;

    return remember(empty, FAILURE_TTL);
  }

  // Kategori & gabungan: RSS tetap utama. Berita NYT digabung untuk
  // Internasional (dan beranda). Kategori lain tidak berubah.
  const includeNyt = category === 'internasional' || !request.category;
  const includeCurrents = category === 'internasional';
  const [rssArticles, nytWorld, currents] = await Promise.all([
    requestRss(request),
    includeNyt ? requestNytWorld() : Promise.resolve<Article[]>([]),
    includeCurrents
      ? fetchCurrentsFeed(request, category)
      : Promise.resolve<FallbackOutcome>({ status: 'unavailable' }),
  ]);

  const currentsArticles = currents.status === 'ok' ? currents.articles : [];
  let merged: Article[];

  if (includeCurrents) {
    // Internasional: Currents API (`world`) mengisi separuh slot, RSS/NYT
    // separuh lainnya. Dengan begitu berita dunia dari API benar-benar tampil,
    // kategori tidak didominasi satu sumber, dan tetap urut terbaru.
    const apiSlots = Math.ceil(MAX_ARTICLES / 2);
    const baseArticles = sortByDate(
      dedupe([...rssArticles, ...nytWorld]),
    ).slice(0, MAX_ARTICLES - apiSlots);
    const apiArticles = sortByDate(dedupe(currentsArticles)).slice(
      0,
      apiSlots,
    );

    merged = sortByDate(dedupe([...baseArticles, ...apiArticles])).slice(
      0,
      MAX_ARTICLES,
    );
  } else {
    merged = sortByDate(dedupe([...rssArticles, ...nytWorld])).slice(
      0,
      MAX_CANDIDATES,
    );
  }

  if (merged.length > 0) {
    const result = await finish(merged);
    if (result.articles.length > 0) return result;
  }

  console.warn(
    `[rss] tidak ada artikel untuk ${cacheKey}; fallback ke API ber-key`,
  );

  const gnews = await requestGNews(target, request, category);
  if (!gnews.needsFallback) {
    const result = await finish(gnews.articles);
    if (result.articles.length > 0) return result;
  }

  const newsApi = await requestNewsApi(request, category);
  if (!newsApi.needsFallback) {
    const result = await finish(newsApi.articles);
    if (result.articles.length > 0) return result;
  }

  const articles = await requestFallback(request, category);
  if (articles.length > 0) {
    const result = await finish(articles);
    if (result.articles.length > 0) return result;
  }

  return remember(empty, FAILURE_TTL);
}

/** Feed bebas: filter kategori portal atau kata kunci pencarian. */
export async function getNewsFeed(
  options: { category?: CategorySlug; q?: string; lang?: string } = {},
): Promise<NewsFeedResult> {
  return requestFeed({
    category: options.category,
    q: options.q?.trim() || undefined,
    lang: options.lang,
  });
}

/** Sepuluh berita terbaru untuk satu kategori portal. */
export async function getCategoryFeed(
  category: CategorySlug,
  lang?: string,
): Promise<Article[]> {
  const { articles } = await requestFeed({ category, lang });
  return articles;
}

/** Deduplikasi berdasarkan URL dan judul yang sudah dinormalisasi. */
function dedupe(articles: Article[]): Article[] {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();

  return articles.filter((article) => {
    const urlKey = (article.sourceUrl ?? '').trim().toLowerCase();
    const titleKey = normalizeForSearch(article.title)
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

    if (urlKey && seenUrls.has(urlKey)) return false;
    if (titleKey && seenTitles.has(titleKey)) return false;

    if (urlKey) seenUrls.add(urlKey);
    if (titleKey) seenTitles.add(titleKey);

    return true;
  });
}

function sortByDate(articles: Article[]): Article[] {
  return [...articles].sort(
    (a, b) =>
      new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );
}

/** Seluruh kategori digabung, urut terbaru, tanpa duplikat. */
export async function getAllNewsArticles(lang?: string): Promise<Article[]> {
  const slugs = Object.keys(CATEGORY_FEED) as CategorySlug[];
  const feeds = await Promise.all(
    slugs.map((slug) =>
      getCategoryFeed(slug, lang).catch(() => [] as Article[]),
    ),
  );

  return sortByDate(dedupe(feeds.flat()));
}

/** Berita populer dari NYT Most Popular (jalur eksternal terpisah). */
export async function getNytMostPopularArticles(): Promise<Article[]> {
  try {
    return await requestNytMostPopular();
  } catch (error) {
    console.warn(
      '[news] NYT Most Popular gagal:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return [];
  }
}

/** Kata kunci pencarian dari slug `<judul>-<8 hex>`. */
function titleFromSlug(slug: string): string {
  return slug
    .replace(EXTERNAL_SLUG_PATTERN, '')
    .replace(/-/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 12)
    .join(' ');
}

/* ------------------------------------------------------------------------- *
 * Isi penuh halaman detail
 *
 * Hanya Antara, CNN Indonesia, Detik, dan Sindonews (sumber berita dunia
 * dari Currents API) yang diizinkan. Halaman sumber diambil sekali per URL
 * (cache 6 jam), lalu paragrafnya diekstrak. Bila gagal, artikel tetap
 * memakai ringkasan asli — tidak ada isi yang dikarang. Tempo sengaja tidak
 * diambil karena halaman artikelnya menolak akses (403).
 * ------------------------------------------------------------------------- */

const FULLTEXT_CACHE_TTL = 6 * 60 * 60_000;
const FULLTEXT_FAILURE_TTL = 15 * 60_000;
const FULLTEXT_MAX_PARAGRAPHS = 30;
const FULLTEXT_MAX_CHARS = 18_000;
const FULLTEXT_MIN_CHARS = 300;
/** Timeout singkat untuk fetch fulltext (ms) — hindari stuck di SSR. */
const FULLTEXT_TIMEOUT_MS = 2500;

type FullTextSource = 'antara' | 'cnn' | 'detik' | 'sindonews';

const PAGE_HEADERS = {
  accept: 'text/html,application/xhtml+xml',
  'user-agent': RSS_HEADERS['user-agent'],
};

interface FullTextData {
  content: ArticleContent[];
  authorName?: string;
}

function fullTextSource(url: string): FullTextSource | null {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');

    if (host === 'antaranews.com' || host.endsWith('.antaranews.com')) {
      return 'antara';
    }
    if (host === 'cnnindonesia.com' || host.endsWith('.cnnindonesia.com')) {
      return 'cnn';
    }
    if (host === 'detik.com' || host.endsWith('.detik.com')) {
      return 'detik';
    }
    if (host === 'sindonews.com' || host.endsWith('.sindonews.com')) {
      return 'sindonews';
    }
  } catch {
    return null;
  }

  return null;
}

/** Ambil isi `<div>` yang cocok, termasuk seluruh div bersarang di dalamnya. */
function findDivHtml(
  html: string,
  matches: (openingTag: string) => boolean,
): string | null {
  const openingPattern = /<div\b[^>]*>/gi;

  for (const match of html.matchAll(openingPattern)) {
    const openingTag = match[0];
    if (!matches(openingTag)) continue;

    const start = (match.index ?? 0) + openingTag.length;
    const depthPattern = /<\/?div\b[^>]*>/gi;
    depthPattern.lastIndex = start;

    let depth = 1;
    let nested: RegExpExecArray | null;

    while ((nested = depthPattern.exec(html)) !== null) {
      if (/^<\/div/i.test(nested[0])) {
        depth -= 1;
        if (depth === 0) return html.slice(start, nested.index);
      } else {
        depth += 1;
      }
    }
  }

  return null;
}

function extractBodyHtml(
  html: string,
  source: FullTextSource,
): string | null {
  if (source === 'antara') {
    return findDivHtml(html, (tag) =>
      /class=["'][^"']*wrap__article-detail-content[^"']*["']/i.test(tag),
    );
  }

  if (source === 'cnn') {
    return (
      findDivHtml(html, (tag) =>
        /\bid=["']article-content-body["']/i.test(tag),
      ) ??
      findDivHtml(html, (tag) =>
        /class=["'][^"']*detail__body-text[^"']*["']/i.test(tag),
      )
    );
  }

  if (source === 'sindonews') {
    return findDivHtml(html, (tag) =>
      /id=["']detail-desc["']/i.test(tag),
    );
  }

  return (
    findDivHtml(html, (tag) =>
      /class=["'][^"']*detail__body-text[^"']*["']/i.test(tag),
    ) ??
    findDivHtml(html, (tag) =>
      /class=["'][^"']*itp_bodycontent[^"']*["']/i.test(tag),
    )
  );
}

const BOILERPLATE_PARAGRAPH_PATTERNS = [
  /^baca juga\b/i,
  /^simak juga\b/i,
  /^baca berita\b/i,
  /^berita terkait\b/i,
  /^artikel terkait\b/i,
  /^rekomendasi\b/i,
  /^ikuti\b/i,
  /^editor\s*:/i,
  /^penulis\s*:/i,
  /^tags?\s*:/i,
  /^foto\s*:/i,
  /^ilustrasi\s*:/i,
  /^antarafoto\b/i,
  /^scroll to\b/i,
  /^advertisement\b/i,
  /^iklan\b/i,
  /^share\b/i,
  /^bagikan\b/i,
  /^copyright\b/i,
  /^hak cipta\b/i,
  /^download\b/i,
  /^baca selengkapnya\b/i,
  /^simak video\b/i,
  /^video terkait\b/i,
];

function paragraphsFromHtml(html: string): string[] {
  const paragraphs: string[] = [];
  const seen = new Set<string>();

  const add = (value: string): void => {
    const text = cleanText(stripAntaraBoilerplate(cleanText(value)));
    if (text.length < 40) return;
    if (
      BOILERPLATE_PARAGRAPH_PATTERNS.some((pattern) => pattern.test(text))
    ) {
      return;
    }
    if (hasGamblingSignal(text)) return;

    const key = normalizeForSearch(text)
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (!key || seen.has(key)) return;

    seen.add(key);
    paragraphs.push(text);
  };

  for (const match of html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    add(htmlToText(match[1] ?? ''));
  }

  if (paragraphs.length === 0) {
    for (const part of htmlToText(html).split(/\n+/)) add(part);
  }

  return paragraphs;
}

const GENERIC_AUTHOR_NAMES = new Set([
  'antaranews.com',
  'antara news',
  'cnn indonesia',
  'cnn indonesia tv',
  'detikcom',
  'detik.com',
  'redaksi',
  'editor',
  'admin',
  'administrator',
]);

function cleanAuthorName(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const text = cleanText(value);
  if (!text || text.length > 80) return null;
  if (/^https?:\/\//i.test(text)) return null;
  if (GENERIC_AUTHOR_NAMES.has(text.toLowerCase())) return null;

  return text;
}

/** Penulis asli dari JSON-LD atau meta halaman; null bila hanya nama penerbit. */
function extractAuthorName(html: string): string | null {
  const scripts = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );

  for (const script of scripts) {
    try {
      const parsed = JSON.parse(script[1] ?? '') as unknown;
      const graph =
        parsed && typeof parsed === 'object' && '@graph' in parsed
          ? (parsed as { '@graph'?: unknown })['@graph']
          : undefined;
      const nodes = Array.isArray(parsed)
        ? parsed
        : Array.isArray(graph)
          ? graph
          : [parsed];

      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;

        const record = node as Record<string, unknown>;
        const type = record['@type'];
        const isArticle = Array.isArray(type)
          ? type.some(
              (item) => typeof item === 'string' && /article/i.test(item),
            )
          : typeof type === 'string' && /article/i.test(type);

        if (!isArticle) continue;

        const author = record.author;
        const first = Array.isArray(author) ? author[0] : author;
        const candidate =
          typeof first === 'string'
            ? cleanAuthorName(first)
            : first && typeof first === 'object'
              ? cleanAuthorName((first as Record<string, unknown>).name)
              : null;

        if (candidate) return candidate;
      }
    } catch {
      // JSON-LD tidak valid; lanjut ke meta author.
    }
  }

  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    if (
      !/(?:name|property)=["'](?:author|article:author)["']/i.test(tag)
    ) {
      continue;
    }

    const candidate = cleanAuthorName(
      tag.match(/content=["']([^"']*)["']/i)?.[1],
    );
    if (candidate) return candidate;
  }

  return null;
}

async function fetchFullTextData(
  url: string,
  source: FullTextSource,
): Promise<FullTextData | null> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FULLTEXT_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        next: { revalidate: NEWS_REVALIDATE },
        headers: PAGE_HEADERS,
        signal: controller.signal,
      });

      if (!response.ok) {
        console.warn(`[fulltext] HTTP ${response.status} untuk ${url}`);
        return null;
      }

      const html = await response.text();
      const bodyHtml = extractBodyHtml(html, source);
      if (!bodyHtml) return null;

      const paragraphs = paragraphsFromHtml(bodyHtml);
      if (paragraphs.length === 0) return null;

      const content: ArticleContent[] = [];
      let totalChars = 0;

      for (const paragraph of paragraphs) {
        if (content.length >= FULLTEXT_MAX_PARAGRAPHS) break;
        if (totalChars + paragraph.length > FULLTEXT_MAX_CHARS) break;

        content.push({ type: 'paragraph', text: paragraph });
        totalChars += paragraph.length;
      }

      if (totalChars < FULLTEXT_MIN_CHARS) return null;

      return {
        content,
        authorName: extractAuthorName(html) ?? undefined,
      };
    } catch (error) {
      // Log ringkas: timeout/abort tidak perlu dump stack trace
      const msg = error instanceof Error ? error.message : 'unknown error';
      const lower = msg.toLowerCase();
      const isTimeout = lower.includes('timeout') || lower.includes('aborted') || lower.includes('terminated');
      if (!isTimeout) {
        console.warn(`[fulltext] gagal mengambil ${url}: ${msg}`);
      }
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  } catch {
    // Outer try-catch for any unexpected errors
    return null;
  }
}

const fullTextMemo = new Map<
  string,
  { expiresAt: number; promise: Promise<FullTextData | null> }
>();

function getFullTextData(
  url: string,
  source: FullTextSource,
): Promise<FullTextData | null> {
  const cached = fullTextMemo.get(url);
  if (cached && cached.expiresAt > Date.now()) return cached.promise;

  const promise = fetchFullTextData(url, source);
  const entry = { expiresAt: Date.now() + FULLTEXT_CACHE_TTL, promise };
  fullTextMemo.set(url, entry);

  void promise.then((data) => {
    if (!data) entry.expiresAt = Date.now() + FULLTEXT_FAILURE_TTL;
  });

  if (fullTextMemo.size > 200) {
    const oldest = fullTextMemo.keys().next().value;
    if (oldest) fullTextMemo.delete(oldest);
  }

  return promise;
}

async function enrichArticleWithFullText(article: Article): Promise<Article> {
  const sourceUrl = article.sourceUrl?.trim();
  if (!sourceUrl) return article;

  const source = fullTextSource(sourceUrl);
  if (!source) return article;

  const data = await getFullTextData(sourceUrl, source);
  if (!data) return article;

  const existingChars = article.content
    .map((block) => block.text ?? '')
    .join(' ').length;
  const bodyChars = data.content
    .map((block) => block.text ?? '')
    .join(' ').length;

  if (bodyChars < FULLTEXT_MIN_CHARS || bodyChars <= existingChars) {
    return article;
  }

  const excerpt =
    article.excerpt || (data.content[0]?.text ?? '').slice(0, 240);
  const excerptKey = normalizeForSearch(excerpt).slice(0, 80);
  const content = data.content.filter((block) => {
    const text = normalizeForSearch(block.text ?? '');
    return !excerptKey || !text.startsWith(excerptKey);
  });

  if (content.length === 0) return article;

  return {
    ...article,
    excerpt,
    content,
    author: data.authorName
      ? { ...article.author, name: data.authorName }
      : article.author,
    readTime: estimateReadTime(content, excerpt),
  };
}

/**
 * Detail artikel eksternal.
 *
 * Feed kategori yang sudah ter-cache dicari lebih dulu (tanpa request baru,
 * kategori tetap akurat). Bila belum ada, judul dari slug dipakai sebagai
 * kata kunci pencarian — satu request, tanpa mengarang isi berita.
 *
 * Untuk Antara, CNN Indonesia, dan Detik, isi halaman sumber diambil sekali
 * dan di-cache; bila gagal, ringkasan asli tetap dipakai.
 */
/**
 * Halaman detail: isi diperkaya dari halaman sumber, lalu hanya artikel yang
 * punya badan berita layak yang ditampilkan. Ringkasan satu kalimat → 404,
 * sama seperti penyaringan di daftar.
 */
async function finalizeArticleForDetail(
  article: Article,
  lang: string,
  enrich = true,
): Promise<Article | null> {
  const enriched = enrich ? await enrichArticleWithFullText(article) : article;
  if (!isRoutableArticle(enriched)) return null;

  rememberArticle(enriched);
  return localizeArticleForDetail(enriched, lang);
}

/**
 * Cari artikel berdasarkan slug langsung pada kandidat mentah penyedia.
 *
 * Jalur `requestFeed` menyaring hasil dengan aturan tampilan (hanya berita
 * berisi utuh, urut tanggal, dipotong `MAX_CANDIDATES`), sehingga artikel yang
 * tadi tampil di kartu bisa terbuang dari hasil pencarian walau penyedia masih
 * menyimpannya. Helper ini mencocokkan slug persis tanpa penyaringan tersebut.
 */
async function findNewsArticleBySlug(
  slug: string,
  lang: string,
): Promise<Article | null> {
  const title = titleFromSlug(slug);
  if (!title) return null;

  const words = title.split(/\s+/);
  const queries = words.length > 6 ? [title, words.slice(0, 6).join(' ')] : [title];

  for (const q of queries) {
    const request: FeedRequest = { q, sortby: 'relevance', lang };
    const target = resolveTarget(request);
    const category: CategorySlug = 'nasional';

    const [rss, nyt, newsApi] = await Promise.all([
      requestRss(request),
      requestNytSearch(q),
      requestNewsApi(request, category),
    ]);

    const candidates = [...rss, ...nyt];
    if (!newsApi.needsFallback) candidates.push(...newsApi.articles);

    const fromCandidates = candidates.find((article) => article.slug === slug);
    if (fromCandidates) return fromCandidates;

    const gnews = await requestGNews(target, request, category);
    if (!gnews.needsFallback) {
      const found = gnews.articles.find((article) => article.slug === slug);
      if (found) return found;
    }

    const currents = await fetchCurrentsFeed(request, category);
    if (currents.status === 'ok') {
      const found = currents.articles.find((article) => article.slug === slug);
      if (found) return found;
    }

    const mediastack = await fetchMediaStackFeed(request, category);
    if (mediastack.status === 'ok') {
      const found = mediastack.articles.find((article) => article.slug === slug);
      if (found) return found;
    }
  }

  return null;
}

export async function getNewsArticleBySlug(
  slug: string,
  lang = 'id',
  options: { enrich?: boolean } = {},
): Promise<Article | null> {
  if (!isValidArticleSlug(slug) || !isNewsArticleSlug(slug)) return null;

  const { enrich = true } = options;

  // Artikel yang baru dirender di beranda/kartu selalu ditemukan lebih dulu,
  // sehingga klik kartu tidak berakhir 404 saat feed sudah berganti.
  const remembered = cachedArticleBySlug(slug);
  if (remembered) {
    return finalizeArticleForDetail(remembered, lang, enrich);
  }

  const pool = await getAllNewsArticles(lang).catch(() => []);
  const cached = pool.find((article) => article.slug === slug);
  if (cached) {
    return finalizeArticleForDetail(cached, lang, enrich);
  }

  const found = await findNewsArticleBySlug(slug, lang);
  return found ? finalizeArticleForDetail(found, lang, enrich) : null;
}

/** Halaman detail menerjemahkan lebih banyak paragraf daripada kartu feed. */
async function localizeArticleForDetail(
  article: Article,
  lang: string,
): Promise<Article> {
  const [localized] = await localizeArticles(
    [article],
    lang,
    ARTICLE_TRANSLATED_BLOCKS,
  );

  return localized ?? article;
}



/**
 * Stale-while-revalidate wrapper around computeFeed.
 *
 * An expired cached feed is served immediately while a single background
 * refresh recomputes it, so SSR never blocks on a cache miss (LCP-friendly).
 */
const refreshingFeeds = new Set<string>();

/**
 * Satu komputasi per key. Beranda, sidebar, mega menu, dan indeks pencarian
 * meminta feed yang sama pada render yang sama; tanpa ini feed dihitung
 * beberapa kali sekaligus dan hasilnya berebut slot enrichment.
 */
const inflightFeeds = new Map<string, Promise<NewsFeedResult>>();

async function requestFeed(
  request: FeedRequest,
): Promise<NewsFeedResult> {
  const target = resolveTarget(request);
  const cacheKey = memoKey(target, request);

  const cached = feedMemo.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  if (
    cached &&
    cached.value.articles.length > 0 &&
    !refreshingFeeds.has(cacheKey)
  ) {
    refreshingFeeds.add(cacheKey);
    void (async () => {
      try {
        await computeFeed(request);
      } finally {
        refreshingFeeds.delete(cacheKey);
      }
    })();
    return cached.value;
  }

  const running = inflightFeeds.get(cacheKey);
  if (running) return running;

  const pending = computeFeed(request).finally(() => {
    inflightFeeds.delete(cacheKey);
  });

  inflightFeeds.set(cacheKey, pending);

  return pending;
}
