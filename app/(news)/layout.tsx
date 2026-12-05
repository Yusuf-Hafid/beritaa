import { Suspense, type ReactNode } from 'react';
import { Header } from '@/components/layout/header';
import { BreakingTicker } from '@/components/layout/breaking-ticker';
import { Footer } from '@/components/layout/footer';
import { Container } from '@/components/ui/container';
import { getMegaMenuArticles, getSearchIndex } from '@/lib/get-articles';
import { LanguageProvider } from '@/components/providers/language-provider';
import { getServerI18n } from '@/lib/i18n/server';

/**
 * Data header dimuat di komponen terpisah dan di-stream lewat Suspense, jadi
 * shell halaman (logo, navigasi) tidak menunggu seluruh feed berita.
 */
async function HeaderData({ lang }: { lang: string }) {
  const [searchIndex, megaArticles] = await Promise.all([
    getSearchIndex(lang),
    getMegaMenuArticles(lang),
  ]);

  return <Header searchIndex={searchIndex} megaArticles={megaArticles} />;
}

/**
 * Ticker breaking memuat feed berita sendiri. Fallback ini memakai tinggi yang
 * sama (border + py-2) supaya isi halaman tidak bergeser saat ticker muncul.
 */
function BreakingTickerFallback() {
  return (
    <div className="border-b border-border bg-ink" aria-hidden>
      <Container>
        <div className="flex animate-pulse items-center gap-3 py-2">
          <div className="h-6 w-24 flex-shrink-0 rounded-[4px] bg-white/20" />
          <div className="h-4 flex-1 rounded-sm bg-white/10" />
        </div>
      </Container>
    </div>
  );
}

export default async function NewsLayout({ children }: { children: ReactNode }) {
  const { lang, messages } = await getServerI18n();

  return (
    <LanguageProvider initialLang={lang} initialMessages={messages}>
    <div className="flex min-h-screen flex-col bg-background text-foreground transition-colors duration-200">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-brand focus:px-4 focus:py-2 focus:text-white focus:shadow-lift">Lewati ke konten utama</a>
      <Suspense fallback={<Header />}>
        <HeaderData lang={lang} />
      </Suspense>
      <Suspense fallback={<BreakingTickerFallback />}>
        <BreakingTicker />
      </Suspense>
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <Footer />
    </div>
    </LanguageProvider>
  );
}
