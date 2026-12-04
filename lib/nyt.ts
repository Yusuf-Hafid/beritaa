/**
 * Klien The New York Times.
 *
 * Hanya dipakai untuk berita INTERNASIONAL: Top Stories bagian `world`
 * (feed kategori) dan Article Search (pencarian). Key dibaca dari
 * `NYT_API_KEY` di server; nilai key tidak pernah dikirim ke browser maupun
 * ditulis ke log.
 *
 * NYT API tidak menyediakan badan artikel penuh — yang tersedia hanya
 * `abstract` dan `lead_paragraph`. Karena itu artikel NYT disimpan apa adanya
 * dengan ringkasan resmi, tanpa isi karangan.
 */

const NYT_API = 'https://api.nytimes.com/svc';
const CACHE_TTL = 10 * 60_000;
const FAILURE_TTL = 5 * 60_000;

export interface NytRawArticle {
  title: string;
  abstract: string;
  leadParagraph: string;
  url: string;
  image: string | null;
  publishedAt: string;
  byline: string;
  section: string;
}

interface NytMultimedia {
  url?: string;
  format?: string;
  width?: number;
  height?: number;
}

interface NytTopStory {
  title?: string;
  abstract?: string;
  url?: string;
  published_date?: string;
  byline?: string;
  section?: string;
  multimedia?: NytMultimedia[] | null;
}

interface NytSearchDoc {
  headline?: { main?: string };
  abstract?: string;
  lead_paragraph?: string;
  web_url?: string;
  pub_date?: string;
  byline?: { original?: string };
  section_name?: string;
  multimedia?: NytMultimedia[] | null;
}

interface MemoEntry {
  expiresAt: number;
  promise: Promise<NytRawArticle[]>;
}

const memo = new Map<string, MemoEntry>();
const blockedUntil = new Map<string, number>();

function apiKey(): string | null {
  const key = process.env.NYT_API_KEY?.trim();
  return key ? key : null;
}

function isBlocked(): boolean {
  return (blockedUntil.get('nyt') ?? 0) > Date.now();
}

function block(): void {
  blockedUntil.set('nyt', Date.now() + FAILURE_TTL);
}

/** URL gambar NYT kadang relatif terhadap nytimes.com. */
function imageUrl(
  multimedia: NytMultimedia[] | null | undefined,
): string | null {
  if (!Array.isArray(multimedia) || multimedia.length === 0) return null;

  const preferred = ['superJumbo', 'threeByTwoSmallAt2X', 'large', 'xlarge'];

  for (const format of preferred) {
    const match = multimedia.find((item) => item.format === format && item.url);
    if (match?.url) return absoluteImage(match.url);
  }

  const first = multimedia.find((item) => item.url);
  return first?.url ? absoluteImage(first.url) : null;
}

function absoluteImage(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith('//')) return `https:${url}`;

  return `https://www.nytimes.com/${url.replace(/^\//, '')}`;
}

function text(value?: string | null): string {
  return typeof value === 'string' ? value.trim() : '';
}

function date(value?: string | null): string {
  const raw = text(value);
  if (!raw) return '';

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

function memoKey(path: string, params: Record<string, string>): string {
  return `${path}|${JSON.stringify(params)}`;
}

async function request(
  path: string,
  params: Record<string, string>,
): Promise<string | null> {
  const key = apiKey();
  if (!key || isBlocked()) return null;

  const url = new URL(`${NYT_API}${path}`);
  for (const [name, value] of Object.entries(params)) {
    url.searchParams.set(name, value);
  }
  url.searchParams.set('api-key', key);

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(9_000),
      next: { revalidate: 600 },
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'unknown error';
    console.warn(`[nyt] gagal mengambil ${path}: ${msg}`);
    block();
    return null;
  }

  if (!response.ok) {
    const reason =
      response.status === 401 || response.status === 403
        ? 'API key NYT ditolak'
        : response.status === 429
          ? 'kuota NYT tercapai'
          : `HTTP ${response.status}`;
    console.warn(`[nyt] ${reason} untuk ${path}`);

    if (
      response.status === 401 ||
      response.status === 403 ||
      response.status === 429
    ) {
      block();
    }

    return null;
  }

  return response.text();
}

function cached(
  key: string,
  load: () => Promise<NytRawArticle[]>,
): Promise<NytRawArticle[]> {
  const existing = memo.get(key);
  if (existing && existing.expiresAt > Date.now()) return existing.promise;

  const promise = load();
  const entry: MemoEntry = { expiresAt: Date.now() + CACHE_TTL, promise };
  memo.set(key, entry);

  void promise.then(
    (articles) => {
      if (articles.length === 0) entry.expiresAt = Date.now() + FAILURE_TTL;
    },
    () => {
      entry.expiresAt = Date.now() + FAILURE_TTL;
    },
  );

  return promise;
}

function parseTopStories(body: string): NytRawArticle[] {
  let payload: { status?: string; results?: NytTopStory[] };
  try {
    payload = JSON.parse(body) as { status?: string; results?: NytTopStory[] };
  } catch {
    return [];
  }

  if (!Array.isArray(payload.results)) return [];

  return payload.results
    .map((story) => ({
      title: text(story.title),
      abstract: text(story.abstract),
      leadParagraph: '',
      url: text(story.url),
      image: imageUrl(story.multimedia),
      publishedAt: date(story.published_date),
      byline: text(story.byline).replace(/^By\s+/i, ''),
      section: text(story.section),
    }))
    .filter((story) => story.title && story.url && story.publishedAt);
}

function parseSearch(body: string): NytRawArticle[] {
  let payload: { response?: { docs?: NytSearchDoc[] } };
  try {
    payload = JSON.parse(body) as { response?: { docs?: NytSearchDoc[] } };
  } catch {
    return [];
  }

  const docs = payload.response?.docs;
  if (!Array.isArray(docs)) return [];

  return docs
    .map((doc) => ({
      title: text(doc.headline?.main),
      abstract: text(doc.abstract),
      leadParagraph: text(doc.lead_paragraph),
      url: text(doc.web_url),
      image: imageUrl(doc.multimedia),
      publishedAt: date(doc.pub_date),
      byline: text(doc.byline?.original).replace(/^By\s+/i, ''),
      section: text(doc.section_name),
    }))
    .filter((doc) => doc.title && doc.url && doc.publishedAt);
}

/** Top Stories satu bagian (mis. `world`) — dipakai feed Internasional. */
export function fetchNytTopStories(
  section = 'world',
): Promise<NytRawArticle[]> {
  const params: Record<string, string> = {};
  const key = memoKey(`/topstories/v2/${section}.json`, params);

  return cached(key, async () => {
    const body = await request(`/topstories/v2/${section}.json`, params);
    if (!body) return [];

    return parseTopStories(body);
  });
}

/** Article Search — dipakai saat pengguna mencari kata kunci. */
export function fetchNytSearch(query: string): Promise<NytRawArticle[]> {
  const q = query.trim();
  if (!q) return Promise.resolve([]);

  const params: Record<string, string> = { q, sort: 'newest', page: '0' };
  const key = memoKey('/search/v2/articlesearch.json', params);

  return cached(key, async () => {
    const body = await request('/search/v2/articlesearch.json', params);
    if (!body) return [];

    return parseSearch(body);
  });
}

/** URL gambar NYT Most Popular: ambil metadata terbesar dari media. */
function mostPopularImage(media: unknown): string | null {
  if (!Array.isArray(media) || media.length === 0) return null;

  const first = media[0] as { 'media-metadata'?: NytMultimedia[] } | null;
  const metadata = Array.isArray(first?.['media-metadata'])
    ? first!['media-metadata']!
    : [];

  let best: NytMultimedia | null = null;
  for (const item of metadata) {
    if (!item?.url) continue;
    if (!best || (item.width ?? 0) > (best.width ?? 0)) best = item;
  }

  return best?.url ? absoluteImage(best.url) : null;
}

function parseMostPopular(body: string): NytRawArticle[] {
  let payload: { results?: unknown[] };
  try {
    payload = JSON.parse(body) as { results?: unknown[] };
  } catch {
    return [];
  }

  if (!Array.isArray(payload.results)) return [];

  return payload.results
    .map((story) => {
      const item = (story ?? {}) as Record<string, unknown>;

      return {
        title: text(item.title as string | null),
        abstract: text(item.abstract as string | null),
        leadParagraph: '',
        url: text(item.url as string | null),
        image: mostPopularImage(item.media),
        publishedAt: date(item.published_date as string | null),
        byline: text(item.byline as string | null).replace(/^By\s+/i, ''),
        section: text(item.section as string | null),
      };
    })
    .filter((story) => story.title && story.url && story.publishedAt);
}

/** Most Popular (most viewed) - sumber berita populer yang berbeda dari Top Stories. */
export function fetchNytMostPopular(
  period: '1' | '7' | '30' = '7',
): Promise<NytRawArticle[]> {
  const path = `/mostpopular/v2/viewed/${period}.json`;
  const params: Record<string, string> = {};
  const key = memoKey(path, params);

  return cached(key, async () => {
    const body = await request(path, params);
    if (!body) return [];

    return parseMostPopular(body);
  });
}
