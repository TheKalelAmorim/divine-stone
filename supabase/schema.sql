-- Divine Stone Concepts: Supabase / PostgreSQL schema.
-- Phase 1 runs on-device (localStorage + IndexedDB); phase 2 syncs to these tables.
-- Layout pieces and pricing inputs are stored as JSONB on the job, matching src/types.ts,
-- so the pricing engine (src/pricing.ts) stays the single source of truth for the math.

create extension if not exists "pgcrypto";

create table settings (
  owner_id uuid primary key references auth.users on delete cascade,
  vendor_a jsonb not null,            -- VendorA: per-slab by tier, edge $/LF, cutout fees
  vendor_b jsonb not null,            -- VendorB: $/sq ft fab+install / fab-only, specialty edge $/LF, sink fee
  installer jsonb not null,           -- Installer: install $/sq ft, tear-out $/sq ft
  waste_factor numeric not null default 0.2,
  default_markup_pct numeric not null default 25,
  updated_at timestamptz not null default now()
);

create table materials (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  name text not null,
  type text not null check (type in ('Quartz','Granite','Marble','Quartzite','Porcelain')),
  tier text not null check (tier in ('Level 1','Level 2','Level 3','Premium')),
  slab_cost numeric not null,
  slab_w_in numeric not null,
  slab_h_in numeric not null
);

create table clients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  name text not null,
  address text, phone text, email text,
  referral_source text,               -- Church, Friend, Repeat, ...
  notes text,
  created_at timestamptz not null default now()
);

create type job_status as enum ('Draft','Sent','Approved','Deposit Paid','Paid in Full','Overdue');

create table jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users on delete cascade,
  client_id uuid references clients on delete set null,
  title text not null,
  status job_status not null default 'Draft',
  pieces jsonb not null default '[]',      -- Piece[]: dims, edges per side, cutouts
  pricing jsonb not null,                  -- Pricing: vendor, fab-only, material, markups, ancillary lines
  slabs jsonb not null default '[]',       -- SlabImage[] (photo_id -> job_photos.id)
  placements jsonb not null default '[]',  -- Placement[] for slab nesting
  notes text,
  -- Snapshot of computed totals at save time, for fast dashboard queries
  total_cost numeric, total_price numeric, profit numeric, margin_pct numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create type phase_key as enum ('estimate','waiting','templating','fabrication','installation');

create table job_phases (                  -- Gantt bars (phase 2)
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs on delete cascade,
  phase phase_key not null,
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on)
);

create table invoices (                    -- 1-click from an approved quote (phase 2)
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs on delete cascade,
  number text not null,
  issued_on date not null default current_date,
  due_on date,
  total numeric not null,
  status job_status not null default 'Sent'
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices on delete cascade,
  kind text not null check (kind in ('deposit','progress','final')),
  amount numeric not null,
  method text,                             -- Check, Zelle, Card, Cash ...
  paid_on date not null default current_date
);

create table job_photos (                  -- files live in Storage bucket "job-photos/<job_id>/<id>.jpg"
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references jobs on delete cascade,
  storage_path text not null,
  tag text check (tag in ('Site / Existing','Slab / Yard','Layout / Sketch','Install / Completed')),
  caption text,
  include_on_client_pdf boolean not null default false,
  created_at timestamptz not null default now()
);

-- Row-level security: each user sees only their own business data.
alter table settings  enable row level security;
alter table materials enable row level security;
alter table clients   enable row level security;
alter table jobs      enable row level security;
create policy own_settings  on settings  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy own_materials on materials for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy own_clients   on clients   for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy own_jobs      on jobs      for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table job_phases enable row level security;
alter table invoices   enable row level security;
alter table job_photos enable row level security;
create policy own_phases on job_phases for all using (exists (select 1 from jobs j where j.id = job_id and j.owner_id = auth.uid()));
create policy own_invoices on invoices for all using (exists (select 1 from jobs j where j.id = job_id and j.owner_id = auth.uid()));
create policy own_photos on job_photos for all using (exists (select 1 from jobs j where j.id = job_id and j.owner_id = auth.uid()));

alter table payments enable row level security;
create policy own_payments on payments for all using (exists (
  select 1 from invoices i join jobs j on j.id = i.job_id where i.id = invoice_id and j.owner_id = auth.uid()));

create index on jobs (owner_id, status);
create index on job_phases (job_id, starts_on);
create index on job_photos (job_id);
