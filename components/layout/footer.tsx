'use client';

import Link from 'next/link';
import { ArrowUpRight, Mail, Rss } from 'lucide-react';
import { Container } from '@/components/ui/container';
import { footerLinkGroups } from '@/data/menu';
import { categories } from '@/data/categories';
import { useI18n } from '@/components/providers/language-provider';
import { NewsletterForm } from '@/components/shared/newsletter-form';

export function Footer() {
  const { t } = useI18n();
  const year = new Date().getFullYear();

  return (
    <footer className="mt-20 border-t border-border bg-background text-foreground" role="contentinfo">
      {/* ── Top accent bar ── */}
      <div
        className="h-1 w-full"
        style={{
          background:
            'linear-gradient(90deg, hsl(var(--brand)) 0%, hsl(var(--accent-color)) 60%, hsl(var(--brand-light)) 100%)',
        }}
        aria-hidden
      />

      <Container>
        {/* ── Main footer grid ── */}
        <div className="grid grid-cols-2 gap-10 py-16 md:grid-cols-4 lg:grid-cols-5">
          {/* Brand column */}
          <div className="col-span-2 lg:col-span-2">
            <Link
              href="/"
              draggable={false}
              className="group inline-flex cursor-pointer select-none items-center"
              aria-label="KABARLOKA — Beranda"
            >
              {/* Wordmark editorial gaya Kompas: teks murni, tanpa aset gambar,
                  dengan tagline kecil di bawahnya. Berlaku di mode terang &
                  gelap serta mengecil di layar sempit. */}
              <span className="flex flex-col items-start gap-1.5">
                <span className="font-serif text-2xl font-black uppercase leading-none tracking-[-0.02em] text-foreground transition-colors duration-300 group-hover:text-brand sm:text-3xl">
                  KABARLOKA
                </span>
                <span className="text-[0.5rem] font-bold uppercase leading-none tracking-[0.24em] text-muted-foreground transition-colors duration-300 group-hover:text-brand sm:text-[0.5625rem]">
                  Tajam Mengawal Fakta
                </span>
              </span>
            </Link>

            <p className="mt-5 max-w-xs text-sm leading-relaxed text-muted-foreground">
              {t('KABARLOKA — portal berita Indonesia yang tajam mengawal fakta, dengan liputan mendalam dan terpercaya dari Sabang sampai Merauke.')}
            </p>

            {/* Social links */}
            <div className="mt-6 flex items-center gap-2">
              <a
                href="#"
                aria-label={t('Facebook')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground ring-1 ring-border transition-all duration-200 hover:bg-brand hover:text-brand-foreground hover:ring-brand"
              >
                <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
              </a>
              <a
                href="#"
                aria-label={t('Instagram')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground ring-1 ring-border transition-all duration-200 hover:bg-brand hover:text-brand-foreground hover:ring-brand"
              >
                <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.058-1.28.072-1.689.072-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/></svg>
              </a>
              <a
                href="#"
                aria-label={t('Twitter / X')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground ring-1 ring-border transition-all duration-200 hover:bg-brand hover:text-brand-foreground hover:ring-brand"
              >
                <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 9.24-3.308.529-7.66-8.81-7.7 8.81-3.31-.529 8.5-9.24L2.25 2.25h3.308l2.75 3.392 1.43-1.43zm-2.37 10.99c-.22-.38-.29-.88-.29-1.38 0-.5.07-.99.3-1.38.22-.38.61-.58 1.06-.58h.02c.46 0 .86.2 1.08.59.1.19.16.41.17.65 0 .1-.02.21-.04.32-.04.2-.13.4-.25.6-.2.31-.48.57-.85.75l-.05.03-.06-.04c-.23-.18-.5-.3-.84-.35l-.05-.02c-.18-.03-.37-.05-.57-.05-.2 0-.4.02-.59.07-.31.08-.56.26-.75.5l-.04.05.03.06c.05.2.16.45.32.65.27.35.66.56 1.11.56.45 0 .85-.21 1.07-.58.22-.38.29-.88.29-1.39 0-.5-.07-.99-.29-1.38-.22-.38-.62-.58-1.07-.58h-.02c-.46 0-.85.2-1.08.58-.1.19-.16.41-.17.65 0 .1.02.21.04.31.04.2.13.4.25.6.2.3.48.56.84.75l.05.03.06-.04c.23-.18.5-.3.84-.35.18-.03.37-.05.57-.05.2 0 .4.02.59.07.31.08.56.26.75.5l.04.05-.03.06c-.05.2-.16.45-.32.65-.27.35-.66.56-1.11.56-.45 0-.85.2-1.07.58z"/></svg>
              </a>
              <a
                href="#"
                aria-label={t('YouTube')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground ring-1 ring-border transition-all duration-200 hover:bg-brand hover:text-brand-foreground hover:ring-brand"
              >
                <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>
              </a>
              <a
                href="#"
                aria-label={t('RSS')}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground ring-1 ring-border transition-all duration-200 hover:bg-brand hover:text-brand-foreground hover:ring-brand"
              >
                <Rss className="h-3.5 w-3.5" aria-hidden />
              </a>
            </div>

            {/* Newsletter mini */}
            <div className="mt-6">
              <p className="text-[0.625rem] font-bold uppercase tracking-[0.18em] text-muted-foreground mb-2">
                {t('Langganan Newsletter')}
              </p>
              <NewsletterForm />
            </div>
          </div>

          {/* Link groups */}
          {footerLinkGroups.map((group) => (
            <div key={group.title}>
              <h3 className="text-[0.625rem] font-extrabold uppercase tracking-[0.18em] text-muted-foreground mb-4">
                {t(group.title)}
              </h3>
              <ul className="space-y-2.5">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="group inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-brand"
                    >
                      {t(link.label)}
                      <ArrowUpRight
                        className="h-2.5 w-2.5 opacity-0 transition-all duration-200 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* Categories column */}
          <div>
            <h3 className="text-[0.625rem] font-extrabold uppercase tracking-[0.18em] text-muted-foreground mb-4">
              {t('Topik')}
            </h3>
            <ul className="flex flex-wrap gap-2">
              {categories.slice(0, 6).map((cat) => (
                <li key={cat.slug}>
                  <Link
                    href={`/${cat.slug}`}
                    className="inline-block rounded-full border border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-brand hover:text-brand"
                  >
                    {t(cat.name)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* ── Legal bar ── */}
        <div className="flex flex-col items-center justify-between gap-3 border-t border-border py-6 text-[0.625rem] text-muted-foreground sm:flex-row">
          <p className="flex flex-wrap items-center gap-1.5">
            <span>&copy; {year}</span>
            <span className="font-serif text-[0.6875rem] font-black uppercase leading-none tracking-[-0.02em] text-foreground">
              KABARLOKA
            </span>
            <span>{t('Media. Hak cipta dilindungi undang-undang.')}</span>
          </p>
          <div className="flex items-center gap-5">
            <Link href="/pedoman-media" className="transition-colors hover:text-brand">
              {t('Pedoman Media Siber')}
            </Link>
          </div>
        </div>
      </Container>
    </footer>
  );
}
