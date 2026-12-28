import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { computeSiagaStatus } from "@/lib/tmaUtils";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DSDA_EWS_URL = "https://ews.tri3a.com/";

const STATION_MATCHERS: Array<{ id: string; prefix: string }> = [
  { id: "katulampa", prefix: "bendung katulampa" },
  { id: "depok", prefix: "p.s. depok" },
  { id: "angke-hulu", prefix: "p.s. angke hulu" },
  { id: "karet", prefix: "p.a. karet" },
  { id: "pesanggrahan", prefix: "p.s. pesanggrahan" },
  { id: "manggarai", prefix: "p.a. manggarai" },
  { id: "sunter-hulu", prefix: "p.s. sunter hulu" },
  { id: "pasar-ikan", prefix: "pompa pasar ikan" },
  { id: "pompa-pluit", prefix: "rumah pompa pluit" },
  { id: "pompa-cideng", prefix: "pompa cideng" },
];

interface ParsedDsdaReading {
  id: string;
  stationName: string;
  tinggiCm: number;
}

function matchStationId(name: string): string | null {
  const normalized = name.trim().toLowerCase();
  for (const matcher of STATION_MATCHERS) {
    if (normalized.startsWith(matcher.prefix)) {
      return matcher.id;
    }
  }
  return null;
}

function parseDsdaHtml(html: string): Map<string, ParsedDsdaReading> {
  const decoded = html.replace(/&#39;/g, "'").replace(/&apos;/g, "'");
  const results = new Map<string, ParsedDsdaReading>();

  // Format in DSDA EWS HTML:
  // ShowPopup('P.A. Karet 1','2770','6000','5500','4500',...)
  const regex = /ShowPopup\(\s*'([^']+)'\s*,\s*'(-?\d+(?:\.\d+)?)'/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(decoded)) !== null) {
    const stationName = match[1].trim();
    const rawMm = Number(match[2]);
    if (!Number.isFinite(rawMm) || Math.abs(rawMm) > 50000) continue;

    const id = matchStationId(stationName);
    if (!id || results.has(id)) continue;

    const tinggiCm = Math.round(rawMm / 10);
    results.set(id, { id, stationName, tinggiCm });
  }

  return results;
}

async function handleSync(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET is not configured on server" },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      { ok: false, error: "Supabase service role credentials are missing" },
      { status: 500 }
    );
  }

  let html: string;
  try {
    const response = await fetch(DSDA_EWS_URL, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: {
        "User-Agent": "PetaResiko-TMA-Sync/1.0",
        Accept: "text/html,application/xhtml+xml",
      },
    });

    if (!response.ok) {
      return NextResponse.json(
        {
          ok: false,
          skipped: true,
          reason: `Upstream DSDA responded with HTTP ${response.status}`,
        },
        { status: 502 }
      );
    }

    html = await response.text();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown fetch error";
    return NextResponse.json(
      {
        ok: false,
        skipped: true,
        reason: `Upstream DSDA unreachable or timed out: ${message}`,
      },
      { status: 502 }
    );
  }

  const parsedMap = parseDsdaHtml(html);
  if (parsedMap.size === 0) {
    return NextResponse.json(
      {
        ok: false,
        skipped: true,
        reason: "No valid TMA station readings parsed from upstream HTML; existing data preserved",
      },
      { status: 502 }
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data: existingRows, error: selectError } = await supabase
    .from("tma_banjir")
    .select("id, tinggi_cm, batas_siaga3, batas_siaga2, batas_siaga1");

  if (selectError || !existingRows) {
    return NextResponse.json(
      {
        ok: false,
        error: selectError?.message ?? "Failed to read tma_banjir rows",
      },
      { status: 500 }
    );
  }

  const nowIso = new Date().toISOString();
  const updatedIds: string[] = [];
  const errors: Array<{ id: string; message: string }> = [];

  for (const row of existingRows) {
    const reading = parsedMap.get(row.id);
    if (!reading) continue;

    const prevTinggi = Number(row.tinggi_cm ?? 0);
    const nextTinggi = reading.tinggiCm;
    const tren: "Naik" | "Stabil" | "Turun" =
      nextTinggi > prevTinggi
        ? "Naik"
        : nextTinggi < prevTinggi
        ? "Turun"
        : "Stabil";

    const status_siaga = computeSiagaStatus(
      nextTinggi,
      Number(row.batas_siaga3),
      Number(row.batas_siaga2),
      Number(row.batas_siaga1)
    );

    const { error: updateError } = await supabase
      .from("tma_banjir")
      .update({
        tinggi_cm: nextTinggi,
        status_siaga,
        tren,
        updated_at: nowIso,
      })
      .eq("id", row.id);

    if (updateError) {
      errors.push({ id: row.id, message: updateError.message });
    } else {
      updatedIds.push(row.id);
    }
  }

  return NextResponse.json({
    ok: errors.length === 0,
    source: DSDA_EWS_URL,
    parsedCount: parsedMap.size,
    updatedCount: updatedIds.length,
    updatedIds,
    errors,
    syncedAt: nowIso,
  });
}

export async function POST(request: Request) {
  return handleSync(request);
}

export async function GET(request: Request) {
  return handleSync(request);
}
