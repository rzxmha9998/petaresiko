-- Tabel Jalur Pipa Gas untuk pemetaan risiko kebocoran/kebakaran di SiagaGIS
create table if not exists public.jalur_pipa_gas (
  id uuid primary key default gen_random_uuid(),
  nama_jalur text not null,
  operator text,
  tekanan text not null default 'menengah' check (tekanan in ('tinggi', 'menengah', 'rendah')),
  diameter text,
  keterangan text,
  coordinates jsonb not null default '[]'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_jalur_pipa_gas_tekanan
  on public.jalur_pipa_gas (tekanan, created_at desc);

create or replace function public.set_jalur_pipa_gas_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_jalur_pipa_gas_updated_at on public.jalur_pipa_gas;
create trigger trg_jalur_pipa_gas_updated_at
  before update on public.jalur_pipa_gas
  for each row
  execute function public.set_jalur_pipa_gas_updated_at();

alter table public.jalur_pipa_gas enable row level security;

drop policy if exists "jalur_pipa_gas_select_authenticated" on public.jalur_pipa_gas;
create policy "jalur_pipa_gas_select_authenticated"
  on public.jalur_pipa_gas
  for select
  to authenticated
  using (true);

drop policy if exists "jalur_pipa_gas_admin_insert" on public.jalur_pipa_gas;
create policy "jalur_pipa_gas_admin_insert"
  on public.jalur_pipa_gas
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin'
    )
  );

drop policy if exists "jalur_pipa_gas_admin_update" on public.jalur_pipa_gas;
create policy "jalur_pipa_gas_admin_update"
  on public.jalur_pipa_gas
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

drop policy if exists "jalur_pipa_gas_admin_delete" on public.jalur_pipa_gas;
create policy "jalur_pipa_gas_admin_delete"
  on public.jalur_pipa_gas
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
      and tablename = 'jalur_pipa_gas'
  ) then
    alter publication supabase_realtime add table public.jalur_pipa_gas;
  end if;
end;
$$;
