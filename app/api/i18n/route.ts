import { NextResponse } from 'next/server';
import { DEFAULT_LANGUAGE, isSupportedLanguage } from '@/lib/i18n/languages';
import { loadMessages } from '@/lib/i18n/messages';

/**
 * GET /api/i18n?lang=en
 *
 * Kamus teks antarmuka untuk bahasa yang dipilih. Indonesia dan Inggris
 * tersedia statis; bahasa lain diterjemahkan sekali lalu di-cache.
 */
export async function GET(request: Request) {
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
