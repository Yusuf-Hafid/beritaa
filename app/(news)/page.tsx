import { Suspense } from 'react';
import { Container } from '@/components/ui/container';
import {
  CategorySectionSkeleton,
  SidebarSkeleton,
} from '@/components/ui/skeleton';
import { HeroStory } from '@/components/news/hero-story';
import {
  EconomySlider,
  type EconomySlide,
} from '@/components/news/economy-slider';
import { CategorySection } from '@/components/news/category-section';
import { Sidebar } from '@/components/news/sidebar';
import { MarketDashboard } from '@/components/market-dashboard';
import { Reveal } from '@/components/shared/reveal';
import { getHomepageArticles } from '@/lib/get-articles';
import { getServerI18n } from '@/lib/i18n/server';
import type { CategorySlug } from '@/lib/types';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  alternates: {
    canonical: '/',
  },
};

export default async function HomePage() {
  const { lang, t } = await getServerI18n();
  const allArticles = await getHomepageArticles(lang);

  if (allArticles.length === 0) {
    return (
      <Container className="py-16">
        <div className="rounded-2xl border border-dashed border-border p-12 text-center">
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t(
              'Belum ada berita yang bisa ditampilkan saat ini. Silakan muat ulang beberapa saat lagi.',
            )}
          </p>
        </div>
      </Container>
    );
  }

  const featured = allArticles.filter((article) => article.isFeatured);

  const lead = featured[0] ?? allArticles[0];
  const byLatest = [...allArticles].sort(
    (a, b) =>
      new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );
  const subStories = byLatest
    .filter((article) => article.id !== lead.id)
    .slice(0, 4);
  const subStoryIds = new Set(subStories.map((article) => article.id));
  const stripStories = byLatest
    .filter(
      (article) =>
        article.id !== lead.id && !subStoryIds.has(article.id),
    )
    .slice(0, 3);

  const homeCategories: CategorySlug[] = [
    'nasional',
    'ekonomi',
    'olahraga',
    'teknologi',
  ];

  const economyArticles = allArticles.filter(
    (article) => article.category === 'ekonomi',
  );
  const economySlides: EconomySlide[] = (
    economyArticles.length > 0 ? economyArticles : allArticles
  )
    .slice(0, 4)
    .map((article) => ({
      id: article.id,
      slug: article.slug,
      title: article.title,
      excerpt: article.excerpt,
      category: article.category,
      thumbnailUrl: article.thumbnailUrl,
      thumbnailAlt: article.thumbnailAlt,
      publishedAt: article.publishedAt,
      readTime: article.readTime,
    }));

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: 'KABARLOKA',
        url: 'https://kabarloka.vercel.app/',
        inLanguage: 'id',
        description: 'KABARLOKA adalah portal berita Indonesia yang menyajikan liputan terkini, akurat, dan mendalam seputar nasional, internasional, ekonomi, olahraga, teknologi, dan hiburan. Sebagai media berita indo yang berkomitmen pada verifikasi dan kecepatan, KABARLOKA menghadirkan informasi terpercaya untuk pembaca di seluruh nusantara.',
        potentialAction: {
          '@type': 'SearchAction',
          target: 'https://kabarloka.vercel.app/?q={search_term_string}',
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'NewsMediaOrganization',
        name: 'KABARLOKA',
        url: 'https://kabarloka.vercel.app/',
        description: 'KABARLOKA adalah portal berita Indonesia yang menyajikan liputan terkini, akurat, dan mendalam seputar nasional, internasional, ekonomi, olahraga, teknologi, dan hiburan. Sebagai media berita indo yang berkomitmen pada verifikasi dan kecepatan, KABARLOKA menghadirkan informasi terpercaya untuk pembaca di seluruh nusantara.',
        logo: {
          '@type': 'ImageObject',
          url: 'https://kabarloka.vercel.app/kabarloka.svg',
        },
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {/* ── Hero ── */}
      <section className="pb-4 pt-8 sm:pt-10">
        <Container>
          {/* Tanpa Reveal: hero adalah elemen LCP, jadi harus terlihat sejak paint pertama. */}
          <HeroStory
            lead={lead}
            subStories={subStories}
            stripStories={stripStories}
          />
        </Container>
      </section>

      {/* ── Economy Slider ── */}
      <div className="py-12 bg-muted/30 border-y border-border/40">
        <Container>
          <Reveal>
            <EconomySlider slides={economySlides} />
          </Reveal>
        </Container>
      </div>

      {/* ── Market dashboard ── */}
      <div className="border-b border-border/40 py-12">
        <Container>
          <Reveal>
            <MarketDashboard />
          </Reveal>
        </Container>
      </div>

      {/* ── Main content + sidebar ── */}
      <Container className="py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-10">
          {/* Main categories */}
          <div className="lg:col-span-8">
            <div className="divide-y divide-border">
              {homeCategories.map((slug, index) => (
                <Suspense key={slug} fallback={<CategorySectionSkeleton />}>
                  <Reveal delay={index * 60}>
                    <CategorySection categorySlug={slug} index={index} />
                  </Reveal>
                </Suspense>
              ))}
            </div>
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-4">
            <div className="sticky top-24">
              <Suspense fallback={<SidebarSkeleton />}>
                <Reveal delay={120}>
                  <Sidebar />
                </Reveal>
              </Suspense>
            </div>
          </div>
        </div>
      </Container>
    </>
  );
}
