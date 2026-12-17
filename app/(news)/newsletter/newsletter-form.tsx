'use client';

import { useState, FormEvent, ChangeEvent } from 'react';
import { CheckCircle2, Mail, AlertCircle, Loader2 } from 'lucide-react';
import { useI18n } from '@/components/providers/language-provider';

const editions = [
  { id: 'harian', label: 'Ringkasan Harian', defaultChecked: true },
  { id: 'ekonomi', label: 'Ekonomi & Pasar', defaultChecked: true },
  { id: 'mingguan', label: 'Analisis Mingguan', defaultChecked: false },
] as const;

type EditionId = (typeof editions)[number]['id'];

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
  const [selectedEditions, setSelectedEditions] = useState<EditionId[]>(['harian', 'ekonomi']);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const handleEditionChange = (editionId: EditionId, checked: boolean) => {
    setSelectedEditions((prev) =>
      checked ? [...prev, editionId] : prev.filter((id) => id !== editionId)
    );
  };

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

    if (selectedEditions.length === 0) {
      setStatus('error');
      setMessage(t('Pilih minimal satu edisi.'));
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
          editions: selectedEditions,
          source: 'page',
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const text =
          ERROR_MESSAGES[data.error] ?? 'Terjadi kesalahan. Coba lagi.';
        setStatus('error');
        setMessage(t(text));
        return;
      }

      setStatus('success');
      setMessage(
        t('Kami telah mengirim tautan verifikasi ke email Anda. Buka email tersebut untuk mengaktifkan langganan.')
      );
      setEmail('');
      setSelectedEditions([]);
    } catch {
      setStatus('error');
      setMessage(t('Terjadi kesalahan jaringan. Coba lagi.'));
    }
  };

  const handleEmailChange = (event: ChangeEvent<HTMLInputElement>) => {
    setEmail(event.target.value);
    if (status === 'error') setStatus('idle');
  };

  const handleEditionCheckboxChange = (event: ChangeEvent<HTMLInputElement>) => {
    const editionId = event.target.value as EditionId;
    handleEditionChange(editionId, event.target.checked);
  };

  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      <div>
        <label
          htmlFor="newsletter-email"
          className="mb-1.5 block text-xs font-extrabold uppercase tracking-[0.1em] text-muted-foreground"
        >
          {t('Alamat email')}
        </label>
        <div className="relative">
          <Mail
            className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            id="newsletter-email"
            name="email"
            type="email"
            required
            placeholder="nama@email.com"
            value={email}
            onChange={handleEmailChange}
            disabled={status === 'loading'}
            className="w-full rounded-lg border border-border bg-background py-3 pl-10 pr-3.5 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/30 disabled:opacity-50 disabled:cursor-not-allowed"
            aria-describedby={status === 'error' ? 'email-error' : undefined}
          />
        </div>
        {status === 'error' && (
          <p id="email-error" role="alert" className="mt-1.5 flex items-center gap-1.5 text-sm text-destructive">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />
            {message}
          </p>
        )}
      </div>

      <fieldset disabled={status === 'loading'}>
        <legend className="mb-2.5 text-xs font-extrabold uppercase tracking-[0.1em] text-muted-foreground">
          {t('Pilih edisi')}
        </legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {editions.map((edition) => (
            <label
              key={edition.id}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm text-foreground transition-colors hover:border-brand/50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <input
                type="checkbox"
                name="edition"
                value={edition.id}
                checked={selectedEditions.includes(edition.id)}
                onChange={handleEditionCheckboxChange}
                className="h-4 w-4 rounded border-border text-brand accent-brand"
              />
              {t(edition.label)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={status === 'loading'}
          className="rounded-full bg-brand px-5 py-2.5 text-xs font-extrabold uppercase tracking-[0.08em] text-brand-foreground transition-colors hover:bg-brand-dark disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {status === 'loading' ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {t('Memproses...')}
            </>
          ) : (
            t('Berlangganan')
          )}
        </button>
        <p className="text-xs text-muted-foreground">
          {t('Gratis. Langganan aktif setelah verifikasi email. Berhenti kapan saja lewat tautan di setiap email.')}
        </p>
      </div>

      {status === 'success' && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-brand/30 bg-brand/10 p-3.5 text-sm text-foreground animate-in fade-in slide-in-from-top-2 duration-300"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
          {message}
        </p>
      )}
    </form>
  );
}