-- Granite & Marble Pro edition: its own records table, in the same Supabase project.
-- Paste all of this into Supabase → SQL Editor → New query, then press Run. Safe to run again.
-- (Photos share the private "photos" bucket set up by cloud-sync.sql.)

create table if not exists public.gmp_records (
  owner_id   uuid not null default auth.uid() references auth.users on delete cascade,
  kind       text not null check (kind in ('job', 'client', 'settings')),
  id         text not null,
  data       jsonb,
  deleted    boolean not null default false,
  updated_at timestamptz not null,                 -- when it was saved on the device
  server_at  timestamptz not null default now(),   -- when it reached the cloud (devices pull by this)
  primary key (owner_id, kind, id)
);
create index if not exists gmp_records_pull on public.gmp_records (owner_id, server_at);

create or replace function public.gmp_touch() returns trigger language plpgsql as $$
begin new.server_at := clock_timestamp(); return new; end $$;
drop trigger if exists gmp_touch on public.gmp_records;
create trigger gmp_touch before insert or update on public.gmp_records for each row execute function public.gmp_touch();

-- Newer Supabase projects don't give signed-in users access to new tables by default.
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.gmp_records to authenticated;

alter table public.gmp_records enable row level security;
drop policy if exists "own records" on public.gmp_records;
create policy "own records" on public.gmp_records for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
