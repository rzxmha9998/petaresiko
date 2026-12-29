-- Tabel titik_rujukan (RS Pemerintah, RS Swasta, Puskesmas, Klinik, Posko, Lainnya)
create table if not exists public.titik_rujukan (
  id uuid primary key default gen_random_uuid(),
  nama text not null,
  kategori text not null check (
    kategori in (
      'rs_pemerintah',
      'rs_swasta',
      'puskesmas',
      'klinik',
      'posko',
      'lainnya'
    )
  ),
  telepon text,
  alamat text,
  keterangan text,
  lat double precision not null default 0,
  lng double precision not null default 0,
  is_valid_coord boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_titik_rujukan_kategori
  on public.titik_rujukan (kategori);

create index if not exists idx_titik_rujukan_valid_coord
  on public.titik_rujukan (is_valid_coord)
  where is_valid_coord = true;

-- Trigger updated_at
create or replace function public.set_titik_rujukan_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_titik_rujukan_updated_at on public.titik_rujukan;
create trigger trg_titik_rujukan_updated_at
  before update on public.titik_rujukan
  for each row
  execute function public.set_titik_rujukan_updated_at();

-- Enable RLS
alter table public.titik_rujukan enable row level security;

drop policy if exists "titik_rujukan_select_authenticated" on public.titik_rujukan;
create policy "titik_rujukan_select_authenticated"
  on public.titik_rujukan
  for select
  to authenticated
  using (true);

drop policy if exists "titik_rujukan_admin_insert" on public.titik_rujukan;
create policy "titik_rujukan_admin_insert"
  on public.titik_rujukan
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

drop policy if exists "titik_rujukan_admin_update" on public.titik_rujukan;
create policy "titik_rujukan_admin_update"
  on public.titik_rujukan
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

drop policy if exists "titik_rujukan_admin_delete" on public.titik_rujukan;
create policy "titik_rujukan_admin_delete"
  on public.titik_rujukan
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
      and tablename = 'titik_rujukan'
  ) then
    alter publication supabase_realtime add table public.titik_rujukan;
  end if;
end;
$$;
