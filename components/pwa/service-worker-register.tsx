'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Mendaftarkan service worker /sw.js dan memberi tahu halaman publik yang
 * baru dikunjungi agar dokumen HTML-nya disimpan untuk mode offline.
 *
 * Hanya dijalankan di production: saat `next dev`, chunk JS terus berubah
 * sehingga cache aset justru berisiko menyajikan berkas basi.
 */
export function ServiceWorkerRegister() {
  const pathname = usePathname();

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;

    let cancelled = false;

    const register = () => {
      if (cancelled) return;

      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .catch((error: unknown) => {
          // Kegagalan registrasi (mis. mode privat) tidak boleh memecah UI.
          console.warn('[PWA] Gagal mendaftarkan service worker:', error);
        });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
    }

    return () => {
      cancelled = true;
      window.removeEventListener('load', register);
    };
  }, []);

  // Navigasi client-side (Next Link) hanya mengambil payload RSC, bukan
  // dokumen HTML. Kirim URL halaman aktif ke SW agar dokumennya disimpan
  // dan tetap bisa dibuka saat offline.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;

    let cancelled = false;

    const cachePage = (worker: ServiceWorker | null) => {
      if (cancelled || !worker) return;
      worker.postMessage({
        type: 'CACHE_PAGE',
        url: window.location.href,
      });
    };

    if (navigator.serviceWorker.controller) {
      cachePage(navigator.serviceWorker.controller);
    } else {
      navigator.serviceWorker.ready
        .then((registration) => cachePage(registration.active))
        .catch(() => {
          // SW tidak tersedia: halaman tetap berjalan normal.
        });
    }

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return null;
}
