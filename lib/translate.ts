/**
 * Penerjemah teks untuk konten berita lintas bahasa.
 *
 * Portal menyajikan berita dari beberapa bahasa (mis. NYT berbahasa Inggris)
 * dan pengguna bisa memilih bahasa tampilan. Teks diterjemahkan di server lalu
 * di-cache, sehingga satu judul/paragraf hanya diterjemahkan sekali.
 *
 * Bila layanan terjemahan menolak atau tidak terjangkau, teks ASLI
 * dikembalikan apa adanya — tidak ada judul atau isi yang dikarang.
 */

const GOOGLE_ENDPOINT = 'https://clients5.google.com/translate_a/t';
const MEMORY_ENDPOINT = 'https://api.mymemory.translated.net/get';

const CACHE_TTL = 12 * 60 * 60_000;
const FAILURE_TTL = 5 * 60_000;
const MAX_CACHE_ENTRIES = 4000;
const MAX_INFLIGHT_ENTRIES = 500;

/** Batas per request agar URL tetap wajar dan respons cepat. */
const GOOGLE_MAX_ITEMS = 6;
const GOOGLE_MAX_CHARS = 3500;
/** MyMemory menolak query panjang; hanya dipakai sebagai cadangan. */
const MEMORY_MAX_CHARS = 480;

interface CacheEntry {
  value: string;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const blockedUntil = new Map<string, number>();
const inflight = new Map<string, Promise<string>>();

function cacheKey(source: string, target: string, text: string): string {
  return `${source}|${target}|${text}`;
}

function readCache(key: string): string | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry.value;
}

function writeCache(key: string, value: string, ttl = CACHE_TTL): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttl });
}

function isBlocked(provider: string): boolean {
  return (blockedUntil.get(provider) ?? 0) > Date.now();
}

function blockProvider(provider: string, cooldown: number): void {
  blockedUntil.set(provider, Date.now() + cooldown);
}

/** Teks tanpa huruf (angka, emoji, tanda baca) tidak perlu diterjemahkan. */
function needsTranslation(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return false;

  return /\p{L}/u.test(trimmed);
}

/**
 * Respons `translate_a/t` bisa berupa ["a","b"] atau [["a"],["b"]]
 * (satu kueri dipecah per kalimat). Keduanya dinormalkan ke satu string
 * per kueri masukan.
 */
function normalizeGoogle(payload: unknown, expected: number): string[] | null {
  if (!Array.isArray(payload) || payload.length === 0) return null;

  const flat = payload.map((item) => {
    if (Array.isArray(item)) {
      return item
        .filter((part): part is string => typeof part === 'string')
        .join(' ');
    }
    return item;
  });

  if (flat.length !== expected) return null;
  if (!flat.every((item): item is string => typeof item === 'string')) {
    return null;
  }

  return flat;
}

async function requestGoogle(
  texts: string[],
  source: string,
  target: string,
): Promise<string[] | null> {
  const params = new URLSearchParams({
    client: 'dict-chrome-ex',
    sl: source,
    tl: target,
  });

  for (const text of texts) params.append('q', text);

  const response = await fetch(`${GOOGLE_ENDPOINT}?${params.toString()}`, {
    headers: { accept: 'application/json, text/plain, */*' },
    signal: AbortSignal.timeout(12_000),
    cache: 'no-store',
  });

  if (!response.ok) return null;

  return normalizeGoogle(await response.json(), texts.length);
}

async function requestMemory(
  text: string,
  source: string,
  target: string,
): Promise<string | null> {
  if (text.length > MEMORY_MAX_CHARS) return null;

  const params = new URLSearchParams({
    q: text,
    langpair: `${source}|${target}`,
  });

  const response = await fetch(`${MEMORY_ENDPOINT}?${params.toString()}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  });

  if (!response.ok) return null;

  const payload = (await response.json()) as {
    responseData?: { translatedText?: string };
  };
  const value = payload.responseData?.translatedText?.trim();

  return value ? value : null;
}

async function translateBatch(
  indices: number[],
  texts: string[],
  results: string[],
  source: string,
  target: string,
): Promise<void> {
  const unique: string[] = [];
  const seen = new Set<string>();

  for (const index of indices) {
    const text = texts[index];
    if (text === undefined || seen.has(text)) continue;
    seen.add(text);
    unique.push(text);
  }

  if (unique.length === 0) return;

  let translated: string[] | null = null;

  if (!isBlocked('google')) {
    try {
      translated = await requestGoogle(unique, source, target);
    } catch {
      translated = null;
    }
    if (!translated) blockProvider('google', FAILURE_TTL);
  }

  if (translated) {
    const map = new Map<string, string>();
    unique.forEach((text, position) => {
      map.set(text, translated?.[position] ?? text);
    });

    for (const index of indices) {
      const text = texts[index];
      if (text === undefined) continue;

      const value = map.get(text) ?? text;
      results[index] = value;
      writeCache(cacheKey(source, target, text), value);
    }

    return;
  }

  for (const text of unique) {
    let value: string | null = null;

    if (!isBlocked('mymemory')) {
      try {
        value = await requestMemory(text, source, target);
      } catch {
        value = null;
      }
      if (!value) blockProvider('mymemory', FAILURE_TTL);
    }

    const finalValue = value ?? text;
    writeCache(
      cacheKey(source, target, text),
      finalValue,
      value ? CACHE_TTL : FAILURE_TTL,
    );

    for (const index of indices) {
      if (texts[index] === text) results[index] = finalValue;
    }
  }
}

/**
 * Terjemahkan banyak teks sekaligus. Panjang hasil selalu sama dengan
 * `texts`; teks yang gagal diterjemahkan dikembalikan apa adanya.
 */
export async function translateTexts(
  texts: string[],
  target: string,
  source = 'en',
): Promise<string[]> {
  if (!target || texts.length === 0 || source === target) return texts;

  const results = [...texts];
  const queue: number[] = [];

  texts.forEach((text, index) => {
    if (!needsTranslation(text)) return;

    const cached = readCache(cacheKey(source, target, text));
    if (cached !== undefined) {
      results[index] = cached;
      return;
    }

    queue.push(index);
  });

  let cursor = 0;

  while (cursor < queue.length) {
    const batch: number[] = [];
    let chars = 0;

    while (cursor < queue.length && batch.length < GOOGLE_MAX_ITEMS) {
      const index = queue[cursor];
      if (index === undefined) break;

      const length = texts[index]?.length ?? 0;
      if (batch.length > 0 && chars + length > GOOGLE_MAX_CHARS) break;

      batch.push(index);
      chars += length;
      cursor += 1;
    }

    await translateBatch(batch, texts, results, source, target);
  }

  return results;
}

/** Versi satu teks dari `translateTexts`, dengan deduplikasi request. */
export async function translateText(
  text: string,
  target: string,
  source = 'en',
): Promise<string> {
  const trimmed = text ?? '';
  if (!trimmed.trim() || !target || source === target) return trimmed;

  const key = cacheKey(source, target, trimmed);
  const cached = readCache(key);
  if (cached !== undefined) return cached;

  const running = inflight.get(key);
  if (running) return running;

  if (inflight.size >= MAX_INFLIGHT_ENTRIES) {
    const oldest = inflight.keys().next().value;
    if (oldest !== undefined) inflight.delete(oldest);
  }

  const promise = translateTexts([trimmed], target, source)
    .then((values) => values[0] ?? trimmed)
    .finally(() => inflight.delete(key));

  inflight.set(key, promise);

  return promise;
}
