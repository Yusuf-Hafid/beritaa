import { NextResponse } from 'next/server';
import { createRateLimiter, getClientKey } from '@/lib/newsletter';
import { DEFAULT_LANGUAGE, isSupportedLanguage } from '@/lib/i18n/languages';
import { loadMessages } from '@/lib/i18n/messages';

/**
 * GET /api/i18n?lang=en
 *
 * Kamus teks antarmuka untuk bahasa yang dipilih. Indonesia dan Inggris
 * tersedia statis; bahasa lain diterjemahkan sekali lalu di-cache.
 */
const limiter = createRateLimiter({ max: 60, windowMs: 60_000 });

export async function GET(request: Request) {
  const retryAfter = limiter.consume(getClientKey(request));
  if (retryAfter > 0) {
    return NextResponse.json(
      { error: 'rate_limited' },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } },
    );
  }

  const { searchParams } = new URL(request.url);
  const requested = searchParams.get('lang') ?? DEFAULT_LANGUAGE;
  const lang = isSupportedLanguage(requested) ? requested : DEFAULT_LANGUAGE;
  const messages = await loadMessages(lang);

  return NextResponse.json(
    { lang, messages },
    {
      headers: {
        'Cache-Control':
          'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    },
  );
}
