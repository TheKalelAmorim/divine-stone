-- Divine Stone Concepts: cloud sync (Supabase free plan).
-- Paste all of this into Supabase → SQL Editor → New query, then press Run. Safe to run again.
--
-- One table holds every job, client and the settings as a record (the app's own JSON), and a
-- private storage bucket holds the photos. Each signed-in person only ever sees their own.

create table if not exists public.dsc_records (
  owner_id   uuid not null default auth.uid() references auth.users on delete cascade,
  kind       text not null check (kind in ('job', 'client', 'settings')),
  id         text not null,
  data       jsonb,
  deleted    boolean not null default false,
  updated_at timestamptz not null,                 -- when it was saved on the device
  server_at  timestamptz not null default now(),   -- when it reached the cloud (devices pull by this)
  primary key (owner_id, kind, id)
);
create index if not exists dsc_records_pull on public.dsc_records (owner_id, server_at);

create or replace function public.dsc_touch() returns trigger language plpgsql as $$
begin new.server_at := clock_timestamp(); return new; end $$;
drop trigger if exists dsc_touch on public.dsc_records;
create trigger dsc_touch before insert or update on public.dsc_records for each row execute function public.dsc_touch();

-- Newer Supabase projects don't give signed-in users access to new tables by default.
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.dsc_records to authenticated;

alter table public.dsc_records enable row level security;
drop policy if exists "own records" on public.dsc_records;
create policy "own records" on public.dsc_records for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Photos: private bucket, one folder per account.
insert into storage.buckets (id, name, public) values ('photos', 'photos', false) on conflict (id) do nothing;
drop policy if exists "own photos read" on storage.objects;
drop policy if exists "own photos add" on storage.objects;
drop policy if exists "own photos change" on storage.objects;
drop policy if exists "own photos delete" on storage.objects;
create policy "own photos read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photos add" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photos change" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own photos delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
