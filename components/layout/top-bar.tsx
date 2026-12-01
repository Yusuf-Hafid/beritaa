'use client';

import { useEffect, useState } from 'react';
import { Container } from '@/components/ui/container';
import { formatTanggal, formatJam } from '@/lib/format';
import { useI18n } from '@/components/providers/language-provider';

export function TopBar() {
  const { lang } = useI18n();
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const interval = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="border-b border-border bg-background text-foreground">
      <Container>
        <div className="flex h-9 items-center text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          <span className="whitespace-nowrap tabular-nums">
            {now ? formatTanggal(now, lang) : ' '}
          </span>
          <span className="mx-2 h-3 w-px shrink-0 bg-border" aria-hidden />
          <span className="whitespace-nowrap tabular-nums">
            {now ? formatJam(now, lang) : ' '}
          </span>
        </div>
      </Container>
    </div>
  );
}
