'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Container } from '@/components/ui/container';
import { ThemeSwitcher } from '@/components/shared/theme-switcher';
import { SearchBar } from '@/components/shared/search-bar';
import { LanguageSwitcher } from '@/components/shared/language-switcher';
import { useI18n } from '@/components/providers/language-provider';
import { mainNav } from '@/data/menu';
import { CategoryIcon } from '@/components/ui/category-icon';
import { MegaMenuItem } from '@/components/layout/navbar';
import { cn } from '@/lib/utils';
import type { MegaMenuArticle, SearchIndexItem } from '@/lib/types';
import { Menu, X, Search } from 'lucide-react';

/** Referensi stabil agar panel tanpa artikel tidak memicu render ulang. */
const EMPTY_ARTICLES: MegaMenuArticle[] = [];

export function Header({
  searchIndex = [],
  megaArticles = {},
}: {
  searchIndex?: SearchIndexItem[];
  megaArticles?: Record<string, MegaMenuArticle[]>;
}) {
  const { t } = useI18n();
  const [activeMega, setActiveMega] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [searchZoomed, setSearchZoomed] = useState(false);
  // Thumbnail mega menu dimuat bertahap setelah halaman idle, bukan 32
  // request sekaligus saat load awal. Ini menjaga LCP dan mengurangi risiko
  // koneksi gambar eksternal di-reset oleh host penerbit.
  const [megaImagesReady, setMegaImagesReady] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const start = () => setMegaImagesReady(true);

    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(start, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }

    const id = window.setTimeout(start, 900);
    return () => window.clearTimeout(id);
  }, []);

  // Header lives in the layout, so its state survives client-side navigation.
  // Close the mega panel / drawers on every route change so no overlay is left
  // covering the page the user just navigated to.
  useEffect(() => {
    setActiveMega(null);
    setMobileOpen(false);
    setSearchOpen(false);
    setSearchZoomed(false);
  }, [pathname]);

  return (
    <header
      className={cn(
        'sticky top-0 z-50 transition-all duration-300',
        scrolled
          ? 'glass border-b border-border/70 shadow-header'
          : 'border-b border-border bg-background/95 backdrop-blur-sm'
      )}
    >
      {/* Brand accent stripe */}
      <div
        className="h-[3px] w-full"
        style={{
          background:
            'linear-gradient(90deg, hsl(var(--brand)) 0%, hsl(var(--accent-color)) 60%, hsl(var(--brand-light)) 100%)',
        }}
        aria-hidden
      />

      <Container>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 xl:gap-x-4">
          {/* ── Logo ── */}
          <div className="relative z-10 flex flex-shrink-0 flex-col items-start">
          <Link
            href="/"
            draggable={false}
            onClick={() => {
              setActiveMega(null);
              setMobileOpen(false);
              setSearchOpen(false);
              // A Link to the current route does not move the reader, so make the
              // logo take them back to the top when they are already on the home page.
              if (pathname === "/") window.scrollTo({ top: 0 });
            }}
            className="group flex cursor-pointer select-none flex-col items-start"
          >
            {/* Wordmark editorial gaya Kompas: teks murni tanpa aset gambar,
                dengan tagline kecil di bawahnya. Ukuran mengikuti mode terang/
                gelap dan mengecil di layar sempit agar tidak terpotong. */}
            <span className="select-none font-serif text-xl font-black uppercase leading-none tracking-[-0.02em] text-foreground transition-colors duration-300 group-hover:text-brand sm:text-2xl">
              KABARLOKA
            </span>
            <span className="mt-1 select-none text-[0.4375rem] font-bold uppercase leading-none tracking-[0.24em] text-muted-foreground transition-colors duration-300 group-hover:text-brand sm:text-[0.5rem]">
              Tajam Mengawal Fakta
            </span>
          </Link>
            {/* Pemicu newsletter tepat di bawah wordmark KABARLOKA. */}
            <Link
              href="/newsletter"
              className="mt-1.5 inline-flex cursor-pointer items-center rounded-full border border-brand/30 px-2 py-[3px] text-[0.4375rem] font-extrabold uppercase leading-none tracking-[0.18em] text-brand transition-colors duration-200 hover:bg-brand hover:text-white sm:text-[0.5rem]"
            >
              {t('NEWSLETTER')}
            </Link>
          </div>

          {/* ── Desktop Nav ── */}
          <nav
            className={cn(
              'hidden min-w-0 flex-1 items-center justify-center gap-0.5 lg:order-3 lg:grid lg:basis-full lg:grid-cols-8 lg:border-t lg:border-border/60 lg:pt-1'
            )}
            aria-label={t('Navigasi kategori')}
          >
            {mainNav.map((item, index) => (
              <div
                key={item.href}
                className="relative min-w-0 flex-1"
                onMouseEnter={() => setActiveMega(item.href)}
                onMouseLeave={() => setActiveMega(null)}
                onFocus={() => setActiveMega(item.href)}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setActiveMega(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setActiveMega(null);
                }}
              >
                <Link
                  href={item.href}
                  onClick={() => setActiveMega(null)}
                  aria-expanded={activeMega === item.href}
                  aria-controls={`mega-${item.href.replace('/', '')}`}
                  className={cn(
                    'relative flex min-h-11 w-full cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md px-1 py-2 text-center text-[0.5625rem] font-extrabold uppercase leading-tight tracking-[0.02em] text-muted-foreground transition-colors hover:text-brand xl:gap-1.5 xl:px-2 xl:text-[0.625rem] xl:tracking-[0.05em]',
                    activeMega === item.href && 'text-brand'
                  )}
                >
                  <CategoryIcon slug={item.href.slice(1)} className="h-3.5 w-3.5 shrink-0" />
                  <span className="min-w-0">{t(item.label)}</span>
                  {activeMega === item.href && (
                    <span
                      className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-brand"
                      aria-hidden
                    />
                  )}
                </Link>

                {/* Panel dipertahankan di DOM (bukan di-unmount saat tidak
                    aktif) supaya gambar berita 8 kategori sudah dirender dan
                    diunduh sebelum kursor masuk. Perpindahan kategori hanya
                    mengubah opacity/pointer-events, jadi tidak ada render
                    ulang gambar atau permintaan jaringan baru saat hover. */}
                <div
                  className={cn(
                    'absolute top-full z-20 pt-2 transition-opacity duration-150',
                    index >= 4 ? 'right-0' : 'left-0',
                    activeMega === item.href
                      ? 'opacity-100 pointer-events-auto'
                      : 'opacity-0 pointer-events-none'
                  )}
                  aria-hidden={activeMega !== item.href}
                >
                  <div
                    id={`mega-${item.href.replace('/', '')}`}
                    className={cn(
                      'w-[480px] max-w-[calc(100vw_-_2rem)] rounded-xl border border-border bg-card p-5 shadow-lift',
                      activeMega === item.href && 'animate-slide-up'
                    )}
                  >
                    {item.megaMenu && (
                      <MegaMenuItem
                        slug={item.href.replace('/', '')}
                        name={item.megaMenu.title}
                        articles={
                          megaArticles[item.href.replace('/', '')] ??
                          EMPTY_ARTICLES
                        }
                        active={activeMega === item.href}
                        order={index}
                        preloadReady={megaImagesReady}
                      />
                    )}
                  </div>
                </div>
              </div>
            ))}
          </nav>

          {/* ── Right actions ── */}
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
            {/* Search toggle mobile */}
            <button
              type="button"
              aria-label={
                searchOpen ? t('Tutup pencarian') : t('Buka pencarian')
              }
              aria-expanded={searchOpen}
              onClick={() => setSearchOpen((v) => !v)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-brand sm:hidden"
            >
              <Search size={18} />
            </button>

            {/* Language picker + search desktop (picker sits left of the field) */}
            <div className="hidden min-w-0 flex-1 items-center justify-end gap-2 sm:flex">
              <LanguageSwitcher listboxId="header-language-results" />
              <div
                className={cn(
                  'w-32 shrink-0 transition-[width] duration-200 sm:w-40 lg:w-48 xl:w-56',
                  searchZoomed && 'w-56 sm:w-64 lg:w-72 xl:w-[26rem]'
                )}
              >
                <SearchBar
                  items={searchIndex}
                  compact={false}
                  expandOnDesktop
                  onZoomChange={setSearchZoomed}
                  dropdownClassName="lg:top-[calc(100%+3rem)]"
                  listboxId="header-search-results"
                />
              </div>
            </div>

            <ThemeSwitcher />

            {/* Subscribe CTA */}
            <Link
              href="/newsletter"
              className="hidden cursor-pointer whitespace-nowrap items-center gap-1.5 rounded-full bg-brand dark:bg-brand-dark px-4 py-2 text-[0.6875rem] font-extrabold uppercase tracking-[0.1em] text-white transition-all duration-200 hover:bg-brand-dark dark:hover:bg-brand-dark/90 hover:shadow-glow-brand lg:inline-flex"
            >
              {t('NEWSLETTER')}
            </Link>

            {/* Mobile menu toggle */}
            <button
              type="button"
              aria-label={mobileOpen ? 'Tutup menu' : 'Buka menu'}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-brand lg:hidden"
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {/* Mobile search */}
        {searchOpen && (
          <div className="pb-3 sm:hidden lg:block xl:hidden animate-slide-up">
            <div className="flex items-center gap-2">
              <LanguageSwitcher
                listboxId="header-mobile-language-results"
                dropdownClassName="left-0 right-auto"
              />
              <div className="min-w-0 flex-1">
                <SearchBar
                  items={searchIndex}
                  listboxId="header-mobile-search-results"
                  autoFocus
                />
              </div>
            </div>
          </div>
        )}
      </Container>

      {/* ── Mobile menu drawer ── */}
      {mobileOpen && (
        <div className="glass border-t border-border lg:hidden animate-slide-up">
          <Container>
            <nav aria-label={t('Navigasi mobile')} className="py-4">
              <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {mainNav.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-[0.6875rem] font-extrabold uppercase tracking-[0.1em] text-muted-foreground transition-colors hover:bg-muted hover:text-brand"
                    >
                      <CategoryIcon slug={item.href.slice(1)} className="h-3.5 w-3.5" />
                      {t(item.label)}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-4 border-t border-border pt-4 flex flex-col gap-2">
                <Link
                  href="/newsletter"
                  onClick={() => setMobileOpen(false)}
                  className="block w-full cursor-pointer rounded-full bg-brand dark:bg-brand-dark py-2.5 text-center text-[0.6875rem] font-extrabold uppercase tracking-[0.1em] text-white transition-colors hover:bg-brand-dark dark:hover:bg-brand-dark/90"
                >
                  {t('NEWSLETTER')}
                </Link>
              </div>
            </nav>
          </Container>
        </div>
      )}

      {/* ── Mobile category scrollbar (when menu closed) ── */}
      {!mobileOpen && (
        <div className="border-t border-border/60 lg:hidden">
          <Container>
            <ul
              className="scrollbar-hide flex items-center gap-0.5 overflow-x-auto py-1"
              aria-label={t('Navigasi kategori')}
            >
              {mainNav.map((item) => (
                <li key={item.href} className="flex-shrink-0">
                  <Link
                    href={item.href}
                    className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-[0.625rem] font-extrabold uppercase tracking-[0.12em] text-muted-foreground transition-colors hover:text-brand"
                  >
                    <CategoryIcon slug={item.href.slice(1)} className="h-3 w-3" />
                    {t(item.label)}
                  </Link>
                </li>
              ))}
            </ul>
          </Container>
        </div>
      )}
    </header>
  );
}
