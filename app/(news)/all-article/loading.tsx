import { Container } from '@/components/ui/container';
import { Breadcrumb } from '@/components/layout/breadcrumb';

export default function AllArticleLoading() {
  return (
    <>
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
          <div className="h-5 w-48 animate-pulse rounded bg-muted" aria-hidden />
          <div className="h-4 w-24 animate-pulse rounded bg-muted" aria-hidden />
        </div>

        <div
          className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
          aria-hidden
        >
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="rounded-xl border border-border bg-card p-4 shadow-card"
            >
              <div className="aspect-[16/10] w-full animate-pulse rounded-lg bg-muted" />
              <div className="mt-3 h-5 w-20 animate-pulse rounded bg-muted" />
              <div className="mt-2.5 h-5 w-full animate-pulse rounded bg-muted" />
              <div className="mt-1.5 h-5 w-4/5 animate-pulse rounded bg-muted" />
              <div className="mt-2 h-3 w-full animate-pulse rounded bg-muted" />
              <div className="mt-1.5 h-3 w-2/3 animate-pulse rounded bg-muted" />
            </div>
          ))}
        </div>
      </Container>
    </>
  );
}
