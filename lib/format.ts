import { languageLocale } from '@/lib/i18n/languages';

/**
 * Format tanggal/waktu mengikuti bahasa tampilan yang dipilih.
 * `lang` default `id` agar pemanggil lama tetap berperilaku sama.
 */

function toDate(date: string | Date): Date {
  return typeof date === 'string' ? new Date(date) : date;
}

export function formatTanggal(date: string | Date, lang = 'id'): string {
  return new Intl.DateTimeFormat(languageLocale(lang), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(toDate(date));
}

export function formatTanggalSingkat(date: string | Date, lang = 'id'): string {
  return new Intl.DateTimeFormat(languageLocale(lang), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(toDate(date));
}

export function formatJam(date: string | Date, lang = 'id'): string {
  const time = new Intl.DateTimeFormat(languageLocale(lang), {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(toDate(date));

  return lang === 'id' ? `${time} WIB` : time;
}

export function formatWaktuRelatif(
  date: string | Date | null | undefined,
  lang = 'id',
): string {
  if (!date) return '';
  const value = toDate(date);
  if (Number.isNaN(value.getTime())) return '';
  const diffMin = Math.floor((Date.now() - value.getTime()) / 60000);
  const diffJam = Math.floor(diffMin / 60);
  const diffHari = Math.floor(diffJam / 24);
  const relative = new Intl.RelativeTimeFormat(languageLocale(lang), {
    numeric: 'auto',
  });

  if (diffMin < 1) {
    return lang === 'id' ? 'Baru saja' : relative.format(0, 'second');
  }
  if (diffMin < 60) return relative.format(-diffMin, 'minute');
  if (diffJam < 24) return relative.format(-diffJam, 'hour');
  if (diffHari < 7) return relative.format(-diffHari, 'day');

  return formatTanggalSingkat(value, lang);
}
