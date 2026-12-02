'use client';

import {
  Clock3,
  Inbox,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { Container } from '@/components/ui/container';
import { Breadcrumb } from '@/components/layout/breadcrumb';
import { NewsletterForm } from './newsletter-form';
import { useI18n } from '@/components/providers/language-provider';

export type NewsletterEditionId = 'harian' | 'ekonomi' | 'teknologi' | 'mingguan';

export interface SubscriberCounts {
  total: number;
  editions: Record<NewsletterEditionId, number>;
}

interface NewsletterPageClientProps {
  counts: SubscriberCounts | null;
}

const editions: {
  id: NewsletterEditionId;
  title: string;
  schedule: string;
  description: string;
}[] = [
  {
    id: 'harian',
    title: 'Ringkasan Harian',
    schedule: 'Setiap hari, 06.00 WIB',
    description:
      'Sepuluh berita paling penting dalam satu email singkat — cocok dibaca sambil sarapan.',
  },
  {
    id: 'ekonomi',
    title: 'Ekonomi & Pasar',
    schedule: 'Senin–Jumat, 07.30 WIB',
    description:
      'Pergerakan indeks, kebijakan fiskal, dan konteks data yang jarang dijelaskan media lain.',
  },
  {
    id: 'mingguan',
    title: 'Analisis Mingguan',
    schedule: 'Sabtu, 09.00 WIB',
    description:
      'Satu tulisan panjang dari meja redaksi: liputan mendalam, wawancara, dan data terbuka.',
  },
];

const numberFormat = new Intl.NumberFormat('id-ID');
const COUNT_TOKEN = /[\d.,]+\+?/;

/**
 * Kunci i18n masih menyimpan angka contoh (file i18n di luar cakupan
 * perubahan). Angka itu dipakai sebagai token, lalu diganti jumlah asli
 * dari database. `plus` menambahkan "+" seperti pada label total.
 */
function withCount(template: string, count: number, plus = false): string {
  return template.replace(COUNT_TOKEN, `${numberFormat.format(count)}${plus ? '+' : ''}`);
}

export function NewsletterPageClient({ counts }: NewsletterPageClientProps) {
  const { t } = useI18n();

  return (
    <>
      {/* ── Page hero ── */}
      <div
        className="relative overflow-hidden border-b border-border"
        style={{
          background:
            'linear-gradient(135deg, hsl(222 24% 8%) 0%, hsl(186 96% 26%) 100%)',
        }}
      >
        <Container>
          <Breadcrumb
            items={[{ label: t('Newsletter') }]}
            currentClassName="text-muted-foreground"
          />
          <div className="relative pb-10 pt-2">
            <p className="eyebrow text-white/70">{t('Surat dari Redaksi')}</p>
            <h1 className="mt-2 font-serif text-display font-black tracking-tight text-white">
              {t('Newsletter')}
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-white/80">
              {t('Kami merangkum yang penting, menjelaskan konteksnya, dan tidak mengirim lebih dari yang bisa Anda baca.')}
            </p>
          </div>
        </Container>
      </div>

      <Container className="py-14">
        <div className="grid gap-10 lg:grid-cols-3">
          {/* Form */}
          <section
            className="rounded-2xl border border-border bg-card p-6 shadow-card sm:p-8 lg:col-span-2"
            aria-labelledby="daftar-title"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <Inbox className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <h2
                  id="daftar-title"
                  className="font-serif text-h2 font-black tracking-tight text-foreground"
                >
                  {t('Daftar newsletter')}
                </h2>
                {counts && (
                  <p className="text-sm text-muted-foreground">
                    {withCount(
                      t('134.000+ pembaca sudah berlangganan'),
                      counts.total,
                      true
                    )}
                  </p>
                )}
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              {t('Pilih edisi yang Anda inginkan. Kami tidak membagikan alamat email ke pihak ketiga dan tidak mengirim email di luar jadwal edisi.')}
            </p>

            <div className="mt-6">
              <NewsletterForm />
            </div>
          </section>

          {/* Editions */}
          <aside aria-labelledby="edisi-title">
            <h2
              id="edisi-title"
              className="font-serif text-xl font-bold text-foreground"
            >
              {t('Edisi yang tersedia')}
            </h2>
            <div className="mt-4 space-y-3">
              {editions.map((edition) => (
                <div
                  key={edition.title}
                  className="rounded-xl border border-border bg-card p-5 shadow-card"
                >
                  <h3 className="font-serif text-base font-bold text-foreground">
                    {t(edition.title)}
                  </h3>
                  <p className="mt-1 flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-[0.08em] text-brand">
                    <Clock3 className="h-3 w-3" aria-hidden />
                    {t(edition.schedule)}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {t(edition.description)}
                  </p>
                  {counts && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      {withCount(t('84.200 pembaca'), counts.editions[edition.id])}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </aside>
        </div>

        {/* ── Why subscribe ── */}
        <section className="mt-14 rounded-2xl border border-border bg-muted/40 p-7">
          <h2 className="font-serif text-xl font-bold text-foreground">
            {t('Mengapa berlangganan')}
          </h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-5 shadow-card">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <Layers className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-3 text-sm font-bold text-foreground">{t('Diringkas redaksi')}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {t('Bukan tautan acak: setiap item dipilih dan diberi konteks oleh editor.')}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-5 shadow-card">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <ShieldCheck className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-3 text-sm font-bold text-foreground">{t('Tanpa spam')}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {t('Satu email per edisi, tanpa promosi terselubung atau email susulan.')}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-5 shadow-card">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <SlidersHorizontal className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-3 text-sm font-bold text-foreground">{t('Mudah dikelola')}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {t('Ubah preferensi atau berhenti kapan saja melalui tautan di footer email.')}
              </p>
            </div>
          </div>
        </section>
      </Container>
    </>
  );
}