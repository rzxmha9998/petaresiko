-- Modul Ploting Kegiatan (kegiatan_ploting & ploting_items)
create table if not exists public.kegiatan_ploting (
  id uuid primary key default gen_random_uuid(),
  nama_kegiatan text not null,
  keterangan text,
  center_lat double precision,
  center_lng double precision,
  zoom double precision not null default 16,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ploting_items (
  id uuid primary key default gen_random_uuid(),
  kegiatan_id uuid not null references public.kegiatan_ploting(id) on delete cascade,
  tipe text not null check (
    tipe in (
      'tenda',
      'ambulans_pk3d',
      'ambulans_dinkes',
      'label_lokasi',
      'stage',
      'vip'
    )
  ),
  nama text not null,
  badge_color text,
  keterangan text,
  lat double precision not null,
  lng double precision not null,
  rotation double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_kegiatan_ploting_created_at
  on public.kegiatan_ploting (created_at desc);

create index if not exists idx_ploting_items_kegiatan_id
  on public.ploting_items (kegiatan_id);

create index if not exists idx_ploting_items_tipe
  on public.ploting_items (tipe);

-- Trigger updated_at
create or replace function public.set_ploting_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_kegiatan_ploting_updated_at on public.kegiatan_ploting;
create trigger trg_kegiatan_ploting_updated_at
  before update on public.kegiatan_ploting
  for each row
  execute function public.set_ploting_updated_at();

drop trigger if exists trg_ploting_items_updated_at on public.ploting_items;
create trigger trg_ploting_items_updated_at
  before update on public.ploting_items
  for each row
  execute function public.set_ploting_updated_at();

-- Enable RLS
alter table public.kegiatan_ploting enable row level security;
alter table public.ploting_items enable row level security;

-- Policies for kegiatan_ploting
drop policy if exists "kegiatan_ploting_select_authenticated" on public.kegiatan_ploting;
create policy "kegiatan_ploting_select_authenticated"
  on public.kegiatan_ploting
  for select
  to authenticated
  using (true);

drop policy if exists "kegiatan_ploting_admin_insert" on public.kegiatan_ploting;
create policy "kegiatan_ploting_admin_insert"
  on public.kegiatan_ploting
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

drop policy if exists "kegiatan_ploting_admin_update" on public.kegiatan_ploting;
create policy "kegiatan_ploting_admin_update"
  on public.kegiatan_ploting
  for update
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

drop policy if exists "kegiatan_ploting_admin_delete" on public.kegiatan_ploting;
create policy "kegiatan_ploting_admin_delete"
  on public.kegiatan_ploting
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

-- Policies for ploting_items
drop policy if exists "ploting_items_select_authenticated" on public.ploting_items;
create policy "ploting_items_select_authenticated"
  on public.ploting_items
  for select
  to authenticated
  using (true);

drop policy if exists "ploting_items_admin_insert" on public.ploting_items;
create policy "ploting_items_admin_insert"
  on public.ploting_items
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

drop policy if exists "ploting_items_admin_update" on public.ploting_items;
create policy "ploting_items_admin_update"
  on public.ploting_items
  for update
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

drop policy if exists "ploting_items_admin_delete" on public.ploting_items;
create policy "ploting_items_admin_delete"
  on public.ploting_items
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

-- Enable Supabase Realtime
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'kegiatan_ploting'
  ) then
    alter publication supabase_realtime add table public.kegiatan_ploting;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ploting_items'
  ) then
    alter publication supabase_realtime add table public.ploting_items;
  end if;
end;
$$;
