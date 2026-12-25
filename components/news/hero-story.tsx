'use client';

import Link from 'next/link';
import { Clock } from 'lucide-react';
import { ArticleCard } from '@/components/news/article-card';
import { CategoryBadge } from '@/components/ui/category-badge';
import { RelativeTime } from '@/components/shared/relative-time';
import { articleHref } from '@/lib/article-route';
import { cn } from '@/lib/utils';
import type { Article } from '@/lib/types';
import { useI18n } from '@/components/providers/language-provider';

interface HeroStoryProps {
  lead: Article;
  subStories: Article[];
  stripStories: Article[];
  className?: string;
}

export function HeroStory({
  lead,
  subStories,
  stripStories,
  className,
}: HeroStoryProps) {
  const { t, lang } = useI18n();
  const leadHref = articleHref(lead.slug);
  if (!leadHref) return null;

  const validSubStories = subStories.filter(
    (article) => articleHref(article.slug) !== null,
  );
  const validStripStories = stripStories.filter(
    (article) => articleHref(article.slug) !== null,
  );

  return (
    <section
      className={cn('space-y-6', className)}
      aria-label={t('Berita utama')}
    >
      {/* ── Hero grid: Lead (large) + Sub-stories (sidebar) ── */}
      <div className="grid gap-5 lg:grid-cols-12 lg:gap-6">
        {/* Lead story - full overlay card */}
        <div className="lg:col-span-7">
          <ArticleCard article={lead} variant="lead" priority loading="eager" headingLevel="h1" />
        </div>

        {/* Latest stories list */}
        <div className="lg:col-span-5">
          <div className="h-full rounded-2xl border border-border bg-card shadow-card p-4 sm:p-5 flex flex-col">
            {/* Section head */}
            <div className="flex items-center justify-between pb-4 border-b border-border">
              <div className="flex items-center gap-2.5">
                <Clock
                  className="h-4 w-4 shrink-0 text-brand"
                  strokeWidth={1.75}
                  aria-hidden
                />
                <p className="eyebrow text-brand">{t('Terbaru')}</p>
              </div>
              <span className="text-kicker font-extrabold uppercase text-muted-foreground">
                {validSubStories.length} {t('berita')}
              </span>
            </div>

            {/* Stories list */}
            <div className="mt-3 flex flex-col gap-0 flex-1 divide-y divide-border/60">
              {validSubStories.map((article, index) => {
                const href = articleHref(article.slug);
                if (!href) return null;

                return (
                <article
                  key={article.id}
                  className="group py-3.5 first:pt-0 last:pb-0"
                >
                  <Link
                    href={href}
                    className="flex items-start gap-4 rounded-lg p-1 transition-colors hover:bg-muted/40"
                  >
                    {/* Number */}
                    <span
                      className="font-sans text-3xl font-extrabold leading-none text-muted-foreground/80 transition-colors group-hover:text-brand flex-shrink-0"
                      aria-hidden
                    >
                      0{index + 1}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start gap-2">
                        <CategoryBadge slug={article.category} asLink={false} />
                        <RelativeTime
                          date={article.publishedAt}
                          lang={lang}
                          className="text-[0.625rem] font-bold uppercase tracking-[0.12em] text-muted-foreground"
                        />
                      </div>
                      <h2 className="mt-1.5 line-clamp-3 font-sans text-base font-bold leading-snug tracking-tight text-foreground transition-colors group-hover:text-brand break-words">
                        {article.title}
                      </h2>
                    </div>
                  </Link>
                </article>
                );
              })}
            </div>

            {/* View all */}
            <Link
              href="/all-article"
              className="mt-5 flex items-center justify-center gap-1.5 rounded-full border border-border py-2.5 text-[0.625rem] font-extrabold uppercase tracking-[0.14em] text-foreground transition-all hover:border-brand hover:text-brand hover:bg-muted/40"
            >
              {t('Lihat semua berita terbaru')} →
            </Link>
          </div>
        </div>
      </div>

      {/* ── Headline strip ── */}
      <div className="grid rounded-2xl border border-border bg-card shadow-card overflow-hidden sm:grid-cols-3">
        {validStripStories.map((article, index) => {
          const href = articleHref(article.slug);
          if (!href) return null;

          return (
          <article
            key={article.id}
            className={cn(
              'group border-b border-border last:border-b-0 sm:border-b-0',
              index > 0 && 'sm:border-l sm:border-border'
            )}
          >
            <Link
              href={href}
              className="block p-4 sm:p-5 h-full hover:bg-muted/40 transition-colors"
            >
              <span className="eyebrow text-brand">0{index + 1}</span>
              <h2 className="mt-2 line-clamp-3 font-sans text-lg font-bold leading-snug tracking-tight text-foreground transition-colors group-hover:text-brand break-words">
                {article.title}
              </h2>
              <p className="mt-2 line-clamp-2 text-sm text-muted-foreground leading-relaxed">
                {article.excerpt}
              </p>
            </Link>
          </article>
          );
        })}
      </div>
    </section>
  );
}
