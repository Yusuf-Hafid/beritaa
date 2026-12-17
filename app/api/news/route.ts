import { NextResponse } from 'next/server';
import { createRateLimiter, getClientKey } from '@/lib/newsletter';
import { categories } from '@/data/categories';
import { getNewsFeed, NEWS_REVALIDATE } from '@/lib/gnews';
import { DEFAULT_LANGUAGE, isSupportedLanguage } from '@/lib/i18n/languages';
import type { CategorySlug } from '@/lib/types';

export const revalidate = 600;

const limiter = createRateLimiter({ max: 60, windowMs: 60_000 });

const VALID_CATEGORIES = new Set<string>(
  categories.map((category) => category.slug),
);

/**
 * GET /api/news
 *
 * ?category=ekonomi   → berita satu kategori portal (dipetakan ke kategori GNews)
 * ?q=kata+kunci       → pencarian GNews pada judul/isi berita
 */
export async function GET(request: Request) {
  const retryAfter = limiter.consume(getClientKey(request));
  if (retryAfter > 0) {
    return NextResponse.json(
      { status: 'error', message: 'Terlalu banyak permintaan. Coba lagi nanti.' },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } },
    );
  }

  const { searchParams } = new URL(request.url);
  const category = searchParams.get('category');
  const rawQuery = searchParams.get('q')?.trim() || '';
  if (rawQuery.length > 200) {
    return NextResponse.json(
      { status: 'error', message: 'Kata kunci pencarian terlalu panjang.' },
      { status: 400 },
    );
  }
  const q = rawQuery || undefined;
  const requestedLang = searchParams.get('lang') ?? DEFAULT_LANGUAGE;
  const lang = isSupportedLanguage(requestedLang)
    ? requestedLang
    : DEFAULT_LANGUAGE;

  if (category && !VALID_CATEGORIES.has(category)) {
    return NextResponse.json(
      {
        status: 'error',
        message: `Kategori "${category}" tidak dikenal.`,
        categories: [...VALID_CATEGORIES],
      },
      { status: 400 },
    );
  }

  const { articles, nextPage } = await getNewsFeed({
    category: (category as CategorySlug | null) ?? undefined,
    q,
    lang,
  });

  return NextResponse.json(
    {
      status: 'success',
      category: category ?? null,
      query: q ?? null,
      lang,
      total: articles.length,
      nextPage,
      articles,
    },
    {
      headers: {
        'Cache-Control': `public, s-maxage=${NEWS_REVALIDATE}, stale-while-revalidate=120`,
      },
    },
  );
}
