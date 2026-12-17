-- Log pengiriman newsletter: mencegah satu edisi terkirim dua kali pada tanggal
-- WIB yang sama (misalnya cron Vercel dan scheduler eksternal sama-sama jalan).
-- Jalankan file ini sekali di Supabase SQL Editor.

create table if not exists public.newsletter_send_log (
  id uuid primary key default gen_random_uuid(),
  edition text not null check (edition in ('harian', 'ekonomi', 'mingguan')),
  send_date date not null,
  sent integer not null default 0,
  failed integer not null default 0,
  claimed_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (edition, send_date)
);

alter table public.newsletter_send_log enable row level security;

drop policy if exists "Service role full access" on public.newsletter_send_log;
create policy "Service role full access" on public.newsletter_send_log
  for all to service_role using (true) with check (true);
