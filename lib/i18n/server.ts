import { cookies } from 'next/headers';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_COOKIE,
  isSupportedLanguage,
} from './languages';
import { loadMessages } from './messages';
import { createTranslator, type Translator } from './translator';

/** Bahasa tampilan dari cookie; default Bahasa Indonesia. */
export async function getRequestLanguage(): Promise<string> {
  const store = await cookies();
  const value = store.get(LANGUAGE_COOKIE)?.value ?? '';

  return isSupportedLanguage(value) ? value : DEFAULT_LANGUAGE;
}

export interface ServerI18n {
  lang: string;
  t: Translator;
  messages: Record<string, string>;
}

/** Kamus + fungsi terjemahan untuk Server Component. */
export async function getServerI18n(): Promise<ServerI18n> {
  const lang = await getRequestLanguage();
  const messages = await loadMessages(lang);

  return { lang, t: createTranslator(messages), messages };
}
