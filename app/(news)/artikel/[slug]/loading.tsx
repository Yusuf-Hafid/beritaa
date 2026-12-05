import { Container } from '@/components/ui/container';
import { SidebarSkeleton, Skeleton } from '@/components/ui/skeleton';

/**
 * Kerangka halaman artikel.
 *
 * Lebar kolom mengikuti Container narrow pada header/gambar dan grid 3 kolom
 * pada badan artikel, jadi konten asli mengisi ruang yang sama.
 */
export default function ArticleLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat artikel">
      {/* ── Breadcrumb ── */}
      <div className="border-b border-border bg-muted/40">
        <Container>
          <div className="py-4">
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
        </Container>
      </div>

      {/* ── Article header ── */}
      <Container size="narrow">
        <header className="py-10">
          <Skeleton className="h-6 w-24 rounded-full" />
          <Skeleton className="mt-4 h-10 w-full" />
          <Skeleton className="mt-2 h-10 w-4/5" />
          <Skeleton className="mt-4 h-4 w-full max-w-2xl" />
          <Skeleton className="mt-2 h-4 w-3/4 max-w-2xl" />

          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border border-border bg-card px-4 py-3.5 shadow-card sm:px-5">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="ml-auto h-3 w-28" />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Skeleton className="h-9 w-24 rounded-lg" />
          </div>
        </header>
      </Container>

      {/* ── Hero image ── */}
      <Container size="narrow">
        <Skeleton className="aspect-[16/9] w-full rounded-2xl" />
        <Skeleton className="mx-auto mt-2.5 h-3 w-72 max-w-full" />
      </Container>

      {/* ── Article body + sidebar ── */}
      <Container className="py-12">
        <div className="grid gap-10 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-11/12" />
              </div>
            ))}
          </div>

          <div className="lg:col-span-1">
            <div className="sticky top-24">
              <SidebarSkeleton />
            </div>
          </div>
        </div>
      </Container>

      {/* ── Related news ── */}
      <div className="py-10">
        <Container>
          <Skeleton className="h-8 w-48" />
          <div className="mt-6 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="space-y-3">
                <Skeleton className="aspect-[16/10] w-full rounded-lg" />
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-3/4" />
              </div>
            ))}
          </div>
        </Container>
      </div>
    </div>
  );
}
