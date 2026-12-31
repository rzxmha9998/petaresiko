-- Tambah tipe unit baru 'mobil_pmi' pada ploting_items dan perbaiki kategori PLOTINGAN MONAS menjadi 'kegiatan'
alter table public.ploting_items
  drop constraint if exists ploting_items_tipe_check;

alter table public.ploting_items
  add constraint ploting_items_tipe_check check (
    tipe in (
      'tenda',
      'ambulans_pk3d',
      'ambulans_dinkes',
      'mobil_pmi',
      'label_lokasi',
      'stage',
      'vip'
    )
  );

-- Ubah kategori kegiatan yang namanya mengandung MONAS dari krisis_kesehatan menjadi kegiatan
update public.kegiatan_ploting
set
  kategori = 'kegiatan',
  updated_at = now()
where nama_kegiatan ilike '%MONAS%'
  and kategori = 'krisis_kesehatan';
