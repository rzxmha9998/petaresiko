-- Tabel 8 slot CCTV Bundaran HI untuk Direct Client-Side Playback (bypass Vercel timeout)
create table if not exists public.cctv_bundaran_hi (
  id uuid primary key default gen_random_uuid(),
  slot_key text not null unique check (
    slot_key in (
      'c08-01',
      'c08-02',
      'c01-01',
      'c01-02',
      'c02-01',
      'c02-02',
      'c09-01',
      'c09-02'
    )
  ),
  nama text not null,
  kode_kamera text not null check (kode_kamera in ('CCTV-01', 'CCTV-02')),
  urutan integer not null default 1,
  stream_url text,
  stream_type text not null default 'hls' check (stream_type in ('hls', 'iframe', 'mjpeg')),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_cctv_bundaran_hi_urutan
  on public.cctv_bundaran_hi (urutan asc);

create or replace function public.set_cctv_bundaran_hi_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_cctv_bundaran_hi_updated_at on public.cctv_bundaran_hi;
create trigger trg_cctv_bundaran_hi_updated_at
  before update on public.cctv_bundaran_hi
  for each row
  execute function public.set_cctv_bundaran_hi_updated_at();

alter table public.cctv_bundaran_hi enable row level security;

drop policy if exists "cctv_bundaran_hi_select_authenticated" on public.cctv_bundaran_hi;
create policy "cctv_bundaran_hi_select_authenticated"
  on public.cctv_bundaran_hi
  for select
  to authenticated
  using (true);

drop policy if exists "cctv_bundaran_hi_admin_insert" on public.cctv_bundaran_hi;
create policy "cctv_bundaran_hi_admin_insert"
  on public.cctv_bundaran_hi
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

drop policy if exists "cctv_bundaran_hi_admin_update" on public.cctv_bundaran_hi;
create policy "cctv_bundaran_hi_admin_update"
  on public.cctv_bundaran_hi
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

drop policy if exists "cctv_bundaran_hi_admin_delete" on public.cctv_bundaran_hi;
create policy "cctv_bundaran_hi_admin_delete"
  on public.cctv_bundaran_hi
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

-- Seed 8 slot kamera Bundaran HI (stream_url NULL sampai diisi admin)
insert into public.cctv_bundaran_hi (slot_key, nama, kode_kamera, urutan, stream_url, stream_type)
values
  ('c08-01', 'JKP SATPOL PP SIMPANG JL. MH. THAMRIN C08', 'CCTV-01', 1, null, 'hls'),
  ('c08-02', 'JKP SATPOL PP SIMPANG JL. MH. THAMRIN C08', 'CCTV-02', 2, null, 'hls'),
  ('c01-01', 'JKP DISHUB JL. MH. THAMRIN C01', 'CCTV-01', 3, null, 'hls'),
  ('c01-02', 'JKP DISHUB JL. MH. THAMRIN C01', 'CCTV-02', 4, null, 'hls'),
  ('c02-01', 'JKP SATPOLPP JL. MH. THAMRIN C02', 'CCTV-01', 5, null, 'hls'),
  ('c02-02', 'JKP SATPOLPP JL. MH. THAMRIN C02', 'CCTV-02', 6, null, 'hls'),
  ('c09-01', 'JKP SATPOL PP SIMPANG JL. MH. THAMRIN C09', 'CCTV-01', 7, null, 'hls'),
  ('c09-02', 'JKP SATPOL PP SIMPANG JL. MH. THAMRIN C09', 'CCTV-02', 8, null, 'hls')
on conflict (slot_key) do nothing;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'cctv_bundaran_hi'
  ) then
    alter publication supabase_realtime add table public.cctv_bundaran_hi;
  end if;
end;
$$;
