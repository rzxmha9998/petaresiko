export type UserRole = "admin" | "petugas";

export interface Profile {
  id: string;
  nama_lengkap: string;
  role: UserRole;
  unit_tim: string;
  is_online: boolean;
  last_seen: string;
  location_requested_at?: string | null;
  created_at?: string;
}

export interface LokasiPetugas {
  id?: number;
  petugas_id: string;
  latitude: number;
  longitude: number;
  kecepatan_kmh: number;
  bearing?: number;
  accuracy?: number | null;
  updated_at: string;
}

export interface OfficerTrackingState {
  profile: Profile;
  latestLocation: LokasiPetugas | null;
}

export type RiskLevel = "Tinggi" | "Sedang" | "Rendah";

export interface ZonaRisiko {
  id: string;
  nama_zona: string;
  wilayah: string;
  jenis_risiko: string;
  tingkat_risiko: RiskLevel;
  latitude: number;
  longitude: number;
  radius_meter: number;
  inner_radius_meter: number;
  fill_opacity: number;
  deskripsi: string;
  group_id?: string | null;
  is_published_to_petugas?: boolean;
  created_by?: string | null;
  created_at: string;
}

export type TmaStatusSiaga = "Normal" | "Siaga 3" | "Siaga 2" | "Siaga 1";
export type TmaTren = "Naik" | "Stabil" | "Turun";

export interface TmaBanjir {
  id: string;
  pintu_air: string;
  sungai: string;
  wilayah: string;
  tinggi_cm: number;
  batas_siaga3: number;
  batas_siaga2: number;
  batas_siaga1: number;
  status_siaga: TmaStatusSiaga;
  tren: TmaTren;
  latitude: number;
  longitude: number;
  updated_at: string;
}

export interface JakartaRiskProperties {
  id: string;
  nama_zona: string;
  wilayah:
    | "Jakarta Pusat"
    | "Jakarta Utara"
    | "Jakarta Barat"
    | "Jakarta Selatan"
    | "Jakarta Timur";
  tingkat_risiko: RiskLevel;
  indeks_irbi: number;
  kerentanan: string;
  deskripsi: string;
}

export type TitikRujukanKategori =
  | "rs_pemerintah"
  | "rs_swasta"
  | "puskesmas"
  | "pustu"
  | "klinik"
  | "posko"
  | "lainnya";

export interface TitikRujukan {
  id: string;
  nama: string;
  kategori: TitikRujukanKategori;
  telepon?: string | null;
  alamat?: string | null;
  keterangan?: string | null;
  lat: number;
  lng: number;
  is_valid_coord: boolean;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export type PlotingItemTipe =
  | "tenda"
  | "ambulans_pk3d"
  | "ambulans_dinkes"
  | "label_lokasi"
  | "stage"
  | "vip";

export type KegiatanKategori = "kegiatan" | "krisis_kesehatan";

export interface KegiatanPloting {
  id: string;
  nama_kegiatan: string;
  kategori?: KegiatanKategori;
  keterangan?: string | null;
  center_lat?: number | null;
  center_lng?: number | null;
  zoom: number;
  is_published_to_petugas?: boolean;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PlotingItem {
  id: string;
  kegiatan_id: string;
  tipe: PlotingItemTipe;
  nama: string;
  badge_color?: string | null;
  keterangan?: string | null;
  lat: number;
  lng: number;
  rotation: number;
  scale?: number | null;
  created_at: string;
  updated_at: string;
}

export type PosisiKartuEvakuasi = "kiri" | "kanan";

export interface EvacuationHospitalManualItem {
  nama: string;
  jarak: string;
}

export interface JalurEvakuasi {
  id: string;
  kegiatan_id?: string | null;
  nama_jalur: string;
  start_lat: number;
  start_lng: number;
  end_lat: number;
  end_lng: number;
  posisi_kartu: PosisiKartuEvakuasi;
  urutan: number;
  warna: string;
  catatan?: string | null;
  scale?: number | null;
  rs_terdekat?: EvacuationHospitalManualItem[] | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export type TekananPipaGas = "tinggi" | "menengah" | "rendah";

export interface JalurPipaGas {
  id: string;
  nama_jalur: string;
  operator?: string | null;
  tekanan: TekananPipaGas;
  diameter?: string | null;
  keterangan?: string | null;
  coordinates: [number, number][];
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export type CctvStreamType = "hls" | "iframe" | "mjpeg";

export type CctvSlotKey =
  | "c08-01"
  | "c08-02"
  | "c01-01"
  | "c01-02"
  | "c02-01"
  | "c02-02"
  | "c09-01"
  | "c09-02";

export interface CctvBundaranHiRow {
  id: string;
  slot_key: CctvSlotKey;
  nama: string;
  kode_kamera: "CCTV-01" | "CCTV-02";
  urutan: number;
  stream_url?: string | null;
  stream_type: CctvStreamType;
  updated_by?: string | null;
  created_at: string;
  updated_at: string;
}
