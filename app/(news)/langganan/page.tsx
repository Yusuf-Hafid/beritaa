import type { Metadata } from 'next';
import { Clock } from 'lucide-react';
import { Container } from '@/components/ui/container';
import { Breadcrumb } from '@/components/layout/breadcrumb';

export const metadata: Metadata = {
  title: 'Langganan',
  description: 'Halaman langganan INDONEWS sedang disiapkan.',
};

export default function LanggananPage() {
  return (
    <>
      {/* ── Page hero ── */}
      <div
        className="relative overflow-hidden border-b border-border"
        style={{
          background:
            'linear-gradient(135deg, hsl(222 24% 8%) 0%, hsl(220 90% 32%) 100%)',
        }}
      >
        <Container>
          <Breadcrumb items={[{ label: 'Langganan' }]} />
          <div className="relative pb-10 pt-2">
            <p className="eyebrow text-white/70">Dukung Jurnalisme Independen</p>
            <h1 className="mt-2 font-serif text-display font-black tracking-tight text-white">
              Langganan
            </h1>
          </div>
        </Container>
      </div>

      <Container className="py-14">
        <div className="mx-auto flex max-w-xl flex-col items-center rounded-2xl border border-border bg-card p-8 text-center shadow-card sm:p-10">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-brand">
            <Clock className="h-6 w-6" aria-hidden />
          </span>
          <p className="mt-5 text-base leading-relaxed text-foreground sm:text-lg">
            Maaf, sistem langganan belum dibuat harap ditunggu...
          </p>
        </div>
      </Container>
    </>
  );
}
