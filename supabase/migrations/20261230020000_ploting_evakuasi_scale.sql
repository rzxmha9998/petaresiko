ALTER TABLE public.ploting_items
  ADD COLUMN IF NOT EXISTS scale double precision NOT NULL DEFAULT 1.0;

ALTER TABLE public.jalur_evakuasi
  ADD COLUMN IF NOT EXISTS scale double precision NOT NULL DEFAULT 1.0;
