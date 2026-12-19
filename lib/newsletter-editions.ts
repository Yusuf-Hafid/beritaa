export type NewsletterEdition = 'harian' | 'ekonomi' | 'mingguan';
export type NewsletterEditionId = NewsletterEdition;

export const NEWSLETTER_EDITIONS: readonly NewsletterEdition[] = [
  'harian',
  'ekonomi',
  'mingguan',
];

export interface NewsletterScheduleInfo {
  label: string;
  wibDays: string;
  wibTime: string;
  wibHour: number;
  wibMinute: number;
  /** Ekspresi cron UTC yang dipakai di vercel.json. */
  utcCron: string;
  /** Hari kirim dalam WIB (0=Minggu ... 6=Sabtu); null berarti setiap hari. */
  wibWeekdays: readonly number[] | null;
}

/** Satu sumber jadwal untuk ketiga edisi. Semua waktu tayang dalam WIB (UTC+7). */
export const NEWSLETTER_SCHEDULES: Record<
  NewsletterEdition,
  NewsletterScheduleInfo
> = {
  harian: {
    label: 'Ringkasan Harian',
    wibDays: 'Setiap hari',
    wibTime: '06.00',
    wibHour: 6,
    wibMinute: 0,
    utcCron: '0 23 * * *',
    wibWeekdays: null,
  },
  ekonomi: {
    label: 'Ekonomi & Pasar',
    wibDays: 'Senin–Jumat',
    wibTime: '07.30',
    wibHour: 7,
    wibMinute: 30,
    utcCron: '30 0 * * 1-5',
    wibWeekdays: [1, 2, 3, 4, 5],
  },
  mingguan: {
    label: 'Analisis Mingguan',
    wibDays: 'Sabtu',
    wibTime: '09.00',
    wibHour: 9,
    wibMinute: 0,
    utcCron: '0 2 * * 6',
    wibWeekdays: [6],
  },
};

export const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Panjang jendela penerimaan cron (menit). Vercel Hobby menjalankan cron di
 * mana saja dalam jam UTC terjadwal (jitter hingga 59 menit), sehingga jendela
 * satu jam penuh diperlukan agar pengiriman tidak gugur karena keterlambatan.
 */
export const SCHEDULE_GRACE_MINUTES = 60;

export interface EditionDeliveryWindow {
  startLabel: string;
  endLabel: string;
  windowLabel: string;
}

function formatMinutes(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const hour = Math.floor(wrapped / 60);
  const minute = wrapped % 60;
  return `${hour.toString().padStart(2, '0')}.${minute.toString().padStart(2, '0')}`;
}

/**
 * Jendela jam pengiriman otomatis dalam WIB. Untuk semua edisi saat ini
 * jendelanya adalah satu jam penuh pada jam jadwal WIB (mis. Harian
 * 06.00–06.59 WIB), sejalan dengan presisi cron Vercel Hobby.
 */
export function getEditionDeliveryWindow(
  edition: NewsletterEdition,
  windowMinutes: number = SCHEDULE_GRACE_MINUTES,
): EditionDeliveryWindow {
  const info = NEWSLETTER_SCHEDULES[edition];
  const windowStart = info.wibHour * 60;
  const windowEnd = windowStart + Math.max(1, windowMinutes) - 1;
  const startLabel = formatMinutes(windowStart);
  const endLabel = formatMinutes(windowEnd);
  return {
    startLabel,
    endLabel,
    windowLabel: `${startLabel}–${endLabel} WIB`,
  };
}

export interface NewsletterEditionOption {
  id: NewsletterEdition;
  label: string;
  schedule: string;
  description: string;
}

/** Sumber tunggal label/opsi edisi untuk form halaman dan form footer. */
export const NEWSLETTER_EDITION_OPTIONS: readonly NewsletterEditionOption[] = [
  {
    id: 'harian',
    label: NEWSLETTER_SCHEDULES.harian.label,
    schedule: `${NEWSLETTER_SCHEDULES.harian.wibDays}, ${NEWSLETTER_SCHEDULES.harian.wibTime} WIB`,
    description:
      'Sepuluh berita paling penting dalam satu email singkat — cocok dibaca sambil sarapan.',
  },
  {
    id: 'ekonomi',
    label: NEWSLETTER_SCHEDULES.ekonomi.label,
    schedule: `${NEWSLETTER_SCHEDULES.ekonomi.wibDays}, ${NEWSLETTER_SCHEDULES.ekonomi.wibTime} WIB`,
    description:
      'Pergerakan indeks, kebijakan fiskal, dan konteks data yang jarang dijelaskan media lain.',
  },
  {
    id: 'mingguan',
    label: NEWSLETTER_SCHEDULES.mingguan.label,
    schedule: `${NEWSLETTER_SCHEDULES.mingguan.wibDays}, ${NEWSLETTER_SCHEDULES.mingguan.wibTime} WIB`,
    description:
      'Satu tulisan panjang dari meja redaksi: liputan mendalam, wawancara, dan data terbuka.',
  },
];

/** Default yang sama untuk form halaman (Mingguan tetap opt-in). */
export const DEFAULT_NEWSLETTER_EDITIONS: readonly NewsletterEdition[] = [
  'harian',
  'ekonomi',
];

/**
 * Perkiraan kemunculan jadwal berikutnya sebagai instant UTC, untuk ditampilkan
 * dalam zona waktu perangkat pembaca (termasuk pembaca di luar WIB).
 */
export function getNextEditionOccurrence(
  edition: NewsletterEdition,
  now: Date = new Date(),
): Date {
  const info = NEWSLETTER_SCHEDULES[edition];
  const wibNow = new Date(now.getTime() + WIB_OFFSET_MS);
  for (let offset = 0; offset <= 7; offset += 1) {
    const shifted = Date.UTC(
      wibNow.getUTCFullYear(),
      wibNow.getUTCMonth(),
      wibNow.getUTCDate() + offset,
      info.wibHour,
      info.wibMinute,
      0,
      0,
    );
    const weekday = new Date(shifted).getUTCDay();
    if (info.wibWeekdays && !info.wibWeekdays.includes(weekday)) continue;
    const utcMs = shifted - WIB_OFFSET_MS;
    if (utcMs > now.getTime()) return new Date(utcMs);
  }
  return new Date(now.getTime());
}
