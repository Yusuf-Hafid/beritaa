'use client';

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_COOKIE,
  getLanguage,
  isSupportedLanguage,
} from '@/lib/i18n/languages';
import { createTranslator, type Translator } from '@/lib/i18n/translator';

interface LanguageContextValue {
  lang: string;
  t: Translator;
  setLanguage: (lang: string) => void;
  pending: boolean;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * Bahasa tampilan disimpan di cookie agar Server Component dan Client
 * Component memakai kamus yang sama, dan bertahan saat berpindah halaman.
 */
export function LanguageProvider({
  initialLang,
  initialMessages,
  children,
}: {
  initialLang: string;
  initialMessages: Record<string, string>;
  children: ReactNode;
}) {
  const router = useRouter();
  const [lang, setLang] = useState(initialLang);
  const [messages, setMessages] = useState(initialMessages);
  const [pending, setPending] = useState(false);
  const activeLang = useRef(initialLang);

  useEffect(() => {
    const language = getLanguage(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = language?.rtl ? 'rtl' : 'ltr';
  }, [lang]);

  const setLanguage = useCallback(
    (next: string) => {
      if (!isSupportedLanguage(next) || next === activeLang.current) return;

      activeLang.current = next;
      document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax`;

      // Perubahan bahasa tidak boleh memblokir interaksi (INP): state dan
      // refresh RSC dijadwalkan sebagai transition agar UI tetap responsif.
      startTransition(() => {
        setLang(next);
        setPending(true);
      });

      void fetch(`/api/i18n?lang=${next}`)
        .then((response) => (response.ok ? response.json() : null))
        .then((payload: { messages?: Record<string, string> } | null) => {
          const nextMessages = payload?.messages;
          if (nextMessages) {
            startTransition(() => setMessages(nextMessages));
          }
        })
        .catch(() => {
          // Kamus gagal dimuat: teks lama tetap tampil, cookie tetap tersimpan.
        })
        .finally(() => {
          startTransition(() => {
            setPending(false);
            router.refresh();
          });
        });
    },
    [router],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      t: createTranslator(messages),
      setLanguage,
      pending,
    }),
    [lang, messages, setLanguage, pending],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

/** Dipakai komponen klien; tanpa provider, teks sumber tampil apa adanya. */
export function useI18n(): LanguageContextValue {
  const context = useContext(LanguageContext);
  const fallback = useMemo<LanguageContextValue>(
    () => ({
      lang: DEFAULT_LANGUAGE,
      t: createTranslator({}),
      setLanguage: () => {},
      pending: false,
    }),
    [],
  );

  return context ?? fallback;
}
