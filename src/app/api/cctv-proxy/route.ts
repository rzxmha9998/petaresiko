import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  buildCctvProxyUrl,
  isAllowedStreamHost,
} from "@/lib/cctv/bundaranHiCctv";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const FORWARD_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "*/*",
  "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
  Referer: "https://pantaucctv.com/?city=jakarta",
  Origin: "https://pantaucctv.com",
};

function rewriteHlsPlaylist(playlistText: string, baseUrl: string): string {
  const toProxy = (candidate: string): string => {
    try {
      const resolved = new URL(candidate.trim(), baseUrl).toString();
      if (!isAllowedStreamHost(resolved)) {
        return candidate;
      }
      return buildCctvProxyUrl(resolved);
    } catch {
      return candidate;
    }
  };

  return playlistText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith("#")) {
        return line.replace(/URI="([^"]+)"/gi, (_m, uri: string) => {
          return `URI="${toProxy(uri)}"`;
        });
      }
      return toProxy(trimmed);
    })
    .join("\n");
}

async function fetchWithSafeRedirects(
  initialUrl: string,
  rangeHeader: string | null
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop < 4; hop += 1) {
    const valid = isAllowedStreamHost(currentUrl);
    if (!valid) {
      throw new Error(
        "Host stream tidak berada dalam whitelist pantaucctv.com / balitower.co.id / molecool.id / jakarta.go.id"
      );
    }

    const headers: Record<string, string> = { ...FORWARD_HEADERS };
    if (rangeHeader) {
      headers.Range = rangeHeader;
    }

    const res = await fetch(valid.toString(), {
      method: "GET",
      headers,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        return { response: res, finalUrl: valid.toString() };
      }
      const nextUrl = new URL(location, valid).toString();
      if (!isAllowedStreamHost(nextUrl)) {
        throw new Error("Redirect keluar dari domain stream resmi diblokir");
      }
      currentUrl = nextUrl;
      continue;
    }

    return { response: res, finalUrl: valid.toString() };
  }

  throw new Error("Terlalu banyak redirect dari server stream");
}

export async function GET(request: NextRequest) {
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

    const targetUrl = request.nextUrl.searchParams.get("url")?.trim();
    if (!targetUrl) {
      return NextResponse.json(
        { error: "Parameter url wajib diisi." },
        { status: 400 }
      );
    }

    if (!isAllowedStreamHost(targetUrl)) {
      return NextResponse.json(
        {
          error:
            "URL ditolak. Hanya domain pantaucctv.com, balitower.co.id, molecool.id, dan jakarta.go.id yang diizinkan.",
        },
        { status: 403 }
      );
    }

    const rangeHeader = request.headers.get("range");
    const { response: upstream, finalUrl } = await fetchWithSafeRedirects(
      targetUrl,
      rangeHeader
    );

    if (!upstream.ok && upstream.status !== 206) {
      return NextResponse.json(
        { error: `Sumber stream merespons HTTP ${upstream.status}` },
        { status: upstream.status >= 400 ? upstream.status : 502 }
      );
    }

    const contentType = upstream.headers.get("content-type") ?? "";
    const isHlsPlaylist =
      contentType.toLowerCase().includes("mpegurl") ||
      /\.m3u8(\?|$|#)/i.test(finalUrl);

    if (isHlsPlaylist) {
      const playlistText = await upstream.text();
      const rewritten = rewriteHlsPlaylist(playlistText, finalUrl);
      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
          "Cache-Control": "no-store, no-cache, must-revalidate",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const responseHeaders = new Headers();
    responseHeaders.set(
      "Content-Type",
      contentType || "application/octet-stream"
    );
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) {
      responseHeaders.set("Content-Length", contentLength);
    }
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) {
      responseHeaders.set("Content-Range", contentRange);
    }
    responseHeaders.set("Cache-Control", "no-store, no-cache, must-revalidate");
    responseHeaders.set("X-Content-Type-Options", "nosniff");

    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Gagal mem-proxy stream CCTV";
    return NextResponse.json(
      { error: `Proxy CCTV gagal: ${message}` },
      { status: 502 }
    );
  }
}
