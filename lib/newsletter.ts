import crypto from 'node:crypto';

export type NewsletterEdition = 'harian' | 'ekonomi' | 'mingguan';

export const NEWSLETTER_EDITIONS: readonly NewsletterEdition[] = [
  'harian',
  'ekonomi',
  'mingguan',
];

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
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return { ok: false, reason: 'disposable' };
  }
  return { ok: true, email };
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

export function getClientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const firstHop = forwarded?.split(',')[0]?.trim();
  return firstHop || request.headers.get('x-real-ip')?.trim() || 'unknown';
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
  const secret =
    process.env.NEWSLETTER_TOKEN_SECRET?.trim() ||
    process.env.ADMIN_JWT_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim();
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

  const proto =
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https';
  const host =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.trim();
  if (host) {
    try {
      return new URL(`${proto}://${host}`).origin;
    } catch {
      // jatuh ke origin request
    }
  }
  try {
    return new URL(request.url).origin;
  } catch {
    return 'https://kabarloka.vercel.app';
  }
}

export function buildConfirmUrl(
  origin: string,
  path: string,
  token: string,
): string {
  return `${origin.replace(/\/+$/, '')}${path}?token=${encodeURIComponent(token)}`;
}
