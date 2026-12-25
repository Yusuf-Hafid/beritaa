'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { articleHref } from '@/lib/article-route';
import { cn } from '@/lib/utils';
import { getCategory } from '@/data/categories';
import { MediaThumbnail } from '@/components/news/media-thumbnail';
import type { SearchIndexItem } from '@/lib/types';
import { useI18n } from '@/components/providers/language-provider';

/** Lowercase, strip diacritics, and collapse whitespace so comparisons are stable. */
const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Strict prefix match: the normalized keyword must begin the normalized text,
 * so "i" finds "Internasional" but not "Teknologi" or "Inflasi".
 */
const matchesPrefix = (text: string, keyword: string) =>
  normalize(text).startsWith(keyword);

interface SearchBarProps extends React.InputHTMLAttributes<HTMLInputElement> {
  items?: SearchIndexItem[];
  onClear?: () => void;
  compact?: boolean;
  maxResults?: number;
  /** Header desktop instance: the wrapper widens on focus (picker keeps its space). */
  expandOnDesktop?: boolean;
  /** Reports the focus-zoom state so the header can free room for the wider field. */
  onZoomChange?: (zoomed: boolean) => void;
  /** Reports hover state so parent (e.g. header) can resize. */
  onHoverChange?: (hovered: boolean) => void;
  /** Opens the results list on hover without requiring focus/click. */
  hoverOpen?: boolean;
  dropdownClassName?: string;
  /**
   * Id stabil untuk listbox hasil. Header dirender dua kali oleh stream
   * (fallback Suspense + konten), dan `useId` berbasis posisi pohon memberi
   * id berbeda antara server dan client. Pemanggil yang bisa muncul ganda
   * mengirim id tetap agar `aria-controls` selalu identik.
   */
  listboxId?: string;
}

export function SearchBar({
  items = [],
  compact,
  className,
  maxResults = 6,
  expandOnDesktop,
  onZoomChange,
  onHoverChange,
  hoverOpen,
  dropdownClassName,
  listboxId,
  onChange,
  onKeyDown,
  onFocus,
  ...props
}: SearchBarProps) {
  const router = useRouter();
  const { t, lang } = useI18n();
  // Cadangan bila pemanggil tidak mengirim id tetap.
  const generatedListId = useId();
  const listId = listboxId ?? generatedListId;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  // Focus zoom: while active, a black translucent backdrop dims the page.
  const [zoomed, setZoomed] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const clearHoverTimer = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  const handleHoverEnter = () => {
    clearHoverTimer();
    onHoverChange?.(true);
    setOpen(true);
    // Let the user type immediately on hover without an extra click. Skip
    // re-focusing when the field is already focused to avoid extra re-renders.
    if (document.activeElement !== inputRef.current) {
      inputRef.current?.focus({ preventScroll: true });
    }
  };

  const handleHoverLeave = () => {
    // Clear any pending timer first so a previous leave never fires late.
    clearHoverTimer();
    const inputFocused = document.activeElement === inputRef.current;
    const hasQuery = query.trim().length > 0;
    // Keep the search open while the user is actively typing, even if the
    // pointer leaves the area.
    if (inputFocused && hasQuery) {
      onHoverChange?.(false);
      return;
    }
    // Close immediately (no delay) so the UI returns to normal without lag.
    if (zoomed) {
      setZoomed(false);
      onZoomChange?.(false);
      inputRef.current?.blur();
    }
    onHoverChange?.(false);
    setOpen(false);
    setActiveIndex(-1);
  };

  useEffect(() => () => clearHoverTimer(), []);

  // If the field unmounts while zoomed (e.g. the mobile panel closes), release
  // the header state so the layout returns to normal.
  useEffect(() => () => onZoomChange?.(false), [onZoomChange]);

  // Hover-to-open: show the results list while hovered, and close it again when
  // the pointer leaves unless the field is actively focused/being typed in.
  useEffect(() => {
    if (hoverOpen) {
      setOpen(true);
    } else if (!zoomed) {
      setOpen(false);
      setActiveIndex(-1);
    }
  }, [hoverOpen, zoomed]);

  const keyword = normalize(query);

  const results = useMemo(() => {
    // Empty input lists the latest articles so the dropdown is useful on focus.
    // Selalu batasi jumlah hasil: tanpa query, jangan render seluruh indeks
    // (bisa puluhan gambar sekaligus dan memicu lonjakan koneksi).
    const validItems = items.filter((item) => articleHref(item.slug) !== null);
    if (!keyword) return validItems.slice(0, maxResults);
    return validItems
      .filter((item) => {
        const categoryName =
          getCategory(item.category)?.name ?? item.category.replace(/-/g, ' ');
        return (
          matchesPrefix(item.title, keyword) ||
          matchesPrefix(categoryName, keyword) ||
          matchesPrefix(item.category.replace(/-/g, ' '), keyword)
        );
      })
      .slice(0, maxResults);
  }, [items, keyword, maxResults]);

  const isOpen = open && items.length > 0;

  /**
   * Leaving the zoom is deliberate: only a click on the backdrop, Escape, or
   * picking a result (which navigates away) brings the page back to normal.
   */
  const close = () => {
    setOpen(false);
    setActiveIndex(-1);
    if (zoomed) {
      setZoomed(false);
      onZoomChange?.(false);
      inputRef.current?.blur();
    }
  };

  // Interaksi di luar kolom selalu menutup dropdown sekaligus melepas backdrop
  // zoom. Tanpa ini, menekan tombol bahasa di header saat pencarian masih
  // fokus membuka panel bahasa tepat di bawah panel hasil pencarian yang masih
  // terbuka, sehingga keduanya bertumpuk di layar `9:16`.
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen, zoomed]);

  return (
    <div
      ref={rootRef}
      onMouseEnter={handleHoverEnter}
      onMouseLeave={handleHoverLeave}
      className={cn(
        'relative flex items-center',
        compact ? 'w-10' : 'w-full',
        // The header wrapper owns the widened width; this only animates it.
        !compact && expandOnDesktop && 'xl:transition-[width] xl:duration-200',
        zoomed && 'z-50',
        className,
      )}
    >
      {/* Black translucent backdrop around the focused field: above page content,
          below the field and the results dropdown. */}
      {mounted &&
        zoomed &&
        createPortal(
          <div
            aria-hidden
            onPointerDown={close}
            className="fixed inset-0 z-40 bg-black/50"
          />,
          document.body,
        )}

      <Search
        className={cn(
          'pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground transition-opacity',
          compact ? 'opacity-0' : 'opacity-100',
        )}
      />
      <input
        {...props}
        ref={inputRef}
        type="search"
        value={query}
        autoComplete="off"
        placeholder={compact ? '' : t('Cari berita...')}
        aria-label={t('Cari berita')}
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-haspopup="listbox"
        aria-activedescendant={
          activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined
        }
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(-1);
          setOpen(true);
          onChange?.(event);
        }}
        onFocus={(event) => {
          setOpen(true);
          setZoomed(true);
          onZoomChange?.(true);
          onFocus?.(event);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            if (isOpen || zoomed) event.preventDefault();
            close();
          } else if (event.key === 'ArrowDown' && results.length > 0) {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) => (index + 1) % results.length);
          } else if (event.key === 'ArrowUp' && results.length > 0) {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) => (index <= 0 ? results.length - 1 : index - 1));
          } else if (event.key === 'Enter' && isOpen && activeIndex >= 0) {
            event.preventDefault();
            const target = results[activeIndex];
            const targetHref = target ? articleHref(target.slug) : null;
            if (targetHref) {
              close();
              router.push(targetHref);
            }
          }
          onKeyDown?.(event);
        }}
        className={cn(
          'w-full rounded-full border border-border bg-muted/50 py-1.5 pl-9 pr-10 text-xs text-foreground placeholder:text-muted-foreground transition-all focus:border-brand focus:bg-background focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-brand/20',
          compact && 'cursor-pointer border-transparent bg-transparent',
        )}
      />

      {isOpen && (
        <div
          className={cn(
            'absolute inset-x-0 top-full z-50 mt-2 max-w-full overflow-x-hidden overflow-hidden rounded-xl border border-border bg-card shadow-lift animate-slide-up',
            compact ? 'w-72 max-w-[calc(100vw-2rem)]' : 'right-0',
            dropdownClassName,
          )}
        >
          {results.length > 0 ? (
            <ul
              id={listId}
              role="listbox"
              aria-label={keyword ? t('Hasil pencarian') : t('Semua berita')}
              className="max-h-[22rem] overflow-y-auto py-1"
            >
              {results.map((item, index) => {
                const category = getCategory(item.category);
                const href = articleHref(item.slug);
                if (!href) return null;

                return (
                  <li
                    key={item.slug}
                    id={`${listId}-option-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                  >
                    <Link
                      href={href}
                      onClick={close}
                      onMouseEnter={() => setActiveIndex(index)}
                      className={cn(
                        'flex items-start gap-3 px-3 py-2.5 transition-colors',
                        index === activeIndex ? 'bg-muted' : 'hover:bg-muted/60',
                      )}
                    >
                      <div className="relative h-11 w-11 flex-shrink-0 overflow-hidden rounded-md bg-muted">
                        <MediaThumbnail
                          src={item.thumbnailUrl}
                          alt=""
                          sizes="44px"
                          className="object-cover"
                        />
                      </div>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {category && (
                            <span
                              className="text-[0.5rem] font-extrabold uppercase tracking-[0.14em]"
                              style={{ color: category.color }}
                            >
                              {t(category.name)}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block line-clamp-2 font-serif text-sm font-bold leading-snug text-foreground">
                          {item.title}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-4 py-5 text-xs leading-relaxed text-muted-foreground">
              {keyword ? (
                <>
                  {t('Tidak ada berita yang cocok dengan')}{' '}
                  <span className="font-semibold text-foreground">“{query.trim()}”</span>.
                </>
              ) : (
                t('Belum ada berita untuk ditampilkan.')
              )}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
