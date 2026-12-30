import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  BUNDARAN_HI_CENTER,
  PANTAU_CCTV_JAKARTA_URL,
  detectStreamTypeFromUrl,
  haversineDistanceMeters,
  isAllowedStreamHost,
  isPantauCctvBundaranHiMatch,
} from "@/lib/cctv/bundaranHiCctv";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface PantauCameraApiItem {
  id: string;
  name?: string | null;
  location?: string | null;
  city_id?: string | null;
  province_id?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  stream_type?: string | null;
  stream_url?: string | null;
}

const SEARCH_QUERIES = [
  "thamrin",
  "bundaran",
  "imam bonjol",
  "kebon kacang",
  "uob",
  "sarinah",
  "menteng",
  "gondangdia",
  "kebon melati",
  "dukuh atas",
  "sudirman",
] as const;

function extractCameraCode(name: string, id: string): string {
  const hay = `${name} ${id}`.toUpperCase();
  if (/SUDUT\s*1|CCTV[-_\s]*0?1|\b001\b/.test(hay)) return "CCTV-01";
  if (/SUDUT\s*2|CCTV[-_\s]*0?2|\b002\b/.test(hay)) return "CCTV-02";
  if (/SUDUT\s*3|CCTV[-_\s]*0?3|\b003\b/.test(hay)) return "CCTV-03";
  return "CCTV-01";
}

function cleanCameraTitle(name: string, location?: string | null): string {
  const base = name.replace(/\s*[—-]\s*Sudut\s*\d+\s*$/i, "").trim();
  if (location && !base.toLowerCase().includes("jl.") && location.length < 48) {
    return `${base} (${location.trim()})`;
  }
  return base;
}

async function fetchPantauCctvBundaranHi() {
  const byId = new Map<string, PantauCameraApiItem>();

  await Promise.allSettled(
    SEARCH_QUERIES.map(async (q) => {
      const apiUrl = `https://pantaucctv.com/api/v1/cameras?search=${encodeURIComponent(
        q
      )}&city=jakarta&limit=100`;
      const res = await fetch(apiUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
          Accept: "application/json",
          Referer: PANTAU_CCTV_JAKARTA_URL,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { data?: PantauCameraApiItem[] };
      for (const item of json.data ?? []) {
        if (isPantauCctvBundaranHiMatch(item)) {
          byId.set(item.id, item);
        }
      }
    })
  );

  const sorted = Array.from(byId.values())
    .map((item) => {
      const rawUrl = (item.stream_url ?? "").trim();
      const resolvedUrl = rawUrl.startsWith("/")
        ? `https://pantaucctv.com${rawUrl}`
        : rawUrl;
      const lat =
        typeof item.latitude === "number"
          ? item.latitude
          : BUNDARAN_HI_CENTER.lat;
      const lng =
        typeof item.longitude === "number"
          ? item.longitude
          : BUNDARAN_HI_CENTER.lng;
      const dist = haversineDistanceMeters(
        BUNDARAN_HI_CENTER.lat,
        BUNDARAN_HI_CENTER.lng,
        lat,
        lng
      );
      return { item, resolvedUrl, dist };
    })
    .filter((entry) => Boolean(isAllowedStreamHost(entry.resolvedUrl)))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 32);

  return sorted.map((entry, idx) => {
    const rawName = entry.item.name?.trim() || entry.item.id;
    const rawType = (entry.item.stream_type ?? "").toLowerCase();
    const mappedType =
      rawType === "iframe" || rawType === "mjpeg"
        ? (rawType as "iframe" | "mjpeg")
        : detectStreamTypeFromUrl(entry.resolvedUrl);

    return {
      slot_key: entry.item.id.slice(0, 64),
      nama: cleanCameraTitle(rawName, entry.item.location),
      kode_kamera: extractCameraCode(rawName, entry.item.id),
      urutan: idx + 1,
      stream_url: entry.resolvedUrl,
      stream_type: mappedType,
    };
  });
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const cameras = await fetchPantauCctvBundaranHi();
    return NextResponse.json({
      ok: cameras.length > 0,
      source: PANTAU_CCTV_JAKARTA_URL,
      count: cameras.length,
      cameras,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengambil data kamera PantauCCTV",
      },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const synced = await fetchPantauCctvBundaranHi();
    if (synced.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Tidak ada kamera Bundaran HI yang ditemukan dari pantaucctv.com saat ini.",
        },
        { status: 502 }
      );
    }

    const rowsToUpsert = synced.map((item) => ({
      ...item,
      updated_by: user.id,
    }));

    const { data, error } = await supabase
      .from("cctv_bundaran_hi")
      .upsert(rowsToUpsert, { onConflict: "slot_key" })
      .select("*")
      .order("urutan", { ascending: true });

    if (error) {
      throw error;
    }

    return NextResponse.json({
      ok: true,
      syncedCount: synced.length,
      cameras: data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Gagal menyinkronkan CCTV PantauCCTV ke Supabase",
      },
      { status: 500 }
    );
  }
}
