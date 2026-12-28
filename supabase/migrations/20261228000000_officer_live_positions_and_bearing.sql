-- Prioritas 1: Pisahkan posisi live (UPSERT 1 baris per petugas) & tambahkan bearing + accuracy

ALTER TABLE public.lokasi_petugas
  ADD COLUMN IF NOT EXISTS bearing double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS accuracy double precision;

CREATE TABLE IF NOT EXISTS public.officer_live_positions (
  petugas_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  kecepatan_kmh double precision NOT NULL DEFAULT 0,
  bearing double precision NOT NULL DEFAULT 0,
  accuracy double precision,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.officer_live_positions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "live_pos_select_authenticated" ON public.officer_live_positions;
CREATE POLICY "live_pos_select_authenticated"
  ON public.officer_live_positions
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "live_pos_insert_own" ON public.officer_live_positions;
CREATE POLICY "live_pos_insert_own"
  ON public.officer_live_positions
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = petugas_id);

DROP POLICY IF EXISTS "live_pos_update_own" ON public.officer_live_positions;
CREATE POLICY "live_pos_update_own"
  ON public.officer_live_positions
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = petugas_id)
  WITH CHECK ((SELECT auth.uid()) = petugas_id);

INSERT INTO public.officer_live_positions (
  petugas_id,
  latitude,
  longitude,
  kecepatan_kmh,
  bearing,
  accuracy,
  updated_at
)
SELECT DISTINCT ON (petugas_id)
  petugas_id,
  latitude,
  longitude,
  kecepatan_kmh,
  COALESCE(bearing, 0),
  accuracy,
  updated_at
FROM public.lokasi_petugas
ORDER BY petugas_id, updated_at DESC
ON CONFLICT (petugas_id) DO NOTHING;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.officer_live_positions;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DROP FUNCTION IF EXISTS public.get_latest_officer_locations();

CREATE FUNCTION public.get_latest_officer_locations()
RETURNS SETOF public.officer_live_positions
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT *
  FROM public.officer_live_positions
  ORDER BY updated_at DESC;
$$;
