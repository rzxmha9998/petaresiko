-- Perbarui skema & isi otomatis daftar kamera CCTV Bundaran HI / Jl. MH. Thamrin dari PantauCCTV (Direct HLS Client-Side)
alter table public.cctv_bundaran_hi
  drop constraint if exists cctv_bundaran_hi_slot_key_check;

alter table public.cctv_bundaran_hi
  drop constraint if exists cctv_bundaran_hi_kode_kamera_check;

-- Hapus slot placeholder lama yang masih kosong (dari jakcctv.jakarta.go.id)
delete from public.cctv_bundaran_hi
where stream_url is null
  and slot_key in ('c08-01', 'c08-02', 'c01-01', 'c01-02', 'c02-01', 'c02-02', 'c09-01', 'c09-02');

-- Seed 12 kamera LIVE sekitar Bundaran HI / Jl. MH. Thamrin / Kebon Kacang dari pantaucctv.com/?city=jakarta
insert into public.cctv_bundaran_hi (slot_key, nama, kode_kamera, urutan, stream_url, stream_type)
values
  (
    'hi-thamrin-c01-01',
    'Jl. MH Thamrin (Bundaran HI / Plaza Indonesia)',
    'CCTV-01',
    1,
    'https://dki-jkt.balitower.co.id:7028/501844_JKP_DISHUB_JL.-MH.-THAMRIN-C01_CCTV-01/index.m3u8',
    'hls'
  ),
  (
    'hi-thamrin-c01-02',
    'Jl. MH Thamrin (Bundaran HI / Plaza Indonesia)',
    'CCTV-02',
    2,
    'https://dki-jkt.balitower.co.id:7028/501844_JKP_DISHUB_JL.-MH.-THAMRIN-C01_CCTV-02/index.m3u8',
    'hls'
  ),
  (
    'hi-thamrin-c02-01',
    'Jl. MH Thamrin (Depan Grand Indonesia)',
    'CCTV-01',
    3,
    'https://dki-jkt.balitower.co.id:7028/501941_JKP_SATPOLPP_JL.-MH.-THAMRIN-C02_CCTV-01/index.m3u8',
    'hls'
  ),
  (
    'hi-thamrin-c02-02',
    'Jl. MH Thamrin (Depan Grand Indonesia)',
    'CCTV-02',
    4,
    'https://dki-jkt.balitower.co.id:7028/501941_JKP_SATPOLPP_JL.-MH.-THAMRIN-C02_CCTV-02/index.m3u8',
    'hls'
  ),
  (
    'hi-thamrin-mc-2421',
    'Jl. MH Thamrin 001 (Sisi Bundaran HI)',
    'CCTV-01',
    5,
    'https://pantaucctv.com/api/stream?id=molecool-2421',
    'hls'
  ),
  (
    'hi-thamrin-mc-2422',
    'Jl. MH Thamrin 002 (Sisi Bundaran HI)',
    'CCTV-02',
    6,
    'https://pantaucctv.com/api/stream?id=molecool-2422',
    'hls'
  ),
  (
    'hi-uob-c01-01',
    'UOB Plaza / Thamrin Nine (Jl. M.H. Thamrin)',
    'CCTV-01',
    7,
    'https://dki-jkt.balitower.co.id:7028/504866_JKP_POLRI_UOB-PLAZA-C01_CCTV-01/index.m3u8',
    'hls'
  ),
  (
    'hi-uob-c01-02',
    'UOB Plaza / Thamrin Nine (Jl. M.H. Thamrin)',
    'CCTV-02',
    8,
    'https://dki-jkt.balitower.co.id:7028/504866_JKP_POLRI_UOB-PLAZA-C01_CCTV-02/index.m3u8',
    'hls'
  ),
  (
    'hi-sarinah-c07-01',
    'Simpang Jl. MH Thamrin (Sarinah)',
    'CCTV-01',
    9,
    'https://dki-jkt.balitower.co.id:7028/502491_JKP_SATPOL-PP_SIMPANG-JL.-MH.-THAMRIN-C07_CCTV-01/index.m3u8',
    'hls'
  ),
  (
    'hi-sarinah-c07-02',
    'Simpang Jl. MH Thamrin (Sarinah)',
    'CCTV-02',
    10,
    'https://dki-jkt.balitower.co.id:7028/502491_JKP_SATPOL-PP_SIMPANG-JL.-MH.-THAMRIN-C07_CCTV-02/index.m3u8',
    'hls'
  ),
  (
    'hi-kebon-kacang-2313',
    'Jl. Kebon Kacang Raya 001 (Sisi Barat HI)',
    'CCTV-01',
    11,
    'https://pantaucctv.com/api/stream?id=molecool-2313',
    'hls'
  ),
  (
    'hi-thamrin-city-1210',
    'Kebon Melati 004 (Depan Thamrin City / Kebon Kacang)',
    'CCTV-01',
    12,
    'https://pantaucctv.com/api/stream?id=molecool-1210',
    'hls'
  )
on conflict (slot_key) do update set
  nama = excluded.nama,
  kode_kamera = excluded.kode_kamera,
  urutan = excluded.urutan,
  stream_url = coalesce(public.cctv_bundaran_hi.stream_url, excluded.stream_url),
  stream_type = excluded.stream_type;
