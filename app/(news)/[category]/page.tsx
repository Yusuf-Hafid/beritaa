import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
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
import type { Article, CategorySlug } from '@/lib/types';

interface CategoryPageProps {
  params: Promise<{ category: string }>;
  searchParams: Promise<{ topik?: string | string[] }>;
}

interface SubTopikItem {
  label: string;
  slug: string;
  keywords: string[];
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

const subTopikMap: Record<string, SubTopikItem[]> = {
  nasional: [
    { label: 'Politik', slug: 'politik', keywords: ['politik', 'partai', 'pemilu', 'dpr', 'presiden', 'menteri', 'kabinet'] },
    { label: 'Pemerintahan', slug: 'pemerintahan', keywords: ['pemerintah', 'pemprov', 'gubernur', 'kementerian', 'birokrasi', 'asn'] },
    { label: 'Daerah', slug: 'daerah', keywords: ['daerah', 'provinsi', 'kabupaten', 'kota', 'pemda'] },
    { label: 'Bencana', slug: 'bencana', keywords: ['bencana', 'gempa', 'banjir', 'longsor', 'erupsi', 'kebakaran', 'bnpb'] },
  ],
  internasional: [
    { label: 'Diplomasi', slug: 'diplomasi', keywords: ['diplomasi', 'duta besar', 'kedutaan', 'pbb', 'ktt', 'delegasi'] },
    { label: 'ASEAN', slug: 'asean', keywords: ['asean', 'asia tenggara'] },
    { label: 'Konflik', slug: 'konflik', keywords: ['konflik', 'perang', 'serangan', 'militer', 'gencatan senjata'] },
    { label: 'Bantuan', slug: 'bantuan', keywords: ['bantuan', 'kemanusiaan', 'pengungsi', 'relawan'] },
  ],
  ekonomi: [
    { label: 'Pasar', slug: 'pasar', keywords: ['pasar', 'saham', 'ihsg', 'rupiah', 'kurs', 'inflasi', 'obligasi'] },
    { label: 'Bisnis', slug: 'bisnis', keywords: ['bisnis', 'perusahaan', 'investasi', 'emiten', 'startup'] },
    { label: 'Keuangan', slug: 'keuangan', keywords: ['bank', 'kredit', 'pajak', 'ojk', 'suku bunga'] },
    { label: 'UMKM', slug: 'umkm', keywords: ['umkm', 'usaha kecil', 'wirausaha', 'koperasi'] },
  ],
  olahraga: [
    { label: 'Sepak Bola', slug: 'sepak-bola', keywords: ['sepak bola', 'sepakbola', 'liga', 'persib', 'persija', 'madrid', 'manchester', 'pelatih', 'gol'] },
    { label: 'Bulutangkis', slug: 'bulutangkis', keywords: ['bulu tangkis', 'bulutangkis', 'badminton', 'pbsi', 'minton', 'gregoria', 'jonatan', 'ginting'] },
    { label: 'F1', slug: 'f1', keywords: ['f1', 'formula 1', 'formula satu', 'grand prix', 'verstappen', 'hamilton', 'ferrari'] },
    { label: 'Olimpiade', slug: 'olimpiade', keywords: ['olimpiade', 'olympic', 'sea games', 'asian games', 'pesta olahraga'] },
  ],
  teknologi: [
    { label: 'Startup', slug: 'startup', keywords: ['startup', 'unicorn', 'pendanaan', 'investor'] },
    { label: 'AI', slug: 'ai', keywords: ['ai', 'kecerdasan buatan', 'artificial intelligence', 'chatgpt', 'gemini'] },
    { label: 'Gadget', slug: 'gadget', keywords: ['ponsel', 'iphone', 'android', 'laptop', 'huawei', 'samsung'] },
    { label: 'Internet', slug: 'internet', keywords: ['internet', 'siber', 'media sosial', 'aplikasi', 'online'] },
  ],
  hiburan: [
    { label: 'Film', slug: 'film', keywords: ['film', 'bioskop', 'sinema', 'sutradara', 'aktor', 'aktris'] },
    { label: 'Musik', slug: 'musik', keywords: ['konser', 'album', 'penyanyi', 'band', 'lagu'] },
    { label: 'Selebritas', slug: 'selebritas', keywords: ['selebritas', 'seleb', 'artis', 'selebgram'] },
    { label: 'Streaming', slug: 'streaming', keywords: ['netflix', 'disney', 'vidio', 'serial', 'series'] },
  ],
  'gaya-hidup': [
    { label: 'Kesehatan', slug: 'kesehatan', keywords: ['kesehatan', 'sehat', 'penyakit', 'dokter', 'rumah sakit', 'gizi'] },
    { label: 'Kuliner', slug: 'kuliner', keywords: ['makanan', 'resep', 'restoran', 'masakan', 'kopi'] },
    { label: 'Travel', slug: 'travel', keywords: ['wisata', 'liburan', 'destinasi', 'hotel', 'penerbangan'] },
    { label: 'Fashion', slug: 'fashion', keywords: ['mode', 'busana', 'outfit', 'denim'] },
  ],
  hukum: [
    { label: 'Putusan', slug: 'putusan', keywords: ['putusan', 'vonis', 'sidang', 'hakim', 'pengadilan', 'mahkamah'] },
    { label: 'Regulasi', slug: 'regulasi', keywords: ['aturan', 'undang-undang', 'peraturan', 'kebijakan'] },
    { label: 'Advokasi', slug: 'advokasi', keywords: ['pengacara', 'kuasa hukum', 'bantuan hukum'] },
    { label: 'Kriminal', slug: 'kriminal', keywords: ['tersangka', 'polisi', 'kejaksaan', 'korupsi'] },
  ],
};

/** Cocokkan kata kunci sebagai kata utuh, agar "AI" tidak menangkap "pakai". */
function matchesKeyword(haystack: string, keyword: string) {
  const text = haystack.toLowerCase();
  const needle = keyword.toLowerCase();
  const isBoundary = (char: string) => !/[a-z0-9]/.test(char);

  let from = 0;
  for (;;) {
    const at = text.indexOf(needle, from);
    if (at === -1) return false;
    const before = at === 0 ? '' : text.charAt(at - 1);
    const after = text.charAt(at + needle.length);
    if (isBoundary(before) && isBoundary(after)) return true;
    from = at + 1;
  }
}

function filterBySubTopik(articles: Article[], topik: SubTopikItem) {
  return articles.filter((article) => {
    const haystack = [article.title, article.excerpt, ...article.tags].join(' ');
    return topik.keywords.some((keyword) => matchesKeyword(haystack, keyword));
  });
}

interface CategoryArticlesProps {
  category: CategorySlug;
  lang: string;
  t: Translator;
  topik?: SubTopikItem;
}

/**
 * Daftar artikel dimuat terpisah dari header kategori, jadi judul, deskripsi,
 * dan pill topik tampil lebih dulu sementara artikel menyusul.
 */
async function CategoryArticles({ category, lang, t, topik }: CategoryArticlesProps) {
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

  const visible = topik ? filterBySubTopik(articles, topik) : articles;

  // Subkategori yang belum punya berita tetap memberi pesan yang jelas.
  if (visible.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-16 text-center">
        <p className="text-base font-semibold text-foreground">
          {t('Maaf, belum ada berita untuk subkategori ini...')}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {t('Silakan pilih subkategori lain atau kembali lagi nanti.')}
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {visible.map((article, index) => (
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

export default async function CategoryPage({ params, searchParams }: CategoryPageProps) {
  const { category: categorySlug } = await params;
  const { topik: topikParam } = await searchParams;
  const { lang, t } = await getServerI18n();
  const category = getCategory(categorySlug);
  if (!category) notFound();

  const subTopiks = subTopikMap[categorySlug] ?? [];
  const topikSlug = Array.isArray(topikParam) ? topikParam[0] : topikParam;
  const activeTopik = subTopiks.find((item) => item.slug === topikSlug);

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
                {subTopiks.map((item) => {
                  const isActive = activeTopik?.slug === item.slug;
                  return (
                    <Link
                      key={item.slug}
                      href={
                        isActive
                          ? '/' + category.slug
                          : '/' + category.slug + '?topik=' + item.slug
                      }
                      role="listitem"
                      aria-current={isActive ? 'true' : undefined}
                      className={cn(
                        'cursor-pointer rounded-full px-4 py-2 text-xs font-extrabold uppercase tracking-[0.1em] transition-colors',
                        isActive
                          ? 'bg-white text-neutral-900 shadow-lg'
                          : 'border border-white/20 text-white/85 hover:border-white/50 hover:text-white'
                      )}
                    >
                      {t(item.label)}
                    </Link>
                  );
                })}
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
            <Suspense
              key={activeTopik?.slug ?? 'semua'}
              fallback={<ArticleGridSkeleton count={6} />}
            >
              <CategoryArticles
                category={category.slug}
                lang={lang}
                t={t}
                topik={activeTopik}
              />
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
