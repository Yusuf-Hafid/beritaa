import type { ReactNode } from 'react';
import { TopBar } from '@/components/layout/top-bar';
import { Header } from '@/components/layout/header';
import { BreakingTicker } from '@/components/layout/breaking-ticker';
import { Footer } from '@/components/layout/footer';
import { getMegaMenuArticles, getSearchIndex } from '@/lib/get-articles';
import { LanguageProvider } from '@/components/providers/language-provider';
import { getServerI18n } from '@/lib/i18n/server';

export default async function NewsLayout({ children }: { children: ReactNode }) {
  const { lang, t, messages } = await getServerI18n();
  const [searchIndex, megaArticles] = await Promise.all([
    getSearchIndex(lang),
    getMegaMenuArticles(lang),
  ]);

  return (
    <LanguageProvider initialLang={lang} initialMessages={messages}>
    <div className="flex min-h-screen flex-col bg-background text-foreground transition-colors duration-200">
      <a href="#main-content" className="skip-link">
        {t('Lewati ke konten utama')}
      </a>
      <TopBar />
      <Header searchIndex={searchIndex} megaArticles={megaArticles} />
      <BreakingTicker />
      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <Footer />
    </div>
    </LanguageProvider>
  );
}
