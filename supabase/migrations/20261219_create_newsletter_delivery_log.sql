-- Log pengiriman per penerima newsletter: mencegah retry manual mengirim ulang
-- ke penerima yang sudah sukses pada edisi & tanggal WIB yang sama. Email
-- disimpan sebagai hash SHA-256 (bukan alamat penuh).
-- Jalankan file ini sekali di Supabase SQL Editor sebelum memakai retry manual.

create table if not exists public.newsletter_delivery_log (
  id uuid primary key default gen_random_uuid(),
  edition text not null check (edition in ('harian', 'ekonomi', 'mingguan')),
  send_date date not null,
  email_hash text not null,
  status text not null check (status in ('sent', 'failed')),
  attempts integer not null default 0,
  error_code text,
  sent_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (edition, send_date, email_hash)
);

alter table public.newsletter_delivery_log enable row level security;

drop policy if exists "Service role full access" on public.newsletter_delivery_log;
create policy "Service role full access" on public.newsletter_delivery_log
  for all to service_role using (true) with check (true);
