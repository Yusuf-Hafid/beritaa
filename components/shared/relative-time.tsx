'use client';

import { useEffect, useState } from 'react';
import { formatWaktuRelatif } from '@/lib/format';

interface RelativeTimeProps {
  date?: string | Date | null;
  lang?: string;
  className?: string;
}

/**
 * Satu ticker bersama untuk semua RelativeTime.
 *
 * Sebelumnya setiap instance punya setInterval 60 detik sendiri, sehingga
 * halaman beranda yang padat menyalakan puluhan timer yang berbunyi pada detik
 * yang sama dan memicu render ulang bertumpuk di main thread (INP naik).
 * Sekarang hanya ada satu interval selama masih ada instance yang aktif.
 */
const listeners = new Set<() => void>();
let ticker: number | null = null;

function startTicker() {
  if (ticker !== null) return;
  ticker = window.setInterval(() => {
    listeners.forEach((listener) => listener());
  }, 60_000);
}

function stopTicker() {
  if (ticker === null) return;
  window.clearInterval(ticker);
  ticker = null;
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
    const notify = () => setTick((tick) => tick + 1);

    listeners.add(notify);
    startTicker();
    // Hitung ulang sekali setelah mount supaya jam klien yang dipakai.
    notify();

    return () => {
      listeners.delete(notify);
      if (listeners.size === 0) stopTicker();
    };
  }, []);

  return (
    <span suppressHydrationWarning className={className}>
      {date ? formatWaktuRelatif(date, lang) : ''}
    </span>
  );
}
