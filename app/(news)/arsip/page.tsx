import type { Metadata } from 'next';
import Link from 'next/link';
import { Newspaper } from 'lucide-react';
import { Container } from '@/components/ui/container';
import { Breadcrumb } from '@/components/layout/breadcrumb';
import { getAllArticles } from '@/lib/get-articles';
import { getCategory } from '@/data/categories';
import { articleHref } from '@/lib/article-route';

export const metadata: Metadata = {
  title: 'Arsip',
  description:
    'Arsip pemberitaan KABARLOKA, lengkap dengan kategori.',
  alternates: {
    canonical: '/arsip',
  },
};

export default async function ArsipPage() {
  const sorted = (await getAllArticles())
    .filter((article) => articleHref(article.slug) !== null)
    .sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
    );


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
          <Breadcrumb items={[{ label: 'Arsip' }]} />
          <div className="relative pb-10 pt-2">
            <p className="eyebrow text-white/70">Indeks Pemberitaan</p>
            <h1 className="mt-2 font-serif text-display font-black tracking-tight text-white">
              Arsip
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-white/80">
              Seluruh artikel yang telah terbit, dikelompokkan per bulan. Gunakan
              halaman kategori untuk menelusuri topik tertentu.
            </p>
          </div>
        </Container>
      </div>

      <Container className="py-14">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
            <Newspaper className="h-4 w-4 text-brand" aria-hidden />
            {sorted.length} artikel dalam arsip
          </p>
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Urut terbaru
          </p>
        </div>

        <ul className="mt-8 divide-y divide-border rounded-2xl border border-border bg-card shadow-card">
          {sorted.map((article) => {
            const category = getCategory(article.category);
            const href = articleHref(article.slug);
            if (!href) return null;

            return (
              <li key={article.id}>
                <Link
                  href={href}
                  className="group flex flex-col gap-1.5 px-5 py-4 transition-colors hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                >
                  <div className="min-w-0">
                    <p className="text-[0.625rem] font-extrabold uppercase tracking-[0.12em] text-brand">
                      {category?.name ?? 'Berita'}
                    </p>
                    <p className="mt-1 line-clamp-2 font-serif text-base font-bold leading-snug text-foreground transition-colors group-hover:text-brand">
                      {article.title}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>

        {sorted.length === 0 && (
          <p className="mt-10 rounded-2xl border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
            Belum ada artikel yang diarsipkan.
          </p>
        )}

        <p className="mt-12 text-sm leading-relaxed text-muted-foreground">
          Butuh artikel tertentu? Gunakan{' '}
          <Link href="/" className="font-bold text-brand hover:text-brand-dark">
            pencarian di beranda
          </Link>{' '}
          atau{' '}
          <Link href="/kontak" className="font-bold text-brand hover:text-brand-dark">
            hubungi redaksi
          </Link>{' '}
          untuk permintaan arsip khusus.
        </p>
      </Container>
    </>
  );
}
