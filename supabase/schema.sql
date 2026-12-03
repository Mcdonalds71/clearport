-- Clearport Supabase Schema (PostgreSQL + RLS + Storage)
-- Run in Supabase SQL Editor when connecting your live Clearport project.

create table if not exists public.shipments (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  cargo text not null,
  port text not null default 'Apapa',
  importer text default '',
  form_m text default '',
  bl_number text default '',
  packing_kg numeric(14,2) not null default 0,
  bill_kg numeric(14,2) not null default 0,
  declared_hs text default '',
  verified_hs text default '',
  fob_usd numeric(14,2) not null default 0,
  cif_usd numeric(14,2) not null default 0,
  duty_before numeric(6,2) not null default 0,
  duty_after numeric(6,2) not null default 0,
  delay_days numeric(6,2) not null default 0,
  daily_demurrage numeric(10,2) not null default 250,
  permit text default '',
  reviewed boolean not null default false,
  note text default '',
  created_at timestamptz not null default now()
);

-- Explicit schema & table grants (required for new 2026 Supabase projects)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.shipments to authenticated;

-- Strict Row-Level Security: every clearing desk only sees its own shipments
alter table public.shipments enable row level security;

drop policy if exists "Users read own shipments" on public.shipments;
create policy "Users read own shipments"
  on public.shipments for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users insert own shipments" on public.shipments;
create policy "Users insert own shipments"
  on public.shipments for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own shipments" on public.shipments;
create policy "Users update own shipments"
  on public.shipments for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own shipments" on public.shipments;
create policy "Users delete own shipments"
  on public.shipments for delete
  to authenticated
  using (auth.uid() = user_id);

-- Private storage bucket for cargo PDFs & scans
insert into storage.buckets (id, name, public)
values ('cargo-documents', 'cargo-documents', false)
on conflict (id) do nothing;

drop policy if exists "Users manage own cargo documents" on storage.objects;
create policy "Users manage own cargo documents"
  on storage.objects for all
  to authenticated
  using (bucket_id = 'cargo-documents' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'cargo-documents' and (storage.foldername(name))[1] = auth.uid()::text);
