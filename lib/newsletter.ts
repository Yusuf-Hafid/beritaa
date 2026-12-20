import crypto from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import {
  NEWSLETTER_EDITIONS,
  NEWSLETTER_SCHEDULES,
  SCHEDULE_GRACE_MINUTES,
  WIB_OFFSET_MS,
  type NewsletterEdition,
  type NewsletterScheduleInfo,
} from './newsletter-editions';

export {
  NEWSLETTER_EDITIONS,
  NEWSLETTER_SCHEDULES,
  SCHEDULE_GRACE_MINUTES,
  WIB_OFFSET_MS,
};
export type { NewsletterEdition, NewsletterScheduleInfo };

export const MAX_EMAIL_LENGTH = 254;

const EMAIL_PATTERN =
  /^(?=.{6,254}$)(?=[^@]{1,64}@)[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  '20minutemail.com',
  'dispostable.com',
  'emailondeck.com',
  'fakeinbox.com',
  'getnada.com',
  'grr.la',
  'guerrillamail.com',
  'guerrillamail.info',
  'guerrillamail.net',
  'guerrillamail.org',
  'maildrop.cc',
  'mailinator.com',
  'mailinator.net',
  'mailnesia.com',
  'moakt.com',
  'mohmal.com',
  'sharklasers.com',
  'temp-mail.io',
  'temp-mail.org',
  'tempail.com',
  'tempmail.com',
  'tempmail.net',
  'tempr.email',
  'throwawaymail.com',
  'trashmail.com',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
]);

/** Pola domain email sekali pakai yang sering dipakai untuk spam. */
const SPAM_DOMAIN_PATTERN =
  /(?:^|[.-])(?:10minutemail|20minutemail|disposable|dispostable|emailondeck|fakeinbox|getnada|grr|guerrillamail|maildrop|mailinator|mailnesia|moakt|mohmal|sharklasers|tempail|temp-mail|tempmail|tempr|throwaway|trashmail|yopmail)(?:[.-]|$)/;

function isDisposableDomain(domain: string): boolean {
  const labels = domain.split('.');
  for (let i = 0; i < labels.length - 1; i += 1) {
    if (DISPOSABLE_DOMAINS.has(labels.slice(i).join('.'))) return true;
  }
  return SPAM_DOMAIN_PATTERN.test(domain);
}

export type EmailValidationResult =
  | { ok: true; email: string }
  | { ok: false; reason: 'empty' | 'format' | 'disposable' };

export function validateEmail(value: unknown): EmailValidationResult {
  if (typeof value !== 'string') return { ok: false, reason: 'empty' };
  const email = value.trim().toLowerCase();
  if (!email) return { ok: false, reason: 'empty' };
  if (email.length > MAX_EMAIL_LENGTH) return { ok: false, reason: 'format' };
  if (!EMAIL_PATTERN.test(email)) return { ok: false, reason: 'format' };

  const at = email.lastIndexOf('@');
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);

  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return { ok: false, reason: 'format' };
  }
  if (domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return { ok: false, reason: 'format' };
  }
  if (isDisposableDomain(domain)) {
    return { ok: false, reason: 'disposable' };
  }
  return { ok: true, email };
}

export type EmailDomainCheckResult =
  | { ok: true; skipped: boolean }
  | { ok: false; reason: 'undeliverable_domain' };

const DNS_TIMEOUT_MS = 3000;

/** Resolver tunggal yang dipakai ulang agar tidak membuat objek baru tiap panggilan. */
const dnsResolver = new Resolver();

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const error = new Error('dns_timeout') as NodeJS.ErrnoException;
      error.code = 'ETIMEOUT';
      reject(error);
    }, ms);
    if (typeof timer.unref === 'function') timer.unref();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function dnsErrorCode(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error
    ? String((error as NodeJS.ErrnoException).code)
    : undefined;
}

/**
 * Cek domain email lewat record DNS MX. Bila domain punya MX valid (atau
 * fallback A), domain dianggap bisa menerima email. Bila lingkungan tidak
 * punya akses DNS keluar, pemeriksaan dilewati agar alur tetap jalan.
 */
export async function verifyEmailDomain(
  email: string,
  timeoutMs: number = DNS_TIMEOUT_MS,
): Promise<EmailDomainCheckResult> {
  const at = email.lastIndexOf('@');
  const domain = at > 0 ? email.slice(at + 1) : '';
  if (!domain || domain.length > 253) {
    return { ok: false, reason: 'undeliverable_domain' };
  }

  const resolver = dnsResolver;
  try {
    const records = await withTimeout(resolver.resolveMx(domain), timeoutMs);
    if (records.length > 0) {
      if (
        records.some((record) => record.exchange && record.exchange !== '.')
      ) {
        return { ok: true, skipped: false };
      }
      // Null MX (RFC 7505): domain menyatakan tidak menerima email.
      return { ok: false, reason: 'undeliverable_domain' };
    }
    // Tidak ada record MX; coba record A sebagai fallback (RFC 5321).
  } catch (error) {
    const code = dnsErrorCode(error);
    if (code === 'ENOTFOUND') {
      return { ok: false, reason: 'undeliverable_domain' };
    }
    if (code !== 'ENODATA') {
      // DNS tidak tersedia: lewati pemeriksaan agar alur tidak terblokir.
      console.warn(
        '[newsletter] cek MX dilewati karena DNS tidak tersedia (code=' +
          (code ?? 'unknown') +
          ')',
      );
      return { ok: true, skipped: true };
    }
  }

  try {
    const addresses = await withTimeout(resolver.resolve4(domain), timeoutMs);
    if (addresses.length > 0) return { ok: true, skipped: false };
    return { ok: false, reason: 'undeliverable_domain' };
  } catch (error) {
    const code = dnsErrorCode(error);
    if (code === 'ENOTFOUND' || code === 'ENODATA') {
      return { ok: false, reason: 'undeliverable_domain' };
    }
    console.warn(
      '[newsletter] cek A dilewati karena DNS tidak tersedia (code=' +
        (code ?? 'unknown') +
        ')',
    );
    return { ok: true, skipped: true };
  }
}

export function normalizeEditions(value: unknown): NewsletterEdition[] {
  if (!Array.isArray(value) || value.length > 10) return [];
  const picked = new Set<NewsletterEdition>();
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const normalized = item.trim().toLowerCase();
    if ((NEWSLETTER_EDITIONS as readonly string[]).includes(normalized)) {
      picked.add(normalized as NewsletterEdition);
    }
  }
  return NEWSLETTER_EDITIONS.filter((edition) => picked.has(edition));
}

/** Normalisasi daftar edisi (trim + lowercase) agar data lama tidak tergugurkan. */
export function normalizeEditionList(editions: unknown): string[] {
  if (!Array.isArray(editions)) return [];
  const result: string[] = [];
  for (const item of editions) {
    if (typeof item !== 'string') continue;
    const normalized = item.trim().toLowerCase();
    if (normalized && !result.includes(normalized)) result.push(normalized);
  }
  return result;
}

/** Pilih edisi yang relevan untuk seorang pelanggan saat target edisi tidak diisi. */
export function resolveEditionForSubscriber(
  editions: unknown,
  targetEdition: NewsletterEdition | null,
): NewsletterEdition {
  if (targetEdition) return targetEdition;
  const list = normalizeEditionList(editions);
  if (list.includes('harian')) return 'harian';
  if (list.includes('ekonomi')) return 'ekonomi';
  if (list.includes('mingguan')) return 'mingguan';
  return 'harian';
}

export interface RateLimiter {
  consume(key: string): number;
}

export function createRateLimiter(options: {
  max: number;
  windowMs: number;
  maxClients?: number;
}): RateLimiter {
  const max = options.max;
  const windowMs = options.windowMs;
  const maxClients = options.maxClients ?? 5_000;
  const entries = new Map<string, { count: number; resetAt: number }>();

  function prune(now: number) {
    for (const [key, entry] of entries) {
      if (entry.resetAt <= now) entries.delete(key);
    }
  }

  function evictSoonest(now: number) {
    prune(now);
    let target: string | undefined;
    let soonest = Number.POSITIVE_INFINITY;
    for (const [key, entry] of entries) {
      if (entry.resetAt < soonest) {
        soonest = entry.resetAt;
        target = key;
      }
    }
    if (target !== undefined) entries.delete(target);
  }

  return {
    consume(key: string): number {
      const now = Date.now();
      prune(now);
      const entry = entries.get(key);
      if (entry) {
        if (entry.count >= max) {
          return Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
        }
        entry.count += 1;
        return 0;
      }
      if (entries.size >= maxClients) evictSoonest(now);
      entries.set(key, { count: 1, resetAt: now + windowMs });
      return 0;
    },
  };
}

function isIpAddress(value: string): boolean {
  // Accept IPv4 or a (loose) IPv6 literal; reject anything that is not a
  // bare address so a spoofed host name cannot be used as a rate-limit key.
  return /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-fA-F:]{2,39})$/.test(value);
}

export function getClientKey(request: Request): string {
  // Trust the rightmost hop of X-Forwarded-For: that is the entry appended by
  // the trusted proxy in front of the app. The leftmost hops are client
  // controlled and must not be used as the rate-limit key.
  const forwarded = request.headers.get('x-forwarded-for');
  const hops = forwarded
    ? forwarded
        .split(',')
        .map((hop) => hop.trim())
        .filter(Boolean)
    : [];
  const forwardedCandidate = hops.length > 0 ? hops[hops.length - 1] : '';

  if (forwardedCandidate && isIpAddress(forwardedCandidate)) {
    return forwardedCandidate;
  }

  const realIp = request.headers.get('x-real-ip')?.trim() ?? '';
  if (realIp && isIpAddress(realIp)) {
    return realIp;
  }

  return 'unknown';
}

export type NewsletterTokenPurpose = 'subscribe' | 'unsubscribe';

export interface NewsletterTokenPayload {
  v: 1;
  purpose: NewsletterTokenPurpose;
  email: string;
  editions?: NewsletterEdition[];
  source?: 'page' | 'footer';
  iat: number;
  exp: number;
}

const SUBSCRIBE_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const UNSUBSCRIBE_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
export const UNSUBSCRIBE_LINK_TTL_MS = 90 * 24 * 60 * 60 * 1000;

function getTokenSecret(): string | null {
  const secret = process.env.NEWSLETTER_TOKEN_SECRET?.trim();
  return secret && secret.length >= 16 ? secret : null;
}

export function isNewsletterTokenConfigured(): boolean {
  return getTokenSecret() !== null;
}

function sign(data: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

export function createNewsletterToken(
  input:
    | {
        purpose: 'subscribe';
        email: string;
        editions: NewsletterEdition[];
        source: 'page' | 'footer';
      }
    | { purpose: 'unsubscribe'; email: string; ttlMs?: number },
): string | null {
  const secret = getTokenSecret();
  if (!secret) return null;
  const now = Date.now();
  const payload: NewsletterTokenPayload = {
    v: 1,
    purpose: input.purpose,
    email: input.email,
    ...(input.purpose === 'subscribe'
      ? { editions: input.editions, source: input.source }
      : {}),
    iat: now,
    exp:
      now +
      (input.purpose === 'subscribe'
        ? SUBSCRIBE_TOKEN_TTL_MS
        : input.ttlMs ?? UNSUBSCRIBE_TOKEN_TTL_MS),
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  return `${body}.${sign(body, secret)}`;
}

export type TokenVerificationResult =
  | { ok: true; payload: NewsletterTokenPayload }
  | { ok: false; reason: 'invalid' | 'expired' };

export function verifyNewsletterToken(
  token: unknown,
  expectedPurpose: NewsletterTokenPurpose,
): TokenVerificationResult {
  const secret = getTokenSecret();
  if (!secret) return { ok: false, reason: 'invalid' };
  if (typeof token !== 'string' || token.length > 4096) {
    return { ok: false, reason: 'invalid' };
  }

  const parts = token.split('.');
  if (parts.length !== 2) return { ok: false, reason: 'invalid' };
  const [body, signature] = parts;
  if (!body || !signature) return { ok: false, reason: 'invalid' };

  const expected = sign(body, secret);
  const a = Buffer.from(signature, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'invalid' };
  }

  let payload: NewsletterTokenPayload;
  try {
    payload = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8'),
    ) as NewsletterTokenPayload;
  } catch {
    return { ok: false, reason: 'invalid' };
  }

  if (!payload || payload.v !== 1 || payload.purpose !== expectedPurpose) {
    return { ok: false, reason: 'invalid' };
  }
  const emailCheck = validateEmail(payload.email);
  if (!emailCheck.ok) return { ok: false, reason: 'invalid' };
  if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) {
    return { ok: false, reason: 'expired' };
  }

  return {
    ok: true,
    payload: {
      ...payload,
      email: emailCheck.email,
      editions:
        expectedPurpose === 'subscribe'
          ? normalizeEditions(payload.editions)
          : undefined,
      source: payload.source === 'footer' ? 'footer' : 'page',
    },
  };
}

export function getSiteOrigin(request: Request): string {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return url.origin;
      }
    } catch {
      // abaikan nilai env yang tidak valid
    }
  }

  // Do not trust client-controlled forwarded headers: they can be spoofed to
  // redirect confirmation links. Prefer the request URL origin, which reflects
  // the origin actually reached.
  try {
    return new URL(request.url).origin;
  } catch {
    return 'https://kabarloka.vercel.app';
  }
}

/**
 * URL situs untuk tautan di dalam email (misalnya unsubscribe). Dibaca dari
 * env agar preview/staging tidak selalu mengarah ke produksi; fallback ke
 * domain produksi bila env belum diisi atau tidak valid.
 */
export function getNewsletterSiteUrl(): string {
  const candidates = [
    process.env.NEWSLETTER_SITE_URL,
    process.env.SITE_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_APP_URL,
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (!trimmed) continue;
    try {
      const url = new URL(trimmed);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        return url.origin;
      }
    } catch {
      // coba kandidat env berikutnya
    }
  }
  return 'https://kabarloka.vercel.app';
}

export function buildConfirmUrl(
  origin: string,
  path: string,
  token: string,
): string {
  return `${origin.replace(/\/+$/, '')}${path}?token=${encodeURIComponent(token)}`;
}

/** Hash SHA-256 email (lowercase + trim) untuk log dedupe per penerima. */
export function hashNewsletterEmail(email: string): string {
  return crypto
    .createHash('sha256')
    .update(email.trim().toLowerCase(), 'utf8')
    .digest('hex');
}

/** Header standar untuk pembatalan langganan satu klik (RFC 8058). */
export function buildListUnsubscribeHeaders(
  unsubscribeUrl: string,
): Record<string, string> {
  return {
    'List-Unsubscribe': `<${unsubscribeUrl}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

/** Pecah waktu sekarang menjadi jam WIB (UTC+7) tanpa bergantung zona waktu server. */
export function getWibParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  weekday: number;
  hour: number;
  minute: number;
} {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

/** Tanggal WIB (YYYY-MM-DD) untuk kunci deduplikasi pengiriman. */
export function getWibDateKey(date: Date = new Date()): string {
  const p = getWibParts(date);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export type EditionScheduleReason = 'ok' | 'wrong_day' | 'too_early' | 'too_late';

export interface EditionScheduleStatus {
  onSchedule: boolean;
  reason: EditionScheduleReason;
}

/**
 * Cek jendela jam kirim edisi dalam WIB. Vercel Hobby mengeksekusi cron di
 * mana saja dalam jam UTC terjadwal (jitter hingga 59 menit), sehingga jendela
 * penerimaan adalah satu jam penuh pada jam jadwal WIB (mis. Harian
 * 06.00–06.59 WIB, Ekonomi 07.00–07.59 WIB, Mingguan 09.00–09.59 WIB).
 */
export function checkEditionSchedule(
  edition: NewsletterEdition,
  date: Date = new Date(),
  windowMinutes: number = SCHEDULE_GRACE_MINUTES,
): EditionScheduleStatus {
  const info = NEWSLETTER_SCHEDULES[edition];
  const p = getWibParts(date);
  if (info.wibWeekdays && !info.wibWeekdays.includes(p.weekday)) {
    return { onSchedule: false, reason: 'wrong_day' };
  }
  const nowMinutes = p.hour * 60 + p.minute;
  const windowStart = info.wibHour * 60;
  const windowEnd = windowStart + Math.max(1, windowMinutes) - 1;
  if (nowMinutes < windowStart) return { onSchedule: false, reason: 'too_early' };
  if (nowMinutes > windowEnd) {
    return { onSchedule: false, reason: 'too_late' };
  }
  return { onSchedule: true, reason: 'ok' };
}

/** Lama klaim dedupe tanpa `finished_at` dianggap basi (menit). */
export const NEWSLETTER_CLAIM_STALE_MINUTES = 15;

export interface NewsletterSendClaimState {
  claimed_at: string;
  finished_at: string | null;
  sent?: number | null;
  failed?: number | null;
}

export type SendClaimDecision =
  | 'in_progress'
  | 'already_sent'
  | 'takeover_stale'
  | 'takeover_retry';

/**
 * Tentukan tindakan untuk klaim newsletter_send_log yang sudah ada.
 * - klaim belum selesai dan masih baru -> in_progress (jangan kirim ganda)
 * - klaim belum selesai tapi basi -> takeover_stale (pulihkan)
 * - klaim selesai dan bukan retry manual -> already_sent (lewati)
 * - klaim selesai dan retry manual -> takeover_retry (lanjutkan yang gagal)
 */
export function decideExistingSendClaim(
  claim: NewsletterSendClaimState,
  options: { retry: boolean; now?: Date; staleMinutes?: number },
): SendClaimDecision {
  if (claim.finished_at) {
    return options.retry ? 'takeover_retry' : 'already_sent';
  }
  const claimedMs = Date.parse(claim.claimed_at);
  const nowMs = (options.now ?? new Date()).getTime();
  const staleMs =
    (options.staleMinutes ?? NEWSLETTER_CLAIM_STALE_MINUTES) * 60 * 1000;
  if (!Number.isFinite(claimedMs) || nowMs - claimedMs >= staleMs) {
    return 'takeover_stale';
  }
  return 'in_progress';
}

/** Petakan header `x-vercel-cron-schedule` ke edisi bila parameter URL hilang. */
export function editionFromCronSchedule(
  schedule: string | null | undefined,
): NewsletterEdition | null {
  if (!schedule) return null;
  const normalized = schedule.trim().replace(/\s+/g, ' ');
  for (const edition of NEWSLETTER_EDITIONS) {
    if (NEWSLETTER_SCHEDULES[edition].utcCron === normalized) return edition;
  }
  return null;
}
