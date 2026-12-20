'use client';

import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTheme } from 'next-themes';
import { Sun, Moon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useI18n } from '@/components/providers/language-provider';

type ThemeName = 'light' | 'dark';

interface ViewTransitionLike {
  ready: Promise<void>;
  finished: Promise<void>;
}

type StartViewTransition = (callback: () => void) => ViewTransitionLike;

const REVEAL_EXPAND_MS = 300;
/** A weak GPU composites the full-viewport masked layer slower, so reveal sooner. */
const REVEAL_EXPAND_MS_LOW_POWER = 240;
const SWITCH_EASING = 'cubic-bezier(0.4, 0, 0.2, 1)';
const SWITCHING_ATTR = 'data-theme-switching';
const REVEAL_FAILSAFE_MS = 400;

interface ThemeSwitcherProps {
  className?: string;
  variant?: 'icon' | 'label';
}

/**
 * Writes the theme to the DOM immediately. next-themes applies its class inside
 * an effect (after paint), which meant the View Transition snapshot was taken
 * before the new colors existed — the circle revealed the old theme and then
 * the page snapped. Applying it inside the transition callback keeps the
 * snapshot and the animation on the same frame.
 */
function applyThemeToDom(theme: ThemeName) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
}

/** One MediaQueryList for the whole page instead of a new one on every click. */
let reducedMotionQuery: MediaQueryList | null = null;

function prefersReducedMotion() {
  if (typeof window === 'undefined') return false;
  reducedMotionQuery ??= window.matchMedia('(prefers-reduced-motion: reduce)');
  return reducedMotionQuery.matches;
}

/**
 * Devices that drop frames while the browser composites the masked snapshot:
 * few cores, little memory, or a compositor that reports slow updates. They
 * still get the circular reveal, but over fewer frames — a longer animation is
 * worse than a quicker one when every single frame is expensive to composite.
 */
let lowPowerDevice: boolean | null = null;

function isLowPowerDevice() {
  if (lowPowerDevice !== null) return lowPowerDevice;
  const cores = navigator.hardwareConcurrency ?? 8;
  const memory =
    (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const slowUpdates = window.matchMedia('(update: slow)').matches;
  lowPowerDevice = cores <= 4 || memory <= 4 || slowUpdates;
  return lowPowerDevice;
}

interface SwitchRequest {
  theme: ThemeName;
  x: number;
  y: number;
  setTheme: (theme: string) => void;
  setPendingTheme: React.Dispatch<React.SetStateAction<ThemeName | null>>;
}

/**
 * A reveal is a page-wide snapshot animation; starting a second one while the
 * first is still capturing would cancel it mid-flight. Clicks that arrive
 * during a reveal are therefore remembered — the header renders two switchers,
 * so this also covers the other instance — and replayed as soon as the current
 * one finishes, instead of being silently dropped.
 */
let queuedSwitch: { theme: ThemeName; x: number; y: number } | null = null;

function startThemeSwitch({
  theme,
  x,
  y,
  setTheme,
  setPendingTheme,
}: SwitchRequest) {
  const root = document.documentElement;

  if (root.hasAttribute(SWITCHING_ATTR)) {
    queuedSwitch = { theme, x, y };
    return;
  }

  setPendingTheme(theme);

  const startViewTransition = (
    document as unknown as { startViewTransition?: StartViewTransition }
  ).startViewTransition;

  if (!startViewTransition || prefersReducedMotion()) {
    applyThemeToDom(theme);
    flushSync(() => setTheme(theme));
    return;
  }

  // Cached before the DOM is touched: nothing below reads geometry again, so
  // the transition cannot thrash layout.
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const endRadius = Math.hypot(
    Math.max(x, viewportWidth - x),
    Math.max(y, viewportHeight - y)
  );
  const duration = isLowPowerDevice()
    ? REVEAL_EXPAND_MS_LOW_POWER
    : REVEAL_EXPAND_MS;

  root.setAttribute(SWITCHING_ATTR, 'true');

  let failsafe = 0;
  let settled = false;

  const cleanup = () => {
    if (settled) return;
    settled = true;
    window.clearTimeout(failsafe);
    root.removeAttribute(SWITCHING_ATTR);

    const queued = queuedSwitch;
    queuedSwitch = null;
    if (queued) startThemeSwitch({ ...queued, setTheme, setPendingTheme });
  };

  // The circle is a clip opened on the *incoming* root snapshot, so the real
  // content of the new theme expands over the old one. No opaque layer is ever
  // placed above the page, and clipping a top-layer pseudo does not repaint
  // what is underneath — that is what keeps this off the main thread.
  const reveal = () => {
    document.documentElement
      .animate(
        {
          // Viewport coordinates: ::view-transition-new(root) is pinned to the
          // viewport origin, so clientX/clientY map 1:1 onto the circle
          // centre. Both were cached above, so no layout read happens here.
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration,
          easing: SWITCH_EASING,
          fill: 'both',
          pseudoElement: '::view-transition-new(root)',
        }
      )
      .finished.then(cleanup)
      .catch(cleanup);
  };

  try {
    const transition = startViewTransition.call(document, () => {
      applyThemeToDom(theme);
      // Force React to commit the next-themes update synchronously so the
      // captured "new" snapshot already carries the target colors.
      flushSync(() => setTheme(theme));
    });

    // Safety net: Web Animation / transition promises can stall (background
    // tab, throttled compositor). Leaving SWITCHING_ATTR behind would swallow
    // every later click.
    failsafe = window.setTimeout(cleanup, duration + REVEAL_FAILSAFE_MS);

    transition.ready.then(reveal).catch(cleanup);
    transition.finished.then(cleanup).catch(cleanup);
  } catch {
    applyThemeToDom(theme);
    flushSync(() => setTheme(theme));
    cleanup();
  }
}

export function ThemeSwitcher({ className, variant = 'icon' }: ThemeSwitcherProps) {
  const { t } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // Optimistic value so the icon / label flip on the very first frame.
  const [pendingTheme, setPendingTheme] = useState<ThemeName | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Drop the optimistic value once next-themes confirms it.
  useEffect(() => {
    if (pendingTheme && resolvedTheme === pendingTheme) setPendingTheme(null);
  }, [pendingTheme, resolvedTheme]);

  const currentTheme: ThemeName =
    pendingTheme ?? (resolvedTheme === 'dark' ? 'dark' : 'light');
  const isDark = currentTheme === 'dark';

  const handleToggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    const isPointer = event.detail !== 0;
    let x = event.clientX;
    let y = event.clientY;

    // Keyboard activation carries no coordinates. Reading the button box only
    // in that path keeps pointer clicks free of a synchronous layout read.
    if (!isPointer) {
      const rect = event.currentTarget.getBoundingClientRect();
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    }

    const theme: ThemeName = isDark ? 'light' : 'dark';
    // Defer the (potentially heavy) view transition so the click handler
    // returns immediately and keeps INP low; the reveal still runs right after.
    setPendingTheme(theme);
    setTimeout(() => {
      startThemeSwitch({
        theme,
        x,
        y,
        setTheme,
        setPendingTheme,
      });
    }, 0);
  };

  if (!mounted) {
    return (
      <button
        type="button"
        aria-label={t('Memuat tombol tema')}
        disabled
        className={cn(
          'inline-flex h-9 w-9 items-center justify-center rounded-full p-2 text-muted-foreground opacity-50',
          className
        )}
      >
        <Sun className="h-4 w-4" aria-hidden />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? t('Beralih ke mode terang') : t('Beralih ke mode gelap')}
      title={isDark ? t('Beralih ke mode terang') : t('Beralih ke mode gelap')}
      className={cn(
        'group relative inline-flex items-center gap-2 rounded-full p-2 text-foreground transition-[background-color] duration-200 hover:bg-muted hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
        className
      )}
    >
      <div className="relative h-5 w-5 flex-shrink-0">
        <Sun
          className={cn(
            'absolute inset-0 h-5 w-5 transition-[transform,opacity] duration-200 transform',
            isDark
              ? 'scale-100 rotate-0 text-amber-400 opacity-100'
              : 'scale-0 -rotate-90 opacity-0'
          )}
          aria-hidden
        />
        <Moon
          className={cn(
            'absolute inset-0 h-5 w-5 transition-[transform,opacity] duration-200 transform',
            isDark
              ? 'scale-0 rotate-90 opacity-0'
              : 'scale-100 rotate-0 text-foreground group-hover:text-brand opacity-100'
          )}
          aria-hidden
        />
      </div>

      {variant === 'label' && (
        <span className="text-xs font-bold uppercase tracking-wider text-foreground">
          {isDark ? t('Gelap') : t('Terang')}
        </span>
      )}
    </button>
  );
}
