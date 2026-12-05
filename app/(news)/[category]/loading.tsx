import { Container } from '@/components/ui/container';
import {
  ArticleGridSkeleton,
  SidebarSkeleton,
  Skeleton,
} from '@/components/ui/skeleton';

/**
 * Kerangka halaman kategori.
 *
 * Hero memakai latar gelap seperti header kategori asli, dan grid artikel
 * memakai dua kolom yang sama supaya tidak ada pergeseran layout.
 */
export default function CategoryLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat kategori">
      {/* ── Category hero header ── */}
      <div className="relative overflow-hidden border-b border-border bg-neutral-900">
        <Container>
          <div className="py-6">
            <Skeleton className="h-3 w-40 bg-white/15" />
          </div>
          <div className="relative pb-10 pt-2">
            <Skeleton className="h-3 w-24 bg-white/20" />
            <Skeleton className="mt-3 h-12 w-64 max-w-full bg-white/20" />
            <Skeleton className="mt-4 h-4 w-full max-w-2xl bg-white/10" />
            <Skeleton className="mt-2 h-4 w-3/4 max-w-xl bg-white/10" />
            <div className="mt-6 flex flex-wrap gap-2">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton
                  key={index}
                  className="h-9 w-24 rounded-full bg-white/10"
                />
              ))}
            </div>
          </div>
        </Container>
      </div>

      {/* ── Articles + sidebar ── */}
      <Container className="py-12">
        <div className="grid gap-10 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <ArticleGridSkeleton count={6} />
          </div>

          <div className="lg:col-span-1">
            <div className="sticky top-24">
              <SidebarSkeleton />
            </div>
          </div>
        </div>
      </Container>
    </div>
  );
}
