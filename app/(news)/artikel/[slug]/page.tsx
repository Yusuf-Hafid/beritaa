import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Clock, Tag } from 'lucide-react';
import { Container } from '@/components/ui/container';
import { SidebarSkeleton } from '@/components/ui/skeleton';
import { Breadcrumb } from '@/components/layout/breadcrumb';
import { CategoryBadge } from '@/components/ui/category-badge';
import { ArticleBody } from '@/components/news/article-body';
import { PrintButton } from '@/components/news/print-button';
import { MediaThumbnail } from '@/components/news/article-card';
import { RelatedNews } from '@/components/news/related-news';
import { Sidebar } from '@/components/news/sidebar';
import { getCategory } from '@/data/categories';
import { getArticleBySlug, getRelatedArticles } from '@/lib/get-articles';
import { getNewsArticleBySlug } from '@/lib/gnews';
import { getServerI18n } from '@/lib/i18n/server';
import type { Article } from '@/lib/types';

interface ArticlePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = await getNewsArticleBySlug(slug, 'id', { enrich: false });
  if (!article) return {};
  return {
    title: article.title,
    description: article.excerpt,
    keywords: ['berita', 'indo', 'kabarloka', article.title],
    alternates: {
      canonical: `/artikel/${article.slug}`,
    },
    openGraph: {
      title: article.title,
      description: article.excerpt,
      images: [{ url: article.thumbnailUrl }],
      type: 'article',
      url: `https://kabarloka.vercel.app/artikel/${article.slug}`,
      publishedTime: article.publishedAt,
      authors: [article.author.name],
      siteName: 'KABARLOKA',
      locale: 'id_ID',
    },
    twitter: {
      card: 'summary_large_image',
      title: article.title,
      description: article.excerpt,
      images: [article.thumbnailUrl],
    },
  };
}

/**
 * Berita terkait memakai feed kategori + seluruh kategori lagi, jadi dimuat
 * terpisah di Suspense dan tidak menahan artikel utama.
 */
async function RelatedNewsSection({
  article,
  lang,
}: {
  article: Article;
  lang: string;
}) {
  const related = await getRelatedArticles(article, 4, lang);

  return <RelatedNews articles={related} />;
}

export default async function ArticlePage({ params }: ArticlePageProps) {
  const { slug } = await params;
  const { lang, t } = await getServerI18n();
  const article = await getArticleBySlug(slug, lang);
  if (!article) notFound();

  const category = getCategory(article.category);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: article.title,
    description: article.excerpt,
    image: [article.thumbnailUrl],
    datePublished: article.publishedAt,
    author: {
      '@type': 'Person',
      name: article.author.name,
    },
    publisher: {
      '@type': 'Organization',
      name: 'KABARLOKA',
      logo: {
        '@type': 'ImageObject',
        url: 'https://kabarloka.vercel.app/kabarloka.svg',
      },
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `https://kabarloka.vercel.app/artikel/${article.slug}`,
    },
  };

  return (
    <article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\u003c') }}
      />
      {/* ── Breadcrumb ── */}
      <div className="border-b border-border bg-muted/40" data-print="hide">
        <Container>
          <Breadcrumb
            items={[
              {
                label: t(category?.name ?? 'Kategori'),
                href: `/${article.category}`,
              },
              { label: article.title.length > 55 ? article.title.slice(0, 55) + '…' : article.title },
            ]}
          />
        </Container>
      </div>

      {/* ── Article header ── */}
      <Container size="narrow">
        <header className="py-10">
          <span data-print="hide" className="contents">
            <CategoryBadge slug={article.category} className="text-rise" />
          </span>

          <h1 className="mt-4 break-words font-serif text-display font-black leading-[1.06] tracking-tight text-foreground text-balance">
            {article.title}
          </h1>
          <p className="mt-4 break-words text-lg leading-relaxed text-muted-foreground max-w-2xl">
            {article.excerpt}
          </p>

          {/* ── Author & meta ──
              Byline hanya untuk artikel redaksi. Berita dari penerbit luar tidak
              punya byline, jadi grup meta memakai flex-1 + justify-between supaya
              tanggal rata kiri dan estimasi baca rata kanan, mengisi lebar kotak. */}
          <div
            className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-border bg-card px-4 py-3.5 shadow-card sm:px-5"
            data-print={article.sourceName ? 'hide' : undefined}
          >
            {!article.sourceName && (
              <p className="min-w-0 break-words text-sm font-bold leading-snug text-foreground">
                {article.author.name}
              </p>
            )}

            <div
              className="flex flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[0.6875rem] font-bold uppercase tracking-[0.08em] text-muted-foreground"
              data-print="hide"
            >
              <span className="flex items-center gap-1.5" data-print="hide">
                <Clock className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden />
                {article.readTime} {t('mnt baca')}
              </span>
            </div>
          </div>

          {/* ── Action buttons ── */}
          <div className="mt-4 flex items-center gap-2 flex-wrap" data-print="hide">
            <PrintButton />
          </div>
        </header>
      </Container>

      {/* ── Hero image ── */}
      <Container size="narrow">
        <div className="relative aspect-[16/9] overflow-hidden rounded-2xl bg-muted shadow-lift">
          <MediaThumbnail
            src={article.thumbnailUrl}
            alt={article.thumbnailAlt}
            sizes="(max-width: 768px) 100vw, 820px"
            className="object-cover"
            priority
          />
        </div>
        <p className="mt-2.5 text-xs text-muted-foreground text-center">
          {article.thumbnailAlt}
        </p>
      </Container>

      {/* ── Article body + sidebar ── */}
      <Container className="py-12">
        <div className="grid gap-10 lg:grid-cols-3">
          {/* Main content */}
          <div className="min-w-0 lg:col-span-2">
            <ArticleBody content={article.content} />

            {/* Tags */}
            {article.tags.length > 0 && (
              <div className="mt-10 rounded-xl border border-border bg-card p-5 shadow-card" data-print="hide">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    <Tag className="h-3.5 w-3.5" aria-hidden />
                    {t('Tag:')}
                  </span>
                  {article.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-border px-3 py-1 text-xs font-medium text-foreground"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>
            )}

          </div>

          {/* Sidebar */}
          <div className="lg:col-span-1" data-print="hide">
            <div className="sticky top-24">
              <Suspense fallback={<SidebarSkeleton />}>
                <Sidebar />
              </Suspense>
            </div>
          </div>
        </div>
      </Container>

      {/* ── Related news ── */}
      <div data-print="hide">
        <Suspense fallback={null}>
          <RelatedNewsSection article={article} lang={lang} />
        </Suspense>
      </div>
    </article>
  );
}
