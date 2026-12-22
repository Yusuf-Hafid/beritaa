import type { Metadata } from 'next';
import { Newspaper } from 'lucide-react';
import { Container } from '@/components/ui/container';
import { Breadcrumb } from '@/components/layout/breadcrumb';
import { ArticleCard } from '@/components/news/article-card';
import { getAllArticles } from '@/lib/get-articles';
import { getServerI18n } from '@/lib/i18n/server';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Semua Artikel',
  description: 'Kumpulan berita terbaru KABARLOKA dari seluruh kategori.',
  alternates: {
    canonical: '/all-article',
  },
};

export default async function AllArticlePage() {
  const { lang } = await getServerI18n();
  const articles = await getAllArticles(lang);
  const categoryCount = new Set(articles.map((article) => article.category)).size;

  return (
    <>
      {/* ── Page hero ── */}
      <div
        className="relative overflow-hidden border-b border-border"
        style={{
          background:
            'linear-gradient(135deg, hsl(222 24% 8%) 0%, hsl(210 40% 26%) 100%)',
        }}
      >
        <Container>
          <Breadcrumb items={[{ label: 'Semua Artikel' }]} />
          <div className="relative pb-10 pt-2">
            <p className="eyebrow text-white/70">Indeks Berita</p>
            <h1 className="mt-2 font-serif text-display font-black tracking-tight text-white">
              Semua Artikel
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-white/80">
              Berita terbaru dari seluruh kategori KABARLOKA, diurutkan dari
              yang paling baru.
            </p>
          </div>
        </Container>
      </div>

      <Container className="py-10 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <Newspaper className="h-4 w-4 text-brand" aria-hidden />
            {articles.length} artikel dari {categoryCount} kategori
          </p>
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Urut terbaru
          </p>
        </div>

        {articles.length > 0 ? (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map((article, index) => (
              <ArticleCard
                key={article.id}
                article={article}
                priority={index < 3}
                loading={index < 3 ? 'eager' : undefined}
              />
            ))}
          </div>
        ) : (
          <p className="mt-10 rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
            Belum ada artikel yang bisa ditampilkan saat ini.
          </p>
        )}
      </Container>
    </>
  );
}
