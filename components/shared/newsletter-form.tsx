'use client';

import { useState, FormEvent, ChangeEvent } from 'react';
import { Mail, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { useI18n } from '@/components/providers/language-provider';

/** Kode error dari API dipetakan ke teks yang diterjemahkan di klien. */
const ERROR_MESSAGES: Record<string, string> = {
  invalid_request: 'Terjadi kesalahan. Coba lagi.',
  invalid_email: 'Alamat email tidak valid.',
  disposable_email: 'Gunakan alamat email aktif, bukan email sementara.',
  undeliverable_domain: 'Domain email tidak ditemukan atau tidak dapat menerima email.',
  email_failed: 'Email verifikasi gagal dikirim. Coba lagi nanti.',
  unavailable: 'Layanan newsletter belum tersedia. Coba lagi nanti.',
  no_editions: 'Pilih minimal satu edisi.',
  rate_limited: 'Terlalu banyak permintaan. Coba lagi nanti.',
  server_error: 'Terjadi kesalahan. Coba lagi.',
};

export function NewsletterForm() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const validateEmail = (value: string): boolean => {
    const normalized = value.trim().toLowerCase();
    const emailRegex =
      /^(?=.{6,254}$)[^\s@]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
    return emailRegex.test(normalized);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!validateEmail(email)) {
      setStatus('error');
      setMessage(t('Alamat email tidak valid.'));
      return;
    }

    setStatus('loading');
    setMessage('');

    try {
      const response = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          editions: ['harian'],
          source: 'footer',
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (data.error === 'rate_limited') {
          const retryAfter = Number(response.headers.get('Retry-After'));
          setStatus('error');
          setMessage(
            Number.isFinite(retryAfter) && retryAfter > 0
              ? t('Terlalu banyak permintaan. Coba lagi dalam {detik} detik.', {
                  detik: retryAfter,
                })
              : t('Terlalu banyak permintaan. Coba lagi nanti.')
          );
          return;
        }

        const text =
          ERROR_MESSAGES[data.error] ?? 'Terjadi kesalahan. Coba lagi.';
        setStatus('error');
        setMessage(t(text));
        return;
      }

      setStatus('success');
      setMessage(
        t('Cek email Anda untuk membuka tautan verifikasi dan mengaktifkan langganan.')
      );
      setEmail('');
    } catch {
      setStatus('error');
      setMessage(t('Terjadi kesalahan jaringan. Coba lagi.'));
    }
  };

  const handleEmailChange = (event: ChangeEvent<HTMLInputElement>) => {
    setEmail(event.target.value);
    if (status === 'error') setStatus('idle');
  };

  if (status === 'success') {
    return (
      <div
        role="status"
        className="mt-4 flex items-center gap-2 rounded-xl border border-border bg-muted/60 px-4 py-3 text-sm text-foreground animate-in fade-in slide-in-from-top-2 duration-300"
      >
        <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-brand" aria-hidden />
        <span>{message}</span>
      </div>
    );
  }

  return (
    <form
      className="mt-4 space-y-2"
      aria-label={t('Berlangganan newsletter KABARLOKA')}
      onSubmit={handleSubmit}
      noValidate
    >
      <label htmlFor="footer-newsletter-email" className="sr-only">
        {t('Alamat email')}
      </label>
      <div className="relative">
        <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          id="footer-newsletter-email"
          type="email"
          name="email"
          autoComplete="email"
          required
          placeholder="email@anda.com"
          value={email}
          onChange={handleEmailChange}
          disabled={status === 'loading'}
          className="w-full rounded-xl border border-border bg-muted/60 py-3 pl-10 pr-4 text-sm text-foreground placeholder:text-muted-foreground/70 transition-colors hover:border-brand/40 focus:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/25 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive"
          aria-describedby={
            status === 'error' ? 'footer-email-error' : undefined
          }
          aria-invalid={status === 'error'}
        />
      </div>
      {status === 'error' && (
        <p id="footer-email-error" role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {message}
        </p>
      )}
      <button
        type="submit"
        disabled={status === 'loading'}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand dark:bg-brand-dark py-3 text-xs font-extrabold uppercase tracking-[0.14em] text-brand-foreground transition-all hover:bg-brand-dark dark:hover:bg-brand-dark/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {status === 'loading' ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            {t('Memproses...')}
          </>
        ) : (
          t('Berlangganan Gratis')
        )}
      </button>
      <p className="text-[0.6875rem] leading-relaxed text-muted-foreground">
        {t('Ringkasan Harian · setiap hari, 06.00–06.59 WIB. Di luar WIB, waktu terima menyesuaikan zona waktu setempat. Pilih edisi lain di halaman Newsletter.')}
      </p>
    </form>
  );
}