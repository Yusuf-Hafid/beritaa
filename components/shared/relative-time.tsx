'use client';

import { useEffect, useState } from 'react';
import { formatWaktuRelatif } from '@/lib/format';

interface RelativeTimeProps {
  date: string | Date;
  lang?: string;
  className?: string;
}

/**
 * Waktu relatif ("46 menit yang lalu") bergantung pada jam saat dirender, jadi
 * server dan klien bisa jatuh di menit yang berbeda dan memicu hydration
 * mismatch. HTML dari server dipertahankan (`suppressHydrationWarning`), lalu
 * nilainya dihitung ulang sekali setelah mount dan disegarkan tiap menit agar
 * teks yang tampil tetap akurat. Jangan render `formatWaktuRelatif` langsung di
 * komponen klien; pakai komponen ini.
 */
export function RelativeTime({ date, lang = 'id', className }: RelativeTimeProps) {
  // Nilainya tidak dipakai; perubahan angka cukup memaksa render ulang agar
  // waktu relatif dihitung lagi dengan jam klien.
  const [, setTick] = useState(0);

  useEffect(() => {
    setTick((tick) => tick + 1);
    const interval = window.setInterval(
      () => setTick((tick) => tick + 1),
      60_000
    );
    return () => window.clearInterval(interval);
  }, []);

  return (
    <span suppressHydrationWarning className={className}>
      {formatWaktuRelatif(date, lang)}
    </span>
  );
}
