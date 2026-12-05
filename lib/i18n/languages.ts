/**
 * Daftar bahasa tampilan portal.
 *
 * `code`   → nilai cookie + parameter API.
 * `locale` → tag BCP-47 untuk Intl (tanggal/angka).
 */

export interface LanguageOption {
  code: string;
  locale: string;
  native: string;
  english: string;
  flag: string;
  rtl?: boolean;
}

export const DEFAULT_LANGUAGE = 'id';
export const LANGUAGE_COOKIE = 'kabarloka_lang';

export const LANGUAGES: LanguageOption[] = [
  { code: 'id', locale: 'id-ID', native: 'Bahasa Indonesia', english: 'Indonesian', flag: 'ID' },
  { code: 'en', locale: 'en-US', native: 'English', english: 'English', flag: 'US' },
  { code: 'ms', locale: 'ms-MY', native: 'Bahasa Melayu', english: 'Malay', flag: 'MY' },
  { code: 'es', locale: 'es-ES', native: 'Espanol', english: 'Spanish', flag: 'ES' },
  { code: 'fr', locale: 'fr-FR', native: 'Francais', english: 'French', flag: 'FR' },
  { code: 'de', locale: 'de-DE', native: 'Deutsch', english: 'German', flag: 'DE' },
  { code: 'pt', locale: 'pt-BR', native: 'Portugues', english: 'Portuguese', flag: 'BR' },
  { code: 'it', locale: 'it-IT', native: 'Italiano', english: 'Italian', flag: 'IT' },
  { code: 'nl', locale: 'nl-NL', native: 'Nederlands', english: 'Dutch', flag: 'NL' },
  { code: 'sv', locale: 'sv-SE', native: 'Svenska', english: 'Swedish', flag: 'SE' },
  { code: 'pl', locale: 'pl-PL', native: 'Polski', english: 'Polish', flag: 'PL' },
  { code: 'ru', locale: 'ru-RU', native: 'Russkiy', english: 'Russian', flag: 'RU' },
  { code: 'uk', locale: 'uk-UA', native: 'Ukrainska', english: 'Ukrainian', flag: 'UA' },
  { code: 'tr', locale: 'tr-TR', native: 'Turkce', english: 'Turkish', flag: 'TR' },
  { code: 'ar', locale: 'ar-EG', native: 'Arabiyya', english: 'Arabic', flag: 'SA', rtl: true },
  { code: 'fa', locale: 'fa-IR', native: 'Farsi', english: 'Persian', flag: 'IR', rtl: true },
  { code: 'he', locale: 'he-IL', native: 'Ivrit', english: 'Hebrew', flag: 'IL', rtl: true },
  { code: 'hi', locale: 'hi-IN', native: 'Hindi', english: 'Hindi', flag: 'IN' },
  { code: 'bn', locale: 'bn-BD', native: 'Bangla', english: 'Bengali', flag: 'BD' },
  { code: 'th', locale: 'th-TH', native: 'Thai', english: 'Thai', flag: 'TH' },
  { code: 'vi', locale: 'vi-VN', native: 'Tieng Viet', english: 'Vietnamese', flag: 'VN' },
  { code: 'fil', locale: 'fil-PH', native: 'Filipino', english: 'Filipino', flag: 'PH' },
  { code: 'zh', locale: 'zh-CN', native: 'Zhongwen', english: 'Chinese', flag: 'CN' },
  { code: 'ja', locale: 'ja-JP', native: 'Nihongo', english: 'Japanese', flag: 'JP' },
  { code: 'ko', locale: 'ko-KR', native: 'Hangugeo', english: 'Korean', flag: 'KR' },
];

const BY_CODE = new Map(LANGUAGES.map((language) => [language.code, language]));

export function getLanguage(code: string): LanguageOption | undefined {
  return BY_CODE.get(code);
}

export function isSupportedLanguage(code: string | null | undefined): boolean {
  return typeof code === 'string' && BY_CODE.has(code);
}

export function languageLocale(code: string): string {
  return BY_CODE.get(code)?.locale ?? 'id-ID';
}

export function languageLabel(code: string): string {
  return BY_CODE.get(code)?.native ?? code.toUpperCase();
}
