import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  BUNDARAN_HI_CAMERAS,
  JAKCCTV_PORTAL_URL,
  buildCctvProxyUrl,
  createEmptyBundaranHiSlots,
  extractBundaranHiStreamsFromHtml,
  extractStreamsFromUnknownPayload,
  inferStreamKind,
  isAllowedJakartaHost,
  type BundaranHiCameraSlot,
} from "@/lib/cctv/bundaranHiCctv";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const preferredRegion = "sin1";

const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/json,application/xhtml+xml,*/*;q=0.8",
  "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
  Referer: "https://jakcctv.jakarta.go.id/",
};

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized. Silakan login kembali." },
        { status: 401 }
      );
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.role !== "admin") {
      return NextResponse.json(
        { error: "Forbidden. Hanya admin yang dapat mengakses panel CCTV." },
        { status: 403 }
      );
    }

    const fetchedAt = new Date().toISOString();

    let html = "";
    try {
      const res = await fetch(JAKCCTV_PORTAL_URL, {
        headers: FETCH_HEADERS,
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        return NextResponse.json({
          ok: false,
          upstreamReachable: false,
          upstreamError: `Server JakCCTV merespons HTTP ${res.status}`,
          portalUrl: JAKCCTV_PORTAL_URL,
          fetchedAt,
          cameras: createEmptyBundaranHiSlots(
            `Portal JakCCTV merespons HTTP ${res.status}`
          ),
        });
      }
      html = await res.text();
    } catch (fetchErr) {
      const msg =
        fetchErr instanceof Error ? fetchErr.message : "Koneksi timeout";
      return NextResponse.json({
        ok: false,
        upstreamReachable: false,
        upstreamError: `Portal jakcctv.jakarta.go.id tidak merespons dari server (${msg})`,
        portalUrl: JAKCCTV_PORTAL_URL,
        fetchedAt,
        cameras: createEmptyBundaranHiSlots(
          "Koneksi ke jakcctv.jakarta.go.id timeout / dibatasi firewall"
        ),
      });
    }

    const { streams, discoveredEndpoints } = extractBundaranHiStreamsFromHtml(
      html,
      JAKCCTV_PORTAL_URL
    );

    // Probe any discovered JakCCTV JSON/API endpoints if we haven't matched all 8 yet
    if (streams.size < BUNDARAN_HI_CAMERAS.length && discoveredEndpoints.length > 0) {
      const candidateEndpoints = discoveredEndpoints
        .filter((u) => isAllowedJakartaHost(u))
        .slice(0, 5);

      await Promise.allSettled(
        candidateEndpoints.map(async (endpointUrl) => {
          try {
            const epRes = await fetch(endpointUrl, {
              headers: {
                ...FETCH_HEADERS,
                Accept: "application/json, text/plain, */*",
              },
              cache: "no-store",
              signal: AbortSignal.timeout(5000),
            });
            if (!epRes.ok) return;
            const ct = epRes.headers.get("content-type") ?? "";
            if (ct.includes("json")) {
              const json = await epRes.json();
              extractStreamsFromUnknownPayload(json, endpointUrl, streams);
            } else {
              const text = await epRes.text();
              if (text.trim().startsWith("{") || text.trim().startsWith("[")) {
                try {
                  extractStreamsFromUnknownPayload(
                    JSON.parse(text),
                    endpointUrl,
                    streams
                  );
                } catch {
                  // Ignore invalid JSON
                }
              }
            }
          } catch {
            // Ignore secondary endpoint error
          }
        })
      );
    }

    const cameras: BundaranHiCameraSlot[] = BUNDARAN_HI_CAMERAS.map((spec) => {
      const rawUrl = streams.get(spec.id) ?? null;
      if (!rawUrl || !isAllowedJakartaHost(rawUrl)) {
        return {
          id: spec.id,
          locationName: spec.locationName,
          channel: spec.channel,
          fullName: `${spec.locationName} — ${spec.channel}`,
          shortLabel: `${spec.shortLabel} • ${spec.channel}`,
          streamUrl: null,
          proxiedStreamUrl: null,
          streamKind: "unknown",
          status: "unavailable",
          note: "Stream kamera belum ditemukan di respons publik JakCCTV saat ini",
        };
      }

      return {
        id: spec.id,
        locationName: spec.locationName,
        channel: spec.channel,
        fullName: `${spec.locationName} — ${spec.channel}`,
        shortLabel: `${spec.shortLabel} • ${spec.channel}`,
        streamUrl: rawUrl,
        proxiedStreamUrl: buildCctvProxyUrl(rawUrl),
        streamKind: inferStreamKind(rawUrl),
        status: "online",
      };
    });

    const onlineCount = cameras.filter((c) => c.proxiedStreamUrl !== null).length;

    return NextResponse.json({
      ok: onlineCount > 0,
      upstreamReachable: true,
      upstreamError:
        onlineCount === 0
          ? "Portal JakCCTV terjangkau, namun URL stream untuk 8 kamera Thamrin C01/C02/C08/C09 memerlukan pemuatan dinamis atau sedang offline."
          : undefined,
      portalUrl: JAKCCTV_PORTAL_URL,
      fetchedAt,
      cameras,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal memuat daftar CCTV Bundaran HI";
    return NextResponse.json(
      {
        ok: false,
        upstreamReachable: false,
        upstreamError: message,
        portalUrl: JAKCCTV_PORTAL_URL,
        fetchedAt: new Date().toISOString(),
        cameras: createEmptyBundaranHiSlots(message),
      },
      { status: 200 }
    );
  }
}
