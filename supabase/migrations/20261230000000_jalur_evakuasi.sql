-- Tabel Jalur Evakuasi untuk panah blok merah besar & kartu RS terdekat
create table if not exists public.jalur_evakuasi (
  id uuid primary key default gen_random_uuid(),
  kegiatan_id uuid references public.kegiatan_ploting(id) on delete cascade,
  nama_jalur text not null,
  start_lat double precision not null,
  start_lng double precision not null,
  end_lat double precision not null,
  end_lng double precision not null,
  posisi_kartu text not null default 'kanan' check (posisi_kartu in ('kiri', 'kanan')),
  urutan integer not null default 1,
  warna text not null default '#E11D48',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_jalur_evakuasi_kegiatan_id
  on public.jalur_evakuasi (kegiatan_id);

create index if not exists idx_jalur_evakuasi_urutan
  on public.jalur_evakuasi (posisi_kartu, urutan asc, created_at asc);

create or replace function public.set_jalur_evakuasi_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_jalur_evakuasi_updated_at on public.jalur_evakuasi;
create trigger trg_jalur_evakuasi_updated_at
  before update on public.jalur_evakuasi
  for each row
  execute function public.set_jalur_evakuasi_updated_at();

alter table public.jalur_evakuasi enable row level security;

drop policy if exists "jalur_evakuasi_select_authenticated" on public.jalur_evakuasi;
create policy "jalur_evakuasi_select_authenticated"
  on public.jalur_evakuasi
  for select
  to authenticated
  using (true);

drop policy if exists "jalur_evakuasi_admin_insert" on public.jalur_evakuasi;
create policy "jalur_evakuasi_admin_insert"
  on public.jalur_evakuasi
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

drop policy if exists "jalur_evakuasi_admin_update" on public.jalur_evakuasi;
create policy "jalur_evakuasi_admin_update"
  on public.jalur_evakuasi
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

drop policy if exists "jalur_evakuasi_admin_delete" on public.jalur_evakuasi;
create policy "jalur_evakuasi_admin_delete"
  on public.jalur_evakuasi
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'jalur_evakuasi'
  ) then
    alter publication supabase_realtime add table public.jalur_evakuasi;
  end if;
end;
$$;
