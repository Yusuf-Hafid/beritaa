'use client';

import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

interface WindowWithAndroidInstallPrompt extends Window {
  /**
   * Diisi oleh script `beforeInteractive` di app/layout.tsx (khusus Android)
   * agar event yang datang sebelum React selesai hidrasi tidak hilang.
   */
  __kabarlokaAndroidInstallPrompt?: BeforeInstallPromptEvent | null;
}

function isAndroidUserAgent() {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
}

function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  const displayMode = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    (window.navigator as NavigatorWithStandalone).standalone === true;
  return displayMode || iosStandalone;
}

/**
 * Banner install PWA khusus Android:
 *  - Hanya aktif di perangkat Android dan hanya tampil setelah browser
 *    mengirim `beforeinstallprompt`.
 *  - Render pertama selalu `null` sehingga tidak ada hydration mismatch dan
 *    tidak ada layout shift (posisi fixed di luar aliran dokumen).
 *  - Tombol "Instal" memanggil prompt native browser; banner hilang setelah
 *    prompt dipakai atau aplikasi terpasang.
 */
export function AndroidInstallBanner() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [domain, setDomain] = useState('');

  useEffect(() => {
    if (!isAndroidUserAgent() || isStandaloneMode()) return;

    setDomain(window.location.hostname.replace(/^www\./, ''));

    const win = window as WindowWithAndroidInstallPrompt;
    const existing = win.__kabarlokaAndroidInstallPrompt;
    if (existing) setPromptEvent(existing);

    const handleBeforeInstallPrompt = (event: Event) => {
      // Tahan mini-infobar bawaan; install hanya dipicu dari tombol banner.
      event.preventDefault();
      const prompt = event as BeforeInstallPromptEvent;
      win.__kabarlokaAndroidInstallPrompt = prompt;
      setPromptEvent(prompt);
    };

    const handleAppInstalled = () => {
      win.__kabarlokaAndroidInstallPrompt = null;
      setPromptEvent(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // Service worker ringan tanpa cache, hanya untuk memenuhi syarat instalasi
  // browser Android. Tidak dijalankan di desktop maupun saat `next dev`.
  useEffect(() => {
    if (!isAndroidUserAgent()) return;
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // Registrasi gagal (mis. mode privat): banner tetap berjalan normal.
      });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
    }

    return () => window.removeEventListener('load', register);
  }, []);

  const handleInstall = useCallback(async () => {
    const prompt = promptEvent;
    if (!prompt) return;

    // Event beforeinstallprompt hanya bisa dipakai sekali.
    const win = window as WindowWithAndroidInstallPrompt;
    win.__kabarlokaAndroidInstallPrompt = null;
    setPromptEvent(null);

    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch {
      // Prompt sudah tidak tersedia; browser dapat mengirim event baru.
    }
  }, [promptEvent]);

  if (!promptEvent) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[70] flex justify-center px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <div
        role="region"
        aria-label="Instal aplikasi KABARLOKA"
        className="pointer-events-auto flex w-full max-w-md animate-slide-up items-center gap-3 rounded-2xl border border-border bg-card p-3 text-card-foreground shadow-lift"
      >
        <img
          src="/icons/icon-192.png"
          alt=""
          width={44}
          height={44}
          className="h-11 w-11 shrink-0 rounded-[10px]"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold leading-tight text-foreground">
            Instal KABARLOKA
          </p>
          <p className="mt-0.5 truncate text-xs leading-tight text-muted-foreground">
            {domain || 'kabarloka.vercel.app'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleInstall}
          className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brand px-5 text-[0.8125rem] font-bold text-white transition-colors duration-200 hover:bg-brand-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-card"
        >
          Instal
        </button>
      </div>
    </div>
  );
}
