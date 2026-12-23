'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { Check, ChevronDown, Globe, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LANGUAGES, getLanguage } from '@/lib/i18n/languages';
import { useI18n } from '@/components/providers/language-provider';

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

/**
 * Pemilih bahasa yang bisa diketik/dicari.
 *
 * Ditempatkan persis di sebelah kiri kolom "Cari berita..." pada header.
 * Pilihan disimpan di cookie sehingga berlaku di semua halaman.
 */
export function LanguageSwitcher({
  className,
  dropdownClassName,
  listboxId,
}: {
  className?: string;
  /**
   * Penjajaran panel pilihan. Di baris pencarian mobile tombol ini berada di
   * sisi kiri, jadi panel harus ikut ke kiri (`left-0`). Penjajaran kanan
   * bawaan hanya aman bila tombol berada dekat tepi kanan (header desktop).
   */
  dropdownClassName?: string;
  listboxId?: string;
}) {
  const { lang, t, setLanguage, pending } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointerTypeRef = useRef('mouse');
  const generatedListId = useId();
  const listId = listboxId ?? generatedListId;
  const current = getLanguage(lang);

  const results = useMemo(() => {
    const keyword = normalize(query);
    if (!keyword) return LANGUAGES;

    return LANGUAGES.filter(
      (language) =>
        normalize(language.native).includes(keyword) ||
        normalize(language.english).includes(keyword) ||
        normalize(language.code).startsWith(keyword),
    );
  }, [query]);

  const clearHoverTimer = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  const close = () => {
    clearHoverTimer();
    setOpen(false);
  };

  // Hover-to-open untuk pointer mouse: panel langsung terbuka dan input
  // pencarian menerima fokus. Pointer sentuh tetap memakai klik (toggle).
  const handlePointerEnter = (event: ReactPointerEvent<HTMLDivElement>) => {
    lastPointerTypeRef.current = event.pointerType;
    if (event.pointerType !== 'mouse') return;
    clearHoverTimer();
    setOpen(true);
  };

  const handlePointerLeave = (event: ReactPointerEvent<HTMLDivElement>) => {
    lastPointerTypeRef.current = event.pointerType;
    if (event.pointerType !== 'mouse') return;
    // Grace singkat agar kursor bisa menyeberangi celah antara tombol dan
    // panel tanpa menutup dropdown (tidak ada flicker tutup-buka).
    clearHoverTimer();
    hoverTimerRef.current = setTimeout(() => {
      hoverTimerRef.current = null;
      setOpen(false);
    }, 180);
  };

  useEffect(() => () => clearHoverTimer(), []);

  // Setiap kali panel terbuka (hover maupun klik), reset pencarian dan
  // pindahkan fokus ke input agar pengguna bisa langsung mengetik.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    inputRef.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  const choose = (code: string) => {
    setLanguage(code);
    close();
    setQuery('');
  };

  return (
    <div
      ref={rootRef}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      className={cn('relative shrink-0', className)}
    >
      <button
        type="button"
        onPointerDown={(event) => {
          lastPointerTypeRef.current = event.pointerType;
        }}
        onClick={(event) => {
          clearHoverTimer();
          // Klik mouse saat panel sudah terbuka karena hover tidak menutup
          // panel (mencegah flicker tutup-buka); sentuh & keyboard toggle.
          if (event.detail > 0 && lastPointerTypeRef.current === 'mouse') {
            setOpen(true);
            return;
          }
          setOpen((value) => !value);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t('Ganti bahasa')}: ${current?.code ?? lang}`}
        title={t('Ganti bahasa')}
        className={cn(
          'flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 text-[0.625rem] font-extrabold uppercase tracking-[0.08em] text-foreground transition-colors hover:border-brand hover:text-brand',
          pending && 'opacity-60',
        )}
      >
        <Globe className="h-3.5 w-3.5" aria-hidden />
        <span>{current?.code ?? lang}</span>
        <ChevronDown
          className={cn('h-3 w-3 transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>

      {open && (
        <div
          className={cn(
            // `max-w` menjaga panel tetap di dalam lebar layar walau viewport
            // lebih sempit dari 16rem (mis. 320px), tanpa mengukur DOM.
            'absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-xl border border-border bg-card shadow-lift animate-slide-up',
            dropdownClassName,
          )}
        >
          <div className="border-b border-border p-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('Cari bahasa...')}
                aria-label={t('Cari bahasa...')}
                aria-controls={listId}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setActive((index) => Math.min(index + 1, results.length - 1));
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    setActive((index) => Math.max(index - 1, 0));
                  } else if (event.key === 'Enter') {
                    event.preventDefault();
                    const target = results[active];
                    if (target) choose(target.code);
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    close();
                  }
                }}
                className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand focus:outline-none"
              />
            </div>
          </div>

          <ul
            id={listId}
            role="listbox"
            aria-label={t('Pilih bahasa')}
            className="max-h-64 overflow-y-auto py-1"
          >
            {results.length === 0 ? (
              <li className="px-3 py-3 text-xs text-muted-foreground">
                {t('Tidak ada bahasa yang cocok.')}
              </li>
            ) : (
              results.map((language, index) => (
                <li key={language.code}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={language.code === lang}
                    onClick={() => choose(language.code)}
                    onMouseEnter={() => setActive(index)}
                    className={cn(
                      'flex w-full items-center gap-2 px-3 py-2 text-left transition-colors',
                      index === active ? 'bg-muted' : 'hover:bg-muted/60',
                    )}
                  >
                    <span className="flex h-6 w-7 shrink-0 items-center justify-center rounded bg-muted text-[0.5625rem] font-black text-muted-foreground">
                      {language.flag}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-foreground">
                        {language.native}
                      </span>
                      <span className="block truncate text-[0.625rem] text-muted-foreground">
                        {language.english}
                      </span>
                    </span>
                    {language.code === lang && (
                      <Check className="h-3.5 w-3.5 text-brand" aria-hidden />
                    )}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
