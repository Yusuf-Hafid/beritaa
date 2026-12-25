import Link from 'next/link';
import { BookmarkPlus, TrendingUp } from 'lucide-react';
import { getAllArticles, getPopularArticles } from '@/lib/get-articles';
import { categories } from '@/data/categories';
import { CategoryIcon } from '@/components/ui/category-icon';
import { MediaThumbnail } from '@/components/news/media-thumbnail';
import { articleHref } from '@/lib/article-route';
import { cn } from '@/lib/utils';
import { getServerI18n } from '@/lib/i18n/server';

interface SidebarProps {
  className?: string;
}

export async function Sidebar({ className }: SidebarProps) {
  const { lang, t } = await getServerI18n();
  const [popularResult, allArticles] = await Promise.all([
    getPopularArticles(5, lang).catch(() => []),
    getAllArticles(lang).catch(() => []),
  ]);
  const popular = (
    popularResult.length > 0 ? popularResult : allArticles.slice(0, 5)
  ).filter((article) => articleHref(article.slug) !== null);
  const popularSlugs = new Set(popular.map((article) => article.slug));
  const rekomendasi = allArticles
    .filter(
      (article) =>
        !article.isBreaking &&
        !popularSlugs.has(article.slug) &&
        articleHref(article.slug) !== null,
    )
    .slice(0, 3);

  return (
    <aside className={cn('space-y-8', className)} aria-label={t('Sidebar')}>
      {/* ── Terpopuler ── */}
      <section
        aria-labelledby="terpopuler-title"
        className="rounded-2xl border border-border bg-card shadow-card overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 bg-neutral-900 px-5 py-3 text-white">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-brand" aria-hidden />
            <span id="terpopuler-title" className="eyebrow text-white">{t('Terpopuler')}</span>
          </div>
          <span className="eyebrow text-white/50">{t('Paling dibaca')}</span>
        </div>

        <ol className="divide-y divide-border/60 px-5">
          {popular.map((article, index) => {
            const href = articleHref(article.slug);
            if (!href) return null;

            return (
            <li key={article.id} className="group">
              <Link
                href={href}
                className="grid grid-cols-[2rem_1fr] gap-3 py-3.5"
              >
                <span
                  className={cn(
                    'font-serif text-3xl font-black leading-none transition-colors group-hover:text-brand',
                    index === 0 ? 'text-brand' : 'text-muted-foreground/80'
                  )}
                  aria-hidden
                >
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <h3 className="line-clamp-2 font-serif text-[0.9375rem] font-bold leading-snug text-foreground transition-colors group-hover:text-brand">
                    {article.title}
                  </h3>
                </div>
              </Link>
            </li>
            );
          })}
        </ol>
      </section>

      {/* ── Rekomendasi ── */}
      <section
        aria-labelledby="rekomendasi-title"
        className="rounded-2xl border border-border bg-card shadow-card overflow-hidden"
      >
        <div className="flex items-center justify-between gap-2 bg-teal px-5 py-3 text-white">
          <div className="flex items-center gap-2">
            <BookmarkPlus className="h-4 w-4 text-white/80" aria-hidden />
            <span id="rekomendasi-title" className="eyebrow text-white">{t('Rekomendasi')}</span>
          </div>
          <span className="eyebrow text-white/50">{t('Pilihan redaksi')}</span>
        </div>

        <div className="divide-y divide-border/60 px-5">
          {rekomendasi.map((article) => {
            const href = articleHref(article.slug);
            if (!href) return null;

            return (
            <Link
              key={article.id}
              href={href}
              className="group grid grid-cols-[4.5rem_1fr] gap-3 py-3.5"
            >
              <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-muted flex-shrink-0 shadow-sm">
                <MediaThumbnail
                  src={article.thumbnailUrl}
                  alt=""
                  sizes="72px"
                  className="object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </div>
              <div className="min-w-0">
                <h3 className="line-clamp-2 font-serif text-[0.9rem] font-bold leading-snug text-foreground transition-colors group-hover:text-brand">
                  {article.title}
                </h3>
              </div>
            </Link>
            );
          })}
        </div>
      </section>

      {/* ── Topik populer ── */}
      <section aria-labelledby="topik-title">
        <h3 id="topik-title" className="eyebrow text-muted-foreground mb-3">
          {t('Topik Populer')}
        </h3>
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <Link
              key={cat.slug}
              href={`/${cat.slug}`}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-[0.625rem] font-extrabold uppercase tracking-[0.12em] text-foreground transition-all hover:border-brand hover:text-brand hover:bg-muted/40"
            >
              <CategoryIcon slug={cat.slug} className="h-3.5 w-3.5" style={{ color: cat.color }} />
              {t(cat.name)}
            </Link>
          ))}
        </div>
      </section>
    </aside>
  );
}
