import { cn } from '@/lib/utils';

interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'text' | 'rect' | 'circle';
  width?: string;
  height?: string;
}

export function Skeleton({ variant = 'rect', className, style, ...props }: SkeletonProps) {
  const variantClass =
    variant === 'circle'
      ? 'rounded-full'
      : variant === 'text'
        ? 'h-4 rounded-sm'
        : 'rounded-md';

  return (
    <div
      className={cn('animate-pulse bg-line', variantClass, className)}
      style={style}
      aria-hidden
      {...props}
    />
  );
}

export function ArticleCardSkeleton() {
  return (
    <div className="space-y-2">
      <Skeleton className="h-44 w-full" />
      <Skeleton className="h-3 w-20" />
      <Skeleton className="h-5 w-full" />
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-3 w-32" />
    </div>
  );
}

/**
 * Panel daftar di sidebar (Terpopuler / Rekomendasi).
 *
 * Tinggi baris mengikuti item asli supaya kolom sidebar tidak melompat saat
 * konten selesai dimuat.
 */
export function SidebarListSkeleton({
  rows = 5,
  withThumb = false,
}: {
  rows?: number;
  withThumb?: boolean;
}) {
  return (
    <section
      className="overflow-hidden rounded-2xl border border-border bg-card shadow-card"
      aria-hidden
    >
      <div className="flex items-center justify-between gap-2 bg-neutral-900 px-5 py-3">
        <Skeleton className="h-3 w-28 bg-white/20" />
        <Skeleton className="h-3 w-16 bg-white/10" />
      </div>
      <div className="divide-y divide-border/60 px-5">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className={
              withThumb
                ? 'grid grid-cols-[4.5rem_1fr] gap-3 py-3.5'
                : 'grid grid-cols-[2rem_1fr] gap-3 py-3.5'
            }
          >
            {withThumb ? (
              <Skeleton className="aspect-[4/3] w-full rounded-lg" />
            ) : (
              <Skeleton className="h-7 w-6" />
            )}
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-3/5" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Sidebar beranda/kategori/artikel: Terpopuler, Rekomendasi, Topik Populer. */
export function SidebarSkeleton() {
  return (
    <aside className="space-y-8" aria-hidden>
      <SidebarListSkeleton rows={5} />
      <SidebarListSkeleton rows={3} withThumb />
      <section className="space-y-3">
        <Skeleton className="h-3 w-28" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="h-7 w-24 rounded-full" />
          ))}
        </div>
      </section>
    </aside>
  );
}

/** Grid kartu artikel dua kolom untuk halaman kategori. */
export function ArticleGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2" aria-hidden>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="space-y-3">
          <Skeleton className="aspect-[16/10] w-full rounded-lg" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

/** Kerangka satu seksi kategori di beranda. */
export function CategorySectionSkeleton() {
  return (
    <section className="py-12" aria-hidden>
      <div className="section-divider pb-4">
        <div className="flex items-end justify-between gap-4 pt-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-lg" />
            <div>
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-1.5 h-7 w-40" />
            </div>
          </div>
          <Skeleton className="h-8 w-28 rounded-full" />
        </div>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <div className="grid overflow-hidden rounded-xl border border-border bg-card shadow-card sm:grid-cols-2">
            <Skeleton className="aspect-[16/10] w-full rounded-none sm:aspect-auto sm:h-full" />
            <div className="space-y-3 p-5">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-card">
          <Skeleton className="h-3 w-24" />
          <div className="mt-3 divide-y divide-border/60">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="space-y-2 py-2.5 first:pt-0 last:pb-0">
                <Skeleton className="h-3.5 w-full" />
                <Skeleton className="h-3.5 w-3/4" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function ArticleListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-5">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex gap-4">
          <Skeleton className="h-20 w-28 flex-shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}
