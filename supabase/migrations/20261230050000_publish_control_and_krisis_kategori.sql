-- Kontrol visibilitas publikasi ke akun petugas dan kategori plotingan krisis kesehatan
ALTER TABLE public.zona_risiko
  ADD COLUMN IF NOT EXISTS is_published_to_petugas boolean NOT NULL DEFAULT false;

ALTER TABLE public.kegiatan_ploting
  ADD COLUMN IF NOT EXISTS is_published_to_petugas boolean NOT NULL DEFAULT false;

ALTER TABLE public.kegiatan_ploting
  ADD COLUMN IF NOT EXISTS kategori text NOT NULL DEFAULT 'kegiatan';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'kegiatan_ploting_kategori_check'
      AND conrelid = 'public.kegiatan_ploting'::regclass
  ) THEN
    ALTER TABLE public.kegiatan_ploting
      ADD CONSTRAINT kegiatan_ploting_kategori_check
      CHECK (kategori IN ('kegiatan', 'krisis_kesehatan'));
  END IF;
END $$;
