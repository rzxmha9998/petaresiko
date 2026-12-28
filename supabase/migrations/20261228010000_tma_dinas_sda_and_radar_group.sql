-- Tambah group_id pada zona_risiko untuk pengelompokan 3 cincin konsentris
-- serta lengkapi data referensi Dinas SDA DKI Jakarta & Tangerang pada tma_banjir

ALTER TABLE public.zona_risiko
  ADD COLUMN IF NOT EXISTS group_id uuid;

CREATE INDEX IF NOT EXISTS idx_zona_risiko_group_id
  ON public.zona_risiko (group_id);

INSERT INTO public.tma_banjir (
  id,
  pintu_air,
  sungai,
  wilayah,
  tinggi_cm,
  batas_siaga3,
  batas_siaga2,
  batas_siaga1,
  status_siaga,
  tren,
  latitude,
  longitude,
  updated_at
)
VALUES
  (
    'pompa-pluit',
    'Rumah Pompa Waduk Pluit',
    'Waduk Pluit / Kali Opak',
    'DKI Jakarta (Jakarta Utara)',
    -140,
    -50,
    0,
    50,
    'Normal',
    'Stabil',
    -6.1157,
    106.7945,
    now()
  ),
  (
    'pompa-cideng',
    'Rumah Pompa Cideng',
    'Kali Cideng / Banjir Kanal Barat',
    'DKI Jakarta (Jakarta Pusat)',
    115,
    150,
    220,
    280,
    'Normal',
    'Stabil',
    -6.1831,
    106.8136,
    now()
  ),
  (
    'pompa-tomang',
    'Rumah Pompa Tomang Barat',
    'Kali Sekretaris / Grogol',
    'DKI Jakarta (Jakarta Barat)',
    130,
    160,
    230,
    300,
    'Normal',
    'Stabil',
    -6.1742,
    106.7897,
    now()
  ),
  (
    'pompa-setiabudi',
    'Rumah Pompa Waduk Setiabudi',
    'Kali Cideng Hulu',
    'DKI Jakarta (Jakarta Selatan)',
    125,
    170,
    240,
    300,
    'Normal',
    'Stabil',
    -6.2089,
    106.8266,
    now()
  ),
  (
    'tangerang-pasar-baru',
    'Bendung Pasar Baru (Pintu Air 10)',
    'Sungai Cisadane',
    'Tangerang',
    1180,
    1250,
    1350,
    1450,
    'Normal',
    'Stabil',
    -6.1667,
    106.6292,
    now()
  ),
  (
    'tangerang-serpong',
    'Pos Pantau Cisadane Serpong',
    'Sungai Cisadane',
    'Tangerang',
    210,
    250,
    320,
    400,
    'Normal',
    'Stabil',
    -6.3168,
    106.6656,
    now()
  )
ON CONFLICT (id) DO NOTHING;
