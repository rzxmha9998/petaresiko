import type { FeatureCollection, Polygon } from "geojson";
import type { JakartaRiskProperties } from "@/types/database";

export const JAKARTA_CENTER: [number, number] = [-6.2088, 106.8456];
export const JAKARTA_DEFAULT_ZOOM = 12;

export const DKI_IRBI_2025_SUMMARY = {
  sumber: "IRBI 2025 & InaRISK BNPB",
  skor: 98.4,
  kategori: "Sedang – Tinggi",
  fokus: "Banjir Luapan Sungai & Rob Pesisir Utara",
};

export const jakartaRiskZones: FeatureCollection<Polygon, JakartaRiskProperties> = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: {
        id: "jakut-rob-pesisir",
        nama_zona: "Pesisir Utara & Muara Angke – Penjaringan",
        wilayah: "Jakarta Utara",
        tingkat_risiko: "Tinggi",
        indeks_irbi: 112.6,
        kerentanan: "Banjir Rob & Penurunan Muka Tanah",
        deskripsi: "Kawasan rawan rob pasang laut dan luapan muara kali di pesisir utara DKI Jakarta.",
      },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [106.755, -6.105],
            [106.835, -6.102],
            [106.865, -6.122],
            [106.845, -6.142],
            [106.765, -6.136],
            [106.755, -6.105],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: {
        id: "jakut-kelapa-gading",
        nama_zona: "Sunter – Kelapa Gading – Cilincing",
        wilayah: "Jakarta Utara",
        tingkat_risiko: "Tinggi",
        indeks_irbi: 105.4,
        kerentanan: "Drainase Datar & Luapan Kali Sunter",
        deskripsi: "Koridor cekungan timur laut Jakarta Utara dengan risiko genangan saat curah hujan ekstrem.",
      },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [106.875, -6.115],
            [106.955, -6.118],
            [106.962, -6.168],
            [106.882, -6.172],
            [106.875, -6.115],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: {
        id: "jakbar-cengkareng",
        nama_zona: "Cengkareng – Rawa Buaya – Pesing",
        wilayah: "Jakarta Barat",
        tingkat_risiko: "Tinggi",
        indeks_irbi: 104.2,
        kerentanan: "Luapan Kali Angke & Pesanggrahan",
        deskripsi: "Zona pertemuan aliran Kali Angke dan Cengkareng Drain yang rawan genangan.",
      },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [106.715, -6.142],
            [106.785, -6.145],
            [106.788, -6.192],
            [106.718, -6.188],
            [106.715, -6.142],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: {
        id: "jaktim-kampung-melayu",
        nama_zona: "Kampung Melayu – Bidara Cina – Cawang",
        wilayah: "Jakarta Timur",
        tingkat_risiko: "Tinggi",
        indeks_irbi: 109.8,
        kerentanan: "Bantaran Sungai Ciliwung",
        deskripsi: "Bantaran Ciliwung terdampak kiriman hulu Katulampa dan Depok.",
      },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [106.848, -6.218],
            [106.882, -6.222],
            [106.885, -6.265],
            [106.845, -6.262],
            [106.848, -6.218],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: {
        id: "jaksel-kemang",
        nama_zona: "Kemang – Cipete – Petogogan",
        wilayah: "Jakarta Selatan",
        tingkat_risiko: "Sedang",
        indeks_irbi: 89.5,
        kerentanan: "Luapan Kali Krukut",
        deskripsi: "Cekungan Kali Krukut di Jakarta Selatan yang rentan genangan saat hujan lokal deras.",
      },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [106.798, -6.245],
            [106.834, -6.245],
            [106.832, -6.286],
            [106.795, -6.284],
            [106.798, -6.245],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: {
        id: "jakpus-karet-petamburan",
        nama_zona: "Petamburan – Karet Tengsin – Bendungan Hilir",
        wilayah: "Jakarta Pusat",
        tingkat_risiko: "Sedang",
        indeks_irbi: 84.1,
        kerentanan: "Bantaran Kanal Banjir Barat",
        deskripsi: "Koridor tengah DKI Jakarta di sepanjang Kanal Banjir Barat dan Kali Cideng.",
      },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [106.796, -6.188],
            [106.832, -6.188],
            [106.832, -6.224],
            [106.796, -6.224],
            [106.796, -6.188],
          ],
        ],
      },
    },
  ],
};
