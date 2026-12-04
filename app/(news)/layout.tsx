import { Suspense, type ReactNode } from 'react';
import { Header } from '@/components/layout/header';
import { BreakingTicker } from '@/components/layout/breaking-ticker';
import { Footer } from '@/components/layout/footer';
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

export default async function NewsLayout({ children }: { children: ReactNode }) {
  const { lang, messages } = await getServerI18n();

  return (
    <LanguageProvider initialLang={lang} initialMessages={messages}>
    <div className="flex min-h-screen flex-col bg-background text-foreground transition-colors duration-200">
      <Suspense fallback={<Header />}>
        <HeaderData lang={lang} />
      </Suspense>
      <BreakingTicker />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <Footer />
    </div>
    </LanguageProvider>
  );
}
