'use client';

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Inbox,
  Layers,
  MailX,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { Container } from '@/components/ui/container';
import { Breadcrumb } from '@/components/layout/breadcrumb';
import {
  NewsletterForm,
  NEWSLETTER_EDITION_SCHEDULE_LABELS,
} from './newsletter-form';
import { UnsubscribeForm } from './unsubscribe-form';
import { useI18n } from '@/components/providers/language-provider';
import {
  NEWSLETTER_EDITION_OPTIONS,
  getNextEditionOccurrence,
  type NewsletterEdition,
} from '@/lib/newsletter-editions';

export type NewsletterEditionId = NewsletterEdition;

export interface SubscriberCounts {
  total: number;
  editions: Record<NewsletterEditionId, number>;
}

interface NewsletterPageClientProps {
  counts: SubscriberCounts | null;
  initialNotice?: { type: 'verify' | 'unsubscribe'; status: string } | null;
}

const NOTICE_MESSAGES: Record<string, { ok: boolean; text: string }> = {
  'verify:success': { ok: true, text: 'Email terverifikasi. Langganan Anda sudah aktif.' },
  'verify:expired': { ok: false, text: 'Tautan verifikasi sudah kedaluwarsa. Silakan daftar ulang.' },
  'verify:invalid': { ok: false, text: 'Tautan verifikasi tidak valid.' },
  'verify:error': { ok: false, text: 'Verifikasi gagal diproses. Coba lagi nanti.' },
  'verify:unavailable': { ok: false, text: 'Layanan newsletter belum tersedia. Coba lagi nanti.' },
  'unsubscribe:success': { ok: true, text: 'Langganan Anda telah dibatalkan.' },
  'unsubscribe:expired': { ok: false, text: 'Tautan pembatalan sudah kedaluwarsa. Silakan minta tautan baru.' },
  'unsubscribe:invalid': { ok: false, text: 'Tautan pembatalan tidak valid.' },
  'unsubscribe:error': { ok: false, text: 'Pembatalan gagal diproses. Coba lagi nanti.' },
  'unsubscribe:unavailable': { ok: false, text: 'Layanan newsletter belum tersedia. Coba lagi nanti.' },
};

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

export function NewsletterPageClient({
  counts,
  initialNotice = null,
}: NewsletterPageClientProps) {
  const { t, lang } = useI18n();
  const notice = initialNotice
    ? NOTICE_MESSAGES[`${initialNotice.type}:${initialNotice.status}`]
    : undefined;
  const [localSchedules, setLocalSchedules] = useState<Record<
    NewsletterEditionId,
    string
  > | null>(null);

  // Dihitung setelah mount agar tidak terjadi hydration mismatch: jam lokal
  // hanya diketahui dari zona waktu perangkat pembaca.
  useEffect(() => {
    const now = new Date();
    const next = {} as Record<NewsletterEditionId, string>;
    for (const edition of NEWSLETTER_EDITION_OPTIONS) {
      const occurrence = getNextEditionOccurrence(edition.id, now);
      try {
        next[edition.id] = new Intl.DateTimeFormat(
          lang === 'id' ? 'id-ID' : lang,
          {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZoneName: 'short',
          },
        ).format(occurrence);
      } catch {
        next[edition.id] = occurrence.toLocaleString();
      }
    }
    setLocalSchedules(next);
  }, [lang]);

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
          <div className="relative pb-8 pt-1">
            <h1 className="font-serif text-display font-black tracking-tight text-white">
              {t('Newsletter')}
            </h1>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-white/80">
              {t('Kami merangkum yang penting, menjelaskan konteksnya, dan tidak mengirim lebih dari yang bisa Anda baca.')}
            </p>
          </div>
        </Container>
      </div>

      <Container className="py-14">
        {notice && (
          <div
            role={notice.ok ? 'status' : 'alert'}
            className={
              notice.ok
                ? 'mb-6 flex items-start gap-2 rounded-xl border border-brand/30 bg-brand/10 p-4 text-sm text-foreground'
                : 'mb-6 flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-foreground'
            }
          >
            {notice.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
            )}
            <span>{t(notice.text)}</span>
          </div>
        )}
        {/* Urutan mobile/Android: Mengapa berlangganan (hanya tampil di mobile) */}
        <section className="mb-10 rounded-2xl border border-border bg-muted/40 p-5 shadow-card sm:p-7 lg:hidden">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-brand">
            {t('Newsletter')}
          </p>
          <h2 className="mt-1 font-serif text-xl font-black tracking-tight text-foreground sm:text-2xl">
            {t('Mengapa berlangganan')}
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-4 shadow-card">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <Layers className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-2 text-sm font-bold text-foreground">{t('Diringkas redaksi')}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {t('Bukan tautan acak: setiap item dipilih dan diberi konteks oleh editor.')}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4 shadow-card">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <ShieldCheck className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-2 text-sm font-bold text-foreground">{t('Tanpa spam')}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {t('Satu email per edisi, tanpa promosi terselubung atau email susulan.')}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4 shadow-card">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <SlidersHorizontal className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-2 text-sm font-bold text-foreground">{t('Mudah dikelola')}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {t('Ubah preferensi atau berhenti kapan saja melalui tautan di footer email.')}
              </p>
            </div>
          </div>
        </section>

        <div className="grid gap-10 lg:grid-cols-3">
          {/* Form + Unsubscribe */}
          <div className="order-2 space-y-6 lg:col-span-2 lg:order-none">
          <section
            className="rounded-2xl border border-border bg-card p-6 shadow-card sm:p-8"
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

          {/* Unsubscribe */}
          <section
            className="rounded-2xl border border-border bg-card p-6 shadow-card sm:p-8"
            aria-labelledby="batal-title"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <MailX className="h-5 w-5" aria-hidden />
              </span>
              <h2
                id="batal-title"
                className="font-serif text-h2 font-black tracking-tight text-foreground"
              >
                {t('Batalkan newsletter')}
              </h2>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              {t('Masukkan alamat email yang terdaftar. Kami akan mengirim tautan konfirmasi ke email Anda sebelum langganan dibatalkan.')}
            </p>

            <div className="mt-6">
              <UnsubscribeForm />
            </div>
          </section>
          </div>

          {/* Editions */}
          <aside aria-labelledby="jadwal-title" className="order-1 lg:order-none">
            <h2
              id="jadwal-title"
              className="font-serif text-xl font-bold text-foreground"
            >
              {t('Jadwal pengiriman edisi')}
            </h2>
            <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3.5 text-xs leading-relaxed text-muted-foreground">
              <p className="flex items-start gap-1.5">
                <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden />
                <span>
                  {t('Jadwal pengiriman semua edisi berpatokan pada WIB (UTC+7).')}
                  <span className="mt-1 block">
                    <strong className="font-semibold text-foreground">{t('Indonesia:')}</strong>{' '}
                    {t('WIB (UTC+7) sesuai jam terbit, WITA (UTC+8) +1 jam, WIT (UTC+9) +2 jam.')}
                  </span>
                  <span className="mt-1 block">
                    <strong className="font-semibold text-foreground">{t('Luar negeri:')}</strong>{' '}
                    {t('waktu terima di kotak masuk mengikuti konversi zona waktu setempat/perangkat masing-masing dari jadwal WIB (UTC+7). Tanggal dan hari setempat bisa berbeda jika selisih zona waktu melewati pergantian hari WIB.')}
                  </span>
                  <span className="mt-1 block">
                    {t('Pengiriman otomatis dapat berlangsung kapan saja dalam jendela jadwal WIB: Harian setiap hari 06.00–06.59, Ekonomi & Pasar Senin–Jumat 07.00–07.59 (tidak terbit Sabtu–Minggu), Analisis Mingguan setiap Sabtu 09.00–09.59. Penjadwal platform dapat menunda eksekusi hingga akhir jam.')}
                  </span>
                </span>
              </p>
            </div>
            <h2
              id="edisi-title"
              className="mt-8 font-serif text-xl font-bold text-foreground"
            >
              {t('Edisi yang tersedia')}
            </h2>
            <div className="mt-4 space-y-3">
              {NEWSLETTER_EDITION_OPTIONS.map((edition) => (
                <div
                  key={edition.id}
                  className="rounded-xl border border-border bg-card p-5 shadow-card"
                >
                  <h3 className="font-serif text-base font-bold text-foreground">
                    {t(edition.label)}
                  </h3>
                  <p className="mt-1 flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-[0.08em] text-brand">
                    <Clock3 className="h-3 w-3 shrink-0" aria-hidden />
                    {t(NEWSLETTER_EDITION_SCHEDULE_LABELS[edition.id])}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {t(edition.description)}
                  </p>
                  {localSchedules && (
                    <p className="mt-1.5 break-words text-xs text-muted-foreground">
                      {t('Waktu setempat Anda (perkiraan):')}{' '}
                      {localSchedules[edition.id]}
                    </p>
                  )}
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

        {/* ── Why subscribe ── (desktop only; mobile version above grid) */}
        <section className="hidden mt-14 rounded-2xl border border-border bg-muted/40 p-5 shadow-card sm:p-7 lg:block">
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-brand">
            {t('Newsletter')}
          </p>
          <h2 className="mt-1 font-serif text-xl font-black tracking-tight text-foreground sm:text-2xl">
            {t('Mengapa berlangganan')}
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-4 shadow-card">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <Layers className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-2 text-sm font-bold text-foreground">{t('Diringkas redaksi')}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {t('Bukan tautan acak: setiap item dipilih dan diberi konteks oleh editor.')}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4 shadow-card">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <ShieldCheck className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-2 text-sm font-bold text-foreground">{t('Tanpa spam')}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {t('Satu email per edisi, tanpa promosi terselubung atau email susulan.')}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4 shadow-card">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <SlidersHorizontal className="h-4 w-4" aria-hidden />
              </span>
              <p className="mt-2 text-sm font-bold text-foreground">{t('Mudah dikelola')}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {t('Ubah preferensi atau berhenti kapan saja melalui tautan di footer email.')}
              </p>
            </div>
          </div>
        </section>
      </Container>
    </>
  );
}