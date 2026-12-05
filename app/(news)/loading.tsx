import { Container } from '@/components/ui/container';
import {
  CategorySectionSkeleton,
  SidebarSkeleton,
  Skeleton,
} from '@/components/ui/skeleton';

/**
 * Kerangka beranda.
 *
 * Padding, grid, dan lebar kolom mengikuti `app/(news)/page.tsx` supaya tidak
 * ada pergeseran layout saat konten asli selesai dimuat.
 */
export default function HomeLoading() {
  return (
    <div aria-busy="true" aria-label="Memuat beranda">
      {/* ── Hero ── */}
      <section className="pb-4 pt-8 sm:pt-10">
        <Container>
          <div className="space-y-8">
            <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
              <div className="lg:col-span-7">
                <Skeleton className="aspect-[16/10] w-full rounded-lg sm:aspect-[16/9]" />
              </div>

              <div className="lg:col-span-5">
                <div className="flex h-full flex-col rounded-2xl border border-border bg-card p-5 shadow-card sm:p-6">
                  <div className="flex items-center justify-between border-b border-border pb-4">
                    <Skeleton className="h-7 w-28 rounded-full" />
                    <Skeleton className="h-3 w-16" />
                  </div>
                  <div className="mt-4 flex flex-1 flex-col divide-y divide-border/60">
                    {[0, 1, 2, 3].map((index) => (
                      <div
                        key={index}
                        className="grid grid-cols-[2rem_1fr] gap-3 py-4 first:pt-0"
                      >
                        <Skeleton className="h-6 w-5" />
                        <div className="space-y-2">
                          <Skeleton className="h-4 w-full" />
                          <Skeleton className="h-4 w-2/3" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid overflow-hidden rounded-2xl border border-border bg-card shadow-card sm:grid-cols-3">
              {[0, 1, 2].map((index) => (
                <div key={index} className="space-y-3 p-5 sm:p-6">
                  <Skeleton className="h-3 w-8" />
                  <Skeleton className="h-5 w-full" />
                  <Skeleton className="h-4 w-4/5" />
                </div>
              ))}
            </div>
          </div>
        </Container>
      </section>

      {/* ── Economy slider ── */}
      <div className="border-y border-border/40 bg-muted/30 py-12">
        <Container>
          <div className="slider border border-border/80">
            <div className="border-b border-white/10 bg-black/20 px-5 py-5 sm:px-7 sm:py-6 lg:px-9">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <Skeleton className="h-3 w-28 bg-white/20" />
                  <Skeleton className="mt-2 h-8 w-56 bg-white/15" />
                </div>
                <Skeleton className="h-9 w-24 rounded-lg bg-white/10" />
              </div>
            </div>
            <div className="min-h-[440px] sm:min-h-[480px] lg:min-h-[520px]" />
          </div>
        </Container>
      </div>

      {/* ── Market dashboard ── */}
      <div className="border-b border-border/40 py-12">
        <Container>
          <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="flex items-center gap-3">
                <Skeleton className="h-9 w-9 rounded-lg" />
                <div>
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="mt-1.5 h-6 w-40" />
                </div>
              </div>
              <Skeleton className="h-9 w-28 rounded-full" />
            </div>
            <div className="grid gap-5 p-4 sm:p-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <Skeleton className="h-9 w-56 rounded-full" />
                <Skeleton className="h-[260px] w-full rounded-lg" />
              </div>
              <div className="space-y-2 lg:col-span-5">
                {[0, 1, 2, 3, 4].map((index) => (
                  <Skeleton key={index} className="h-[3.25rem] rounded-xl" />
                ))}
              </div>
            </div>
          </div>
        </Container>
      </div>

      {/* ── Konten utama + sidebar ── */}
      <Container className="py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-8">
            <div className="divide-y divide-border">
              {[0, 1, 2, 3].map((index) => (
                <CategorySectionSkeleton key={index} />
              ))}
            </div>
          </div>

          <div className="lg:col-span-4">
            <div className="sticky top-24">
              <SidebarSkeleton />
            </div>
          </div>
        </div>
      </Container>
    </div>
  );
}
