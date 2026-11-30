import { getBreakingArticles } from '@/lib/get-articles';
import { BreakingTickerClient } from '@/components/layout/breaking-ticker-client';
import { getServerI18n } from '@/lib/i18n/server';

export async function BreakingTicker() {
  const { lang } = await getServerI18n();
  const breakingNews = await getBreakingArticles(lang);
  if (breakingNews.length === 0) return null;

  const items = breakingNews.map(({ id, slug, title }) => ({
    id,
    slug,
    title,
  }));

  return <BreakingTickerClient items={items} />;
}
