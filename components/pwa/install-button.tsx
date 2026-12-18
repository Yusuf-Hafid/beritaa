'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, MoreVertical, Share, X } from 'lucide-react';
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

function isIosDevice() {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  // iPadOS 13+ memakai UA desktop Mac; deteksi lewat layar sentuh.
  return (
    window.navigator.platform === 'MacIntel' &&
    window.navigator.maxTouchPoints > 1
  );
}

/**
 * Tombol "Install" PWA:
 *  - Chrome/Edge/Brave/Android: memakai event `beforeinstallprompt`.
 *  - iOS Safari: menampilkan panduan manual "Tambah ke Layar Utama".
 *  - Bila pengguna menutup dialog install, tombol tetap tersedia dengan
 *    panduan manual agar aplikasi masih bisa dipasang lewat menu browser.
 *  - Otomatis tersembunyi saat aplikasi sudah berjalan standalone/terpasang.
 *
 * Render pertama selalu `null` (baik di server maupun client), sehingga tidak
 * ada hydration mismatch; tombol baru muncul setelah status browser diketahui.
 */
export function InstallButton({ className }: { className?: string }) {
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [ios, setIos] = useState(false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null
  );
  const [dismissed, setDismissed] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    setInstalled(isStandaloneMode());
    setIos(isIosDevice());

    const win = window as WindowWithInstallPrompt;

    // Event yang sudah ditangkap script beforeInteractive sebelum hidrasi.
    if (win.__kabarlokaInstallPrompt) {
      setDeferred(win.__kabarlokaInstallPrompt);
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      // Tahan mini-infobar bawaan; prompt dipicu dari tombol kita.
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      win.__kabarlokaInstallPrompt = promptEvent;
      setDeferred(promptEvent);
      setDismissed(false);
    };

    const handleAppInstalled = () => {
      win.__kabarlokaInstallPrompt = null;
      setInstalled(true);
      setDeferred(null);
      setHelpOpen(false);
    };

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayMode = (event: MediaQueryListEvent) => {
      if (event.matches) setInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery.addEventListener?.('change', handleDisplayMode);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery.removeEventListener?.('change', handleDisplayMode);
    };
  }, []);

  // Tutup panduan dengan Escape atau ketukan di luar panel.
  useEffect(() => {
    if (!helpOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHelpOpen(false);
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (
        rootRef.current &&
        !rootRef.current.contains(event.target as Node)
      ) {
        setHelpOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [helpOpen]);

  if (!mounted || installed) return null;

  // Tanpa prompt native, tombol hanya ditampilkan untuk iOS atau setelah
  // pengguna menutup dialog install (agar panduan manual tetap bisa diakses).
  const canShowManualGuide = ios || dismissed;
  if (!deferred && !canShowManualGuide) return null;

  const manualGuideAvailable = !deferred;

  const handleClick = async () => {
    if (!deferred) {
      setHelpOpen((open) => !open);
      return;
    }

    const promptEvent = deferred;

    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;

      if (choice.outcome === 'accepted') {
        setInstalled(true);
        setHelpOpen(false);
      } else {
        // Dialog ditutup: jangan hilangkan tombol, tampilkan panduan manual.
        setDismissed(true);
      }
    } catch {
      // Prompt tidak bisa ditampilkan lagi; sediakan jalur manual.
      setDismissed(true);
    } finally {
      (window as WindowWithInstallPrompt).__kabarlokaInstallPrompt = null;
      setDeferred(null);
    }
  };

  return (
    <div ref={rootRef} className={`sm:relative ${className ?? ''}`}>
      <button
        type="button"
        onClick={handleClick}
        aria-label={t('Pasang aplikasi KABARLOKA')}
        title={t('Pasang aplikasi KABARLOKA')}
        aria-expanded={manualGuideAvailable ? helpOpen : undefined}
        aria-haspopup={manualGuideAvailable ? 'dialog' : undefined}
        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-brand/30 bg-brand/5 text-brand transition-colors duration-200 hover:bg-brand hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-background xl:w-auto xl:px-3.5"
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden />
        <span className="hidden text-[0.625rem] font-bold uppercase tracking-[0.12em] xl:inline">
          {t('Install')}
        </span>
      </button>

      {helpOpen && manualGuideAvailable && (
        <div
          role="dialog"
          aria-label={t('Cara memasang aplikasi KABARLOKA')}
          className="animate-slide-up absolute right-4 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-card p-4 text-left text-card-foreground shadow-lift sm:right-0"
        >
          <div className="mb-2 flex items-start justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-brand">
              {ios ? t('Pasang di iPhone/iPad') : t('Pasang KABARLOKA')}
            </p>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              aria-label={t('Tutup panduan')}
              className="-mr-1 -mt-1 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>

          {ios ? (
            <ol className="space-y-2 text-xs leading-relaxed text-muted-foreground">
              <li className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[0.625rem] font-bold text-brand">
                  1
                </span>
                <span>
                  {t('Ketuk ikon Bagikan')} (
                  <Share
                    className="inline h-3.5 w-3.5 align-[-2px]"
                    aria-hidden
                  />
                  ) {t('di bilah Safari.')}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[0.625rem] font-bold text-brand">
                  2
                </span>
                <span>
                  {t('Pilih "Tambah ke Layar Utama", lalu ketuk Tambah.')}
                </span>
              </li>
            </ol>
          ) : (
            <>
              <ol className="space-y-2 text-xs leading-relaxed text-muted-foreground">
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[0.625rem] font-bold text-brand">
                    1
                  </span>
                  <span>
                    {t('Buka menu browser')} (
                    <MoreVertical
                      className="inline h-3.5 w-3.5 align-[-2px]"
                      aria-hidden
                    />
                    ) {t('di kanan atas.')}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[0.625rem] font-bold text-brand">
                    2
                  </span>
                  <span>
                    {t(
                      'Pilih "Install aplikasi" atau "Tambahkan ke layar utama".'
                    )}
                  </span>
                </li>
              </ol>
              <p className="mt-3 border-t border-border/70 pt-2 text-[0.6875rem] leading-relaxed text-muted-foreground">
                {t(
                  'Di desktop, Anda juga dapat memakai ikon install di bilah alamat.'
                )}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
