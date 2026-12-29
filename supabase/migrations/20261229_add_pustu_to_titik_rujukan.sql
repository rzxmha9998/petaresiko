-- Tambahkan kategori 'pustu' (Puskesmas Pembantu / Kelurahan) ke check constraint titik_rujukan
alter table public.titik_rujukan
  drop constraint if exists titik_rujukan_kategori_check;

alter table public.titik_rujukan
  add constraint titik_rujukan_kategori_check
  check (
    kategori = any (
      array[
        'rs_pemerintah'::text,
        'rs_swasta'::text,
        'puskesmas'::text,
        'pustu'::text,
        'klinik'::text,
        'posko'::text,
        'lainnya'::text
      ]
    )
  );
