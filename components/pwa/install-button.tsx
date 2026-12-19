'use client';

import { useEffect, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { useI18n } from '@/components/providers/language-provider';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

interface WindowWithInstallPrompt extends Window {
  /**
   * Diisi oleh script `beforeInteractive` di app/layout.tsx agar event yang
   * datang sebelum React selesai hidrasi tidak hilang.
   */
  __kabarlokaInstallPrompt?: BeforeInstallPromptEvent | null;
}

function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  const displayMode = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone =
    (window.navigator as NavigatorWithStandalone).standalone === true;
  return displayMode || iosStandalone;
}

/**
 * Tombol install native PWA:
 *  - Hanya tampil setelah mount dan saat browser benar-benar mengirim
 *    `beforeinstallprompt` (prompt native tersedia).
 *  - Klik memanggil `prompt()` bawaan browser; tidak ada panduan manual menu
 *    browser dan tidak ada fallback unduhan.
 *  - Otomatis tersembunyi saat sudah berjalan dalam mode standalone
 *    (`display-mode: standalone` atau `navigator.standalone` iOS).
 *  - Render pertama selalu `null`, sehingga tidak ada hydration mismatch.
 */
export function InstallButton({ className }: { className?: string }) {
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null
  );

  useEffect(() => {
    const win = window as WindowWithInstallPrompt;
    const mediaQuery = window.matchMedia('(display-mode: standalone)');

    setStandalone(isStandaloneMode());
    setDeferred(win.__kabarlokaInstallPrompt ?? null);
    setMounted(true);

    const handleBeforeInstallPrompt = (event: Event) => {
      // Tahan mini-infobar bawaan; prompt hanya dipicu dari tombol kita.
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      win.__kabarlokaInstallPrompt = promptEvent;
      setDeferred(promptEvent);
    };

    const handleAppInstalled = () => {
      win.__kabarlokaInstallPrompt = null;
      setDeferred(null);
    };

    const handleDisplayMode = (event: MediaQueryListEvent) => {
      setStandalone(event.matches);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleDisplayMode);
    } else {
      mediaQuery.addListener?.(handleDisplayMode);
    }

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleDisplayMode);
      } else {
        mediaQuery.removeListener?.(handleDisplayMode);
      }
    };
  }, []);

  if (!mounted || standalone || !deferred) return null;

  const handleClick = async () => {
    const promptEvent = deferred;
    if (!promptEvent) return;

    // Event beforeinstallprompt hanya bisa dipakai sekali; bersihkan lebih
    // dulu agar klik ganda tidak memanggil prompt() yang sudah kedaluwarsa.
    const win = window as WindowWithInstallPrompt;
    win.__kabarlokaInstallPrompt = null;
    setDeferred(null);

    try {
      await promptEvent.prompt();
      await promptEvent.userChoice;
    } catch {
      // Prompt tidak dapat ditampilkan lagi; browser dapat mengirim event baru.
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={t('Pasang aplikasi KABARLOKA')}
      title={t('Pasang aplikasi KABARLOKA')}
      className={`inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-brand/30 bg-brand/5 text-brand transition-colors duration-200 hover:bg-brand hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:w-auto lg:px-3.5 ${className ?? ''}`}
    >
      <Smartphone className="h-4 w-4 shrink-0" aria-hidden />
      <span className="hidden text-[0.625rem] font-bold uppercase tracking-[0.12em] lg:inline">
        {t('Install')}
      </span>
    </button>
  );
}
