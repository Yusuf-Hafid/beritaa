'use client';

import Link from 'next/link';
import { articleHref } from '@/lib/article-route';
import { cn } from '@/lib/utils';
import { CategoryBadge } from '@/components/ui/category-badge';
import { RelativeTime } from '@/components/shared/relative-time';
import { useI18n } from '@/components/providers/language-provider';
import type { Article } from '@/lib/types';
import { MediaThumbnail } from './media-thumbnail';

export { MediaThumbnail };
export { isVideoThumbnail } from './media-thumbnail';

interface ArticleCardProps {
  article: Article;
  variant?: 'lead' | 'default' | 'compact' | 'horizontal' | 'featured';
  className?: string;
  priority?: boolean;
  loading?: 'eager' | 'lazy';
  headingLevel?: 'h1' | 'h2';
  rank?: number;
}

export function ArticleCard({
  article,
  variant = 'default',
  className,
  priority = false,
  loading,
  headingLevel = 'h2',
  rank,
}: ArticleCardProps) {
  const href = articleHref(article.slug);
  if (!href) return null;

  switch (variant) {
    case 'lead':
      return (
        <LeadCard
          article={article}
          href={href}
          priority={priority}
          loading={loading}
          headingLevel={headingLevel}
          className={className}
        />
      );
    case 'compact':
      return <CompactCard article={article} href={href} rank={rank} loading={loading} className={className} />;
    case 'horizontal':
      return <HorizontalCard article={article} href={href} loading={loading} className={className} />;
    case 'featured':
      return <FeaturedCard article={article} href={href} priority={priority} loading={loading} className={className} />;
    default:
      return <DefaultCard article={article} href={href} priority={priority} loading={loading} className={className} />;
  }
}

function MetaInfo({
  article,
  showPublishedTime = false,
  light = false,
}: {
  article: Article;
  showPublishedTime?: boolean;
  light?: boolean;
}) {
  const { t, lang } = useI18n();

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.625rem] font-bold uppercase tracking-[0.12em]',
        light ? 'text-white/90' : 'text-muted-foreground'
      )}
    >
      {!article.sourceName && (
        <>
          <span>{article.author.name}</span>
          <span aria-hidden className={light ? 'text-white/60' : 'text-border'}>
            ·
          </span>
        </>
      )}
      {showPublishedTime && article.publishedAt && !Number.isNaN(new Date(article.publishedAt).getTime()) && (
        <>
          <span aria-hidden className={light ? 'text-white/60' : 'text-border'}>
            ·
          </span>
          <RelativeTime date={article.publishedAt} lang={lang} />
        </>
      )}
    </div>
  );
}

function BreakingBadge() {
  const { t } = useI18n();

  return (
    <span className="badge-breaking absolute left-3 top-3 z-20 shadow-md">
      <span
        className="h-1.5 w-1.5 rounded-full bg-white animate-dot-pulse"
        aria-hidden
      />
      {t('Breaking')}
    </span>
  );
}

/* ── Default card ── */
function DefaultCard({
  article,
  href,
  priority,
  loading,
  className,
}: {
  article: Article;
  href: string;
  priority: boolean;
  loading?: 'eager' | 'lazy';
  className?: string;
}) {
  return (
    <article
      className={cn(
        'card-lift group flex h-full flex-col rounded-xl border border-border bg-card p-4 shadow-card hover:shadow-lift transition-all duration-300',
        className
      )}
    >
      <Link href={href} className="flex h-full flex-col">
        <div className="card-media relative aspect-[16/10] overflow-hidden rounded-lg bg-muted shadow-sm">
          <MediaThumbnail
            src={article.thumbnailUrl}
            alt={article.thumbnailAlt}
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 ease-editorial group-hover:scale-105"
            priority={priority}
            loading={loading}
          />
          {article.isBreaking && <BreakingBadge />}
          <div
            className="absolute inset-0 bg-brand/0 transition-colors duration-300 group-hover:bg-brand/5 pointer-events-none"
            aria-hidden
          />
        </div>

        <div className="mt-3 flex flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryBadge slug={article.category} asLink={false} />
          </div>

          <h3 className="mt-1.5 line-clamp-3 font-sans text-lg font-bold leading-snug tracking-tight text-foreground transition-colors group-hover:text-brand break-words">
            {article.title}
          </h3>

          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground flex-1">
            {article.excerpt}
          </p>

          <div className="mt-auto pt-2.5 border-t border-border/60">
            <MetaInfo article={article} showPublishedTime />
          </div>
        </div>
      </Link>
    </article>
  );
}

/* ── Lead card (hero) ── */
function LeadCard({
  article,
  href,
  priority,
  loading,
  headingLevel,
  className,
}: {
  article: Article;
  href: string;
  priority: boolean;
  loading?: 'eager' | 'lazy';
  headingLevel: 'h1' | 'h2';
  className?: string;
}) {
  const Heading = headingLevel;
  // Judul lead tampil dua kali (overlay desktop + blok mobile): hanya satu <h1> per halaman.
  const MobileHeading = headingLevel === 'h1' ? 'h2' : headingLevel;

  return (
    <article
      className={cn(
        'group relative overflow-hidden rounded-2xl border border-border bg-card shadow-lift',
        className
      )}
    >
      <Link href={href} className="block">
        <div className="card-media relative aspect-[16/10] w-full overflow-hidden bg-neutral-900 sm:aspect-[16/9] lg:min-h-[420px] [&_img]:[backface-visibility:visible]">
          <MediaThumbnail
            src={article.thumbnailUrl}
            alt={article.thumbnailAlt}
            sizes="(max-width: 768px) 100vw, 66vw"
            className="z-0 object-cover transition-transform duration-700 ease-editorial group-hover:scale-105"
            priority={priority}
            loading={loading}
          />

          {/* Full overlay with solid contrast fallback for white text */}
          <div
            className="absolute inset-0 z-[1] bg-gradient-to-t from-black/95 via-black/80 to-black/25 pointer-events-none"
            aria-hidden
          />

          {/* Overlay content for large screens */}
          <div className="absolute bottom-0 left-0 right-0 p-6 hidden md:block z-10">
            <div className="flex flex-wrap items-center gap-3">
              <CategoryBadge
                slug={article.category}
                asLink={false}
              />
            </div>
            <Heading className="mt-1.5 line-clamp-4 pb-2 font-sans text-display font-extrabold leading-[1.08] tracking-tight text-white text-balance transition-colors group-hover:text-brand-light break-words">
              {article.title}
            </Heading>
            <p className="mt-1.5 line-clamp-2 max-w-2xl text-base leading-relaxed text-white">
              {article.excerpt}
            </p>
            <div className="mt-2.5">
              <MetaInfo article={article} showPublishedTime light />
            </div>
          </div>
        </div>

        {/* Mobile card content below image */}
        <div className="p-4 md:hidden bg-card">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryBadge slug={article.category} asLink={false} />
          </div>
          <MobileHeading className="mt-1.5 line-clamp-4 font-sans text-display-sm font-extrabold leading-tight tracking-tight text-foreground transition-colors group-hover:text-brand break-words">
            {article.title}
          </MobileHeading>
          <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
            {article.excerpt}
          </p>
          <div className="mt-2.5">
            <MetaInfo article={article} showPublishedTime />
          </div>
        </div>
      </Link>
    </article>
  );
}

/* ── Compact card ── */
function CompactCard({
  article,
  href,
  rank,
  loading,
  className,
}: {
  article: Article;
  href: string;
  rank?: number;
  loading?: 'eager' | 'lazy';
  className?: string;
}) {
  const { lang } = useI18n();

  return (
    <article className={cn('group', className)}>
      <Link
        href={href}
        className={cn(
          'flex items-start gap-3 rounded-lg p-1.5 transition-colors hover:bg-muted/50',
          rank ? 'grid grid-cols-[2rem_5rem_1fr]' : 'grid grid-cols-[5.25rem_1fr]'
        )}
      >
        {rank && (
          <span
            className="font-sans text-2xl font-extrabold leading-none text-muted-foreground/50 transition-colors group-hover:text-brand"
            aria-hidden
          >
            {String(rank).padStart(2, '0')}
          </span>
        )}
        <div className="card-media relative aspect-[4/3] overflow-hidden rounded-md bg-muted flex-shrink-0 shadow-sm">
          {/* Judul di samping gambar sudah menyampaikan isi berita, jadi
              gambar ini dekoratif agar pembaca layar tidak mendengar teks ganda. */}
          <MediaThumbnail
            src={article.thumbnailUrl}
            alt=""
            sizes="84px"
            className="object-cover transition-transform duration-500 ease-editorial group-hover:scale-105"
            loading={loading}
          />
        </div>
        <div className="min-w-0">
          <h4 className="line-clamp-3 font-sans text-[0.9375rem] font-bold leading-snug tracking-tight text-foreground transition-colors group-hover:text-brand break-words">
            {article.title}
          </h4>
        </div>
      </Link>
    </article>
  );
}

/* ── Horizontal card ── */
function HorizontalCard({
  article,
  href,
  loading,
  className,
}: {
  article: Article;
  href: string;
  loading?: 'eager' | 'lazy';
  className?: string;
}) {
  return (
    <article
      className={cn(
        'card-lift group overflow-hidden rounded-xl border border-border bg-card shadow-card transition-all duration-300 hover:shadow-lift',
        className
      )}
    >
      <Link href={href} className="flex h-full flex-col sm:flex-row">
        <div className="card-media relative aspect-[16/10] w-full overflow-hidden bg-muted sm:aspect-auto sm:w-[42%] flex-shrink-0">
          <MediaThumbnail
            src={article.thumbnailUrl}
            alt={article.thumbnailAlt}
            sizes="(max-width: 640px) 100vw, 360px"
            className="object-cover transition-transform duration-500 ease-editorial group-hover:scale-105"
            loading={loading}
          />
          {article.isBreaking && <BreakingBadge />}
        </div>

        <div className="flex flex-1 flex-col p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryBadge slug={article.category} asLink={false} />
          </div>

          <h3 className="mt-1.5 line-clamp-3 font-sans text-lg font-bold leading-snug tracking-tight text-foreground transition-colors group-hover:text-brand sm:text-xl break-words">
            {article.title}
          </h3>

          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground flex-1">
            {article.excerpt}
          </p>

          <div className="mt-auto pt-3 border-t border-border/60">
            <MetaInfo article={article} showPublishedTime />
          </div>
        </div>
      </Link>
    </article>
  );
}

/* ── Featured card (overlay style) ── */
function FeaturedCard({
  article,
  href,
  priority,
  loading,
  className,
}: {
  article: Article;
  href: string;
  priority: boolean;
  loading?: 'eager' | 'lazy';
  className?: string;
}) {
  const { lang } = useI18n();

  return (
    <article
      className={cn(
        'card-lift group relative overflow-hidden rounded-xl border border-border shadow-lift bg-neutral-900',
        className
      )}
    >
      <Link href={href} className="block">
        <div className="card-media relative aspect-[4/5] overflow-hidden bg-neutral-900 sm:aspect-[3/4]">
          <MediaThumbnail
            src={article.thumbnailUrl}
            alt={article.thumbnailAlt}
            sizes="(max-width: 640px) 50vw, 300px"
            className="object-cover transition-transform duration-700 ease-editorial group-hover:scale-105"
            priority={priority}
            loading={loading}
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent pointer-events-none"
            aria-hidden
          />
          {article.isBreaking && <BreakingBadge />}
        </div>
        <div className="absolute bottom-0 left-0 right-0 p-4 z-10">
          <CategoryBadge slug={article.category} asLink={false} />
          <h3 className="mt-2 font-sans text-lg font-bold leading-snug tracking-tight text-white line-clamp-3 transition-colors group-hover:text-brand-light break-words">
            {article.title}
          </h3>
        </div>
      </Link>
    </article>
  );
}
