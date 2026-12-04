'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  threshold?: number;
}

/**
 * Reveals content once it enters the viewport.
 * Uses IntersectionObserver + CSS transitions with editorial cubic-bezier easing.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  threshold = 0.08,
}: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  // Konten yang sudah berada di viewport pertama harus terlihat sejak paint
  // pertama (kandidat LCP), bukan menunggu hidrasi. Animasi scroll-reveal
  // hanya dipasang untuk konten yang masih di bawah lipatan.
  const [phase, setPhase] = useState<'idle' | 'hidden' | 'visible'>('idle');

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhase('visible');
      return;
    }

    if (node.getBoundingClientRect().top < window.innerHeight) {
      setPhase('visible');
      return;
    }

    setPhase('hidden');

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setPhase('visible');
          observer.disconnect();
        }
      },
      { threshold, rootMargin: '0px 0px -6% 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [threshold]);

  return (
    <div
      ref={ref}
      data-reveal={
        phase === 'hidden' ? 'hidden' : phase === 'visible' ? 'visible' : undefined
      }
      className={cn('reveal', phase === 'visible' && 'is-visible', className)}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}
