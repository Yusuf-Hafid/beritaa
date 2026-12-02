-- Newsletter subscribers
-- Jalankan file ini sekali di Supabase SQL Editor (project yang sama dengan
-- NEXT_PUBLIC_SUPABASE_URL). Tidak ada endpoint HTTP yang mengeksekusi DDL.

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  -- Edisi yang dipilih: harian | ekonomi | teknologi | mingguan
  editions text[] not null default '{}',
  -- Asal pendaftaran: halaman /newsletter atau footer situs
  source text not null default 'page' check (source in ('page', 'footer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_newsletter_subscribers_created_at
  on public.newsletter_subscribers (created_at desc);

create or replace function public.set_newsletter_subscribers_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists newsletter_subscribers_set_updated_at
  on public.newsletter_subscribers;
create trigger newsletter_subscribers_set_updated_at
  before update on public.newsletter_subscribers
  for each row execute function public.set_newsletter_subscribers_updated_at();

-- Semua akses lewat API route dengan service-role key; tidak ada akses publik.
alter table public.newsletter_subscribers enable row level security;

drop policy if exists "Service role full access" on public.newsletter_subscribers;
create policy "Service role full access" on public.newsletter_subscribers
  for all to service_role using (true) with check (true);
