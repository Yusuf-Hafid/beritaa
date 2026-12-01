'use client';

import { memo } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { Container } from '@/components/ui/container';
import { mainNav } from '@/data/menu';
import { getCategory } from '@/data/categories';
import { CategoryIcon } from '@/components/ui/category-icon';
import type { MegaMenuArticle } from '@/lib/types';
import { useI18n } from '@/components/providers/language-provider';

export function Navbar() {
  const { t } = useI18n();

  return (
    <nav aria-label="Navigasi utama" className="border-b border-line bg-paper">
      <Container>
        <ul className="flex items-center gap-1 overflow-x-auto scrollbar-hide">
          {mainNav.map((item) => {
            const isHome = item.href === '/';
            return (
              <li key={item.href} className="flex-shrink-0">
                <Link
                  href={item.href}
                  className={cn(
                    'group relative flex items-center gap-1.5 whitespace-nowrap px-3 py-3 text-sm font-semibold text-ink-soft transition-colors hover:text-brand',
                    isHome && 'text-brand',
                  )}
                >
                  {!isHome && <CategoryIcon slug={item.href.slice(1)} className="h-3.5 w-3.5" />}
                  {t(item.label)}
                  <span className="absolute inset-x-3 -bottom-px h-0.5 origin-left scale-x-0 bg-brand transition-transform group-hover:scale-x-100" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Container>
    </nav>
  );
}

interface MegaMenuItemProps {
  slug: string;
  name: string;
  articles: MegaMenuArticle[];
  active?: boolean;
}

/**
 * Panel mega menu selalu ter-mount (lihat Header), jadi re-render header saat
 * kursor berpindah kategori tidak perlu menyentuh 6 panel lain. `memo` membuat
 * hanya panel yang benar-benar berubah status aktif yang dirender ulang,
 * sehingga hover tetap ringan (INP).
 */
export const MegaMenuItem = memo(function MegaMenuItem({
  slug,
  name,
  articles,
  active = false,
}: MegaMenuItemProps) {
  const { t } = useI18n();
  const category = getCategory(slug);
  const categoryArticles = articles.slice(0, 4);
  const accent = category?.color ?? 'hsl(var(--brand))';

  return (
    <div className="w-full">
      <div className="mb-3 flex items-center gap-2 border-b border-line pb-2.5">
        <CategoryIcon slug={slug} className="h-5 w-5" style={{ color: accent }} />
        <div>
          <p className="eyebrow text-muted-warm">{t('Kategori')}</p>
          <h3 className="mt-0.5 font-serif text-lg font-bold leading-none text-ink">
            {name}
          </h3>
        </div>
        <Link
          href={`/${slug}`}
          tabIndex={active ? undefined : -1}
          className="ml-auto text-kicker font-extrabold uppercase text-teal transition-colors hover:text-brand"
        >
          {t('Lihat semua')}
        </Link>
      </div>
      {categoryArticles.length === 0 ? (
        <p className="text-sm text-muted-warm">
          {t('Belum ada artikel di kategori ini.')}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {categoryArticles.map((article) => (
            <Link
              key={article.id}
              href={`/artikel/${article.slug}`}
              tabIndex={active ? undefined : -1}
              className="group flex gap-3 rounded-[2px] p-2 transition-colors hover:bg-line-soft"
            >
              {/* Panel sudah ter-mount sejak render server. `lazy` membuat
                  browser mengambil gambar lebih awal saat panel berada di
                  viewport (desktop), tetapi tetap berprioritas rendah dan
                  tidak diunduh di mobile yang menyembunyikan nav (display:none).
                  width/height + kelas h-14 w-20 menjaga ruang tetap stabil
                  sehingga tidak ada CLS saat gambar selesai dimuat. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={article.thumbnailUrl}
                alt={article.thumbnailAlt}
                width={80}
                height={56}
                className="h-14 w-20 flex-shrink-0 rounded-[2px] bg-muted object-cover"
                loading="lazy"
                decoding="async"
                draggable={false}
              />
              <div className="min-w-0">
                <h4 className="line-clamp-2 font-serif text-sm font-bold leading-snug text-ink group-hover:text-brand">
                  {article.title}
                </h4>
                <p className="mt-1 text-[0.625rem] font-bold uppercase tracking-[0.12em] text-muted-warm">
                  {new Date(article.publishedAt).toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                  })}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
});