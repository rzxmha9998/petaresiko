ALTER TABLE public.jalur_evakuasi
  ADD COLUMN IF NOT EXISTS rs_terdekat jsonb NOT NULL DEFAULT '[]'::jsonb;
