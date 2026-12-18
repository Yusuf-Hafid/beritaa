'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

/**
 * Banner kecil yang muncul saat koneksi terputus dan hilang otomatis
 * setelah browser kembali online.
 */
export function OfflineBanner() {
  const [mounted, setMounted] = useState(false);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setMounted(true);
    setOnline(navigator.onLine);

    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (!mounted || online) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 bottom-0 z-[70] flex items-center justify-center gap-2 border-t border-amber-300/40 bg-amber-500 px-4 py-2 text-center text-[0.6875rem] font-bold uppercase tracking-[0.08em] text-amber-950 shadow-[0_-8px_24px_-12px_rgba(0,0,0,0.45)] sm:text-xs"
    >
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden />
      <span>
        Anda sedang offline — menampilkan halaman yang tersimpan.
      </span>
    </div>
  );
}
