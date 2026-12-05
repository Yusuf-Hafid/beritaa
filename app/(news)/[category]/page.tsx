import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Container } from '@/components/ui/container';
import {
  ArticleGridSkeleton,
  SidebarSkeleton,
} from '@/components/ui/skeleton';
import { Breadcrumb } from '@/components/layout/breadcrumb';
import { ArticleCard } from '@/components/news/article-card';
import { Sidebar } from '@/components/news/sidebar';
import { getCategory, categories } from '@/data/categories';
import { getArticlesByCategory } from '@/lib/get-articles';
import { getServerI18n } from '@/lib/i18n/server';
import type { Translator } from '@/lib/i18n/translator';
import { cn } from '@/lib/utils';
import type { CategorySlug } from '@/lib/types';

interface CategoryPageProps {
  params: Promise<{ category: string }>;
}

export const revalidate = 60;

export function generateStaticParams() {
  return categories.map((c) => ({ category: c.slug }));
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { category: categorySlug } = await params;
  const category = getCategory(categorySlug);
  if (!category) return {};
  return {
    title: `${category.name} — Berita Terkini`,
    description: category.description,
    keywords: ['berita', 'indo', 'kabarloka', category.name.toLowerCase(), 'berita ' + category.name.toLowerCase()],
    alternates: {
      canonical: `/${category.slug}`,
    },
    openGraph: {
      title: `${category.name} — Berita Terkini | KABARLOKA`,
      description: category.description,
      type: 'website',
      url: `https://kabarloka.vercel.app/${category.slug}`,
      siteName: 'KABARLOKA',
      locale: 'id_ID',
    },
    twitter: {
      card: 'summary_large_image',
      title: `${category.name} — Berita Terkini | KABARLOKA`,
      description: category.description,
    },
  };
}

const subTopikMap: Record<string, string[]> = {
  nasional: ['Politik', 'Pemerintahan', 'Daerah', 'Bencana'],
  internasional: ['Diplomasi', 'ASEAN', 'Konflik', 'Bantuan'],
  ekonomi: ['Pasar', 'Bisnis', 'Keuangan', 'UMKM'],
  olahraga: ['Sepak Bola', 'Bulutangkis', 'F1', 'Olimpiade'],
  teknologi: ['Startup', 'AI', 'Gadget', 'Internet'],
  hiburan: ['Film', 'Musik', 'Selebritas', 'Streaming'],
  'gaya-hidup': ['Kesehatan', 'Kuliner', 'Travel', 'Fashion'],
  hukum: ['Putusan', 'Regulasi', 'Advokasi', 'Kriminal'],
};

interface CategoryArticlesProps {
  category: CategorySlug;
  lang: string;
  t: Translator;
}

/**
 * Daftar artikel dimuat terpisah dari header kategori, jadi judul, deskripsi,
 * dan pill topik tampil lebih dulu sementara artikel menyusul.
 */
async function CategoryArticles({ category, lang, t }: CategoryArticlesProps) {
  const articles = await getArticlesByCategory(category, lang);

  if (articles.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-16 text-center">
        <p className="text-muted-foreground">
          {t('Belum ada artikel di kategori ini. Silakan kembali nanti.')}
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {articles.map((article, index) => (
        <ArticleCard
          key={article.id}
          article={article}
          variant="default"
          priority={index === 0}
        />
      ))}
    </div>
  );
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { category: categorySlug } = await params;
  const { lang, t } = await getServerI18n();
  const category = getCategory(categorySlug);
  if (!category) notFound();

  const subTopiks = subTopikMap[categorySlug] ?? [];

  return (
    <>
      {/* ── Category hero header ── */}
      <div
        className="relative overflow-hidden border-b border-border"
        style={{
          background: `linear-gradient(135deg, hsl(222 24% 8%) 0%, ${category.color} 100%)`,
        }}
      >
        {/* Noise texture overlay */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              'url("data:image/svg+xml,%3Csvg width=\'100\' height=\'100\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'noise\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.85\' numOctaves=\'4\' /%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23noise)\' /%3E%3C/svg%3E")',
          }}
          aria-hidden
        />

        <Container>
          <Breadcrumb items={[{ label: t(category.name) }]} />
          <div className="relative pb-10 pt-2">
            {/* Category label */}
            <p className="eyebrow text-white/70">{t('Kategori Berita')}</p>

            {/* Category name */}
            <h1 className="mt-2 font-serif text-display font-black tracking-tight text-white">
              {t(category.name)}
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-white/80">
              {t(category.description)}
            </p>

            {/* Sub-topic pills */}
            {subTopiks.length > 0 && (
              <div
                className="mt-6 flex flex-wrap gap-2"
                role="list"
                aria-label={t('Topik')}
              >
                {subTopiks.map((topik, idx) => (
                  <span
                    key={topik}
                    role="listitem"
                    className={cn(
                      'rounded-full px-4 py-2 text-xs font-extrabold uppercase tracking-[0.1em]',
                      idx === 0
                        ? 'bg-white text-neutral-900 shadow-lg'
                        : 'border border-white/20 text-white/85'
                    )}
                  >
                    {topik}
                  </span>
                ))}
              </div>
            )}
          </div>
        </Container>
      </div>

      {/* ── Articles + sidebar ── */}
      <Container className="py-12">
        <div className="grid gap-10 lg:grid-cols-3">
          {/* Article grid */}
          <div className="lg:col-span-2">
            <Suspense fallback={<ArticleGridSkeleton count={6} />}>
              <CategoryArticles category={category.slug} lang={lang} t={t} />
            </Suspense>
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-1">
            <div className="sticky top-24">
              <Suspense fallback={<SidebarSkeleton />}>
                <Sidebar />
              </Suspense>
            </div>
          </div>
        </div>
      </Container>
    </>
  );
}
