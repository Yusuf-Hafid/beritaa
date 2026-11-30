'use client';

import Link from 'next/link';
import { Facebook, Instagram, Twitter, Youtube, Rss, ArrowUpRight } from 'lucide-react';
import { Container } from '@/components/ui/container';
import { footerLinkGroups } from '@/data/menu';
import { categories } from '@/data/categories';
import { useI18n } from '@/components/providers/language-provider';

const socialLinks = [
  { label: 'Facebook', href: '#', icon: Facebook },
  { label: 'Instagram', href: '#', icon: Instagram },
  { label: 'Twitter / X', href: '#', icon: Twitter },
  { label: 'YouTube', href: '#', icon: Youtube },
  { label: 'RSS', href: '#', icon: Rss },
];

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
              aria-label="INDONEWS — Beranda"
            >
              {/* Logo artwork has ~20% black padding on every side; crop it so the mark stays legible */}
              <span className="block h-12 aspect-[5/3] overflow-hidden rounded-md ring-1 ring-border/60 dark:ring-white/20 transition-transform duration-300 group-hover:scale-105 sm:h-14">
                <img
                  src="/Berita-Indonews.svg"
                  alt="Indonews Logo"
                  draggable={false}
                  className="h-full w-full object-cover"
                />
              </span>
            </Link>

            <p className="mt-5 max-w-xs text-sm leading-relaxed text-muted-foreground">
              {t('Portal berita terkini Indonesia yang menyajikan liputan mendalam, akurat, dan terpercaya dari Sabang sampai Merauke.')}
            </p>

            {/* Social links */}
            <div className="mt-6 flex items-center gap-2">
              {socialLinks.map((social) => {
                const Icon = social.icon;
                return (
                  <a
                    key={social.label}
                    href={social.href}
                    aria-label={social.label}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-muted-foreground ring-1 ring-border transition-all duration-200 hover:bg-brand hover:text-brand-foreground hover:ring-brand"
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                  </a>
                );
              })}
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
            <span className="inline-block h-4 aspect-[5/3] overflow-hidden rounded-[3px] ring-1 ring-border/60 dark:ring-white/20">
              <img
                src="/Berita-Indonews.svg"
                alt="INDONEWS"
                className="h-full w-full object-cover"
              />
            </span>
            <span>{t('Media. Hak cipta dilindungi undang-undang.')}</span>
          </p>
          <div className="flex items-center gap-5">
            <a href="#" className="transition-colors hover:text-brand">
              {t('Kebijakan Privasi')}
            </a>
            <a href="#" className="transition-colors hover:text-brand">
              {t('Syarat & Ketentuan')}
            </a>
            <Link href="/pedoman-media" className="transition-colors hover:text-brand">
              {t('Pedoman Media Siber')}
            </Link>
          </div>
        </div>
      </Container>
    </footer>
  );
}
