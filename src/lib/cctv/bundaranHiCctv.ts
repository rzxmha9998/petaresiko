export interface BundaranHiCameraSpec {
  id: string;
  locationName: string;
  channel: "CCTV-01" | "CCTV-02";
  shortLabel: string;
  locationKeywords: string[];
  codeToken: "C08" | "C01" | "C02" | "C09";
}

export interface BundaranHiCameraSlot {
  id: string;
  locationName: string;
  channel: "CCTV-01" | "CCTV-02";
  fullName: string;
  shortLabel: string;
  streamUrl: string | null;
  proxiedStreamUrl: string | null;
  streamKind: "hls" | "mjpeg" | "image" | "mp4" | "unknown";
  status: "online" | "offline" | "unavailable";
  note?: string;
}

export const JAKCCTV_PORTAL_URL = "https://jakcctv.jakarta.go.id/publik";

export const BUNDARAN_HI_CAMERAS: readonly BundaranHiCameraSpec[] = [
  {
    id: "thamrin-c08-01",
    locationName: "JKP SATPOL PP SIMPANG JL. MH. THAMRIN C08",
    channel: "CCTV-01",
    shortLabel: "Thamrin C08",
    locationKeywords: ["THAMRIN", "C08", "SATPOL"],
    codeToken: "C08",
  },
  {
    id: "thamrin-c08-02",
    locationName: "JKP SATPOL PP SIMPANG JL. MH. THAMRIN C08",
    channel: "CCTV-02",
    shortLabel: "Thamrin C08",
    locationKeywords: ["THAMRIN", "C08", "SATPOL"],
    codeToken: "C08",
  },
  {
    id: "thamrin-c01-01",
    locationName: "JKP DISHUB JL. MH. THAMRIN C01",
    channel: "CCTV-01",
    shortLabel: "Thamrin C01",
    locationKeywords: ["THAMRIN", "C01", "DISHUB"],
    codeToken: "C01",
  },
  {
    id: "thamrin-c01-02",
    locationName: "JKP DISHUB JL. MH. THAMRIN C01",
    channel: "CCTV-02",
    shortLabel: "Thamrin C01",
    locationKeywords: ["THAMRIN", "C01", "DISHUB"],
    codeToken: "C01",
  },
  {
    id: "thamrin-c02-01",
    locationName: "JKP SATPOLPP JL. MH. THAMRIN C02",
    channel: "CCTV-01",
    shortLabel: "Thamrin C02",
    locationKeywords: ["THAMRIN", "C02", "SATPOL"],
    codeToken: "C02",
  },
  {
    id: "thamrin-c02-02",
    locationName: "JKP SATPOLPP JL. MH. THAMRIN C02",
    channel: "CCTV-02",
    shortLabel: "Thamrin C02",
    locationKeywords: ["THAMRIN", "C02", "SATPOL"],
    codeToken: "C02",
  },
  {
    id: "thamrin-c09-01",
    locationName: "JKP SATPOL PP SIMPANG JL. MH. THAMRIN C09",
    channel: "CCTV-01",
    shortLabel: "Thamrin C09",
    locationKeywords: ["THAMRIN", "C09", "SATPOL"],
    codeToken: "C09",
  },
  {
    id: "thamrin-c09-02",
    locationName: "JKP SATPOL PP SIMPANG JL. MH. THAMRIN C09",
    channel: "CCTV-02",
    shortLabel: "Thamrin C09",
    locationKeywords: ["THAMRIN", "C09", "SATPOL"],
    codeToken: "C09",
  },
] as const;

export function isBundaranHiActivity(name?: string | null): boolean {
  if (!name) return false;
  const upper = name.toUpperCase().replace(/\s+/g, " ").trim();
  if (!upper) return false;
  if (upper.includes("BUNDARAN HI") || upper.includes("BUNDARAN_HI")) {
    return true;
  }
  return /\bHI\b/.test(upper);
}

export function isAllowedJakartaHost(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (!host || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      return null;
    }
    if (host === "jakarta.go.id" || host.endsWith(".jakarta.go.id")) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildCctvProxyUrl(rawUrl: string): string {
  return `/api/cctv-proxy?url=${encodeURIComponent(rawUrl)}`;
}

export function inferStreamKind(
  rawUrl: string,
  contentType?: string | null
): BundaranHiCameraSlot["streamKind"] {
  const ct = (contentType ?? "").toLowerCase();
  const lower = rawUrl.toLowerCase();
  if (ct.includes("mpegurl") || /\.m3u8(\?|$|#)/.test(lower)) {
    return "hls";
  }
  if (ct.includes("multipart/x-mixed-replace") || lower.includes("mjpeg") || lower.includes("mjpg")) {
    return "mjpeg";
  }
  if (ct.startsWith("image/") || /\.(jpe?g|png|webp)(\?|$|#)/.test(lower)) {
    return "image";
  }
  if (ct.includes("video/mp4") || /\.mp4(\?|$|#)/.test(lower)) {
    return "mp4";
  }
  if (lower.includes("/hls/") || lower.includes("playlist") || lower.includes("chunklist")) {
    return "hls";
  }
  return "unknown";
}

function normalizeCameraToken(input: string): string {
  return input
    .toUpperCase()
    .replace(/SATPOL\s+PP/g, "SATPOLPP")
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function detectChannel(text: string): "CCTV-01" | "CCTV-02" | null {
  const norm = normalizeCameraToken(text);
  if (/\bCCTV\s*0?1\b/.test(norm) || /\bCAM\s*0?1\b/.test(norm) || /\bCH\s*0?1\b/.test(norm)) {
    return "CCTV-01";
  }
  if (/\bCCTV\s*0?2\b/.test(norm) || /\bCAM\s*0?2\b/.test(norm) || /\bCH\s*0?2\b/.test(norm)) {
    return "CCTV-02";
  }
  if (/\b01\b$/.test(norm)) return "CCTV-01";
  if (/\b02\b$/.test(norm)) return "CCTV-02";
  return null;
}

export function matchStrictBundaranHiSlot(
  labelText: string
): BundaranHiCameraSpec | null {
  const norm = normalizeCameraToken(labelText);
  if (!norm.includes("THAMRIN")) return null;

  const channel = detectChannel(labelText);
  if (!channel) return null;

  let codeToken: BundaranHiCameraSpec["codeToken"] | null = null;
  if (/\bC0?8\b/.test(norm) && norm.includes("SATPOLPP")) {
    codeToken = "C08";
  } else if (/\bC0?1\b/.test(norm) && norm.includes("DISHUB")) {
    codeToken = "C01";
  } else if (/\bC0?2\b/.test(norm) && norm.includes("SATPOLPP")) {
    codeToken = "C02";
  } else if (/\bC0?9\b/.test(norm) && norm.includes("SATPOLPP")) {
    codeToken = "C09";
  }

  if (!codeToken) return null;

  return (
    BUNDARAN_HI_CAMERAS.find(
      (spec) => spec.codeToken === codeToken && spec.channel === channel
    ) ?? null
  );
}

export function createEmptyBundaranHiSlots(
  note?: string
): BundaranHiCameraSlot[] {
  return BUNDARAN_HI_CAMERAS.map((spec) => ({
    id: spec.id,
    locationName: spec.locationName,
    channel: spec.channel,
    fullName: `${spec.locationName} — ${spec.channel}`,
    shortLabel: `${spec.shortLabel} • ${spec.channel}`,
    streamUrl: null,
    proxiedStreamUrl: null,
    streamKind: "unknown",
    status: "offline",
    note,
  }));
}

function collectCandidateUrls(value: unknown): string[] {
  const found: string[] = [];
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("/")) {
      found.push(trimmed);
    }
    return found;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      found.push(...collectCandidateUrls(item));
    }
    return found;
  }
  if (value && typeof value === "object") {
    for (const val of Object.values(value as Record<string, unknown>)) {
      if (typeof val === "string") {
        const t = val.trim();
        if (
          /^https?:\/\/.+\.(m3u8|mp4|mjpg|mjpeg|jpg|jpeg)/i.test(t) ||
          /\/(hls|live|stream|cctv|cam)\//i.test(t)
        ) {
          found.push(t);
        }
      }
    }
  }
  return found;
}

function scoreStreamUrl(url: string): number {
  const l = url.toLowerCase();
  if (l.includes(".m3u8")) return 100;
  if (l.includes("/hls/") || l.includes("playlist")) return 80;
  if (l.includes("mjpeg") || l.includes("mjpg")) return 70;
  if (l.includes(".mp4")) return 60;
  if (/\.(jpe?g|png|webp)(\?|$)/i.test(l)) return 40;
  if (l.includes("stream")) return 30;
  return 10;
}

export function extractStreamsFromUnknownPayload(
  payload: unknown,
  baseUrl: string,
  results: Map<string, string>
): void {
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }

    const obj = node as Record<string, unknown>;
    const stringParts: string[] = [];
    for (const [k, v] of Object.entries(obj)) {
      if (
        typeof v === "string" &&
        /(name|nama|title|judul|lokasi|location|cctv|cam|channel|label|ket)/i.test(k)
      ) {
        stringParts.push(v);
      }
    }

    const combinedLabel = stringParts.join(" ");
    if (combinedLabel) {
      const slot = matchStrictBundaranHiSlot(combinedLabel);
      if (slot && !results.has(slot.id)) {
        const urls = collectCandidateUrls(obj)
          .map((u) => {
            try {
              return new URL(u, baseUrl).toString();
            } catch {
              return null;
            }
          })
          .filter((u): u is string => Boolean(u && isAllowedJakartaHost(u)))
          .sort((a, b) => scoreStreamUrl(b) - scoreStreamUrl(a));

        if (urls[0]) {
          results.set(slot.id, urls[0]);
        }
      }
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === "object") {
        visit(val);
      }
    }
  };

  visit(payload);
}

export function extractBundaranHiStreamsFromHtml(
  html: string,
  baseUrl: string
): {
  streams: Map<string, string>;
  discoveredEndpoints: string[];
} {
  const streams = new Map<string, string>();
  const discoveredEndpoints = new Set<string>();

  // 1. Parse __NEXT_DATA__ or inline JSON blocks if present
  const scriptRegex = /<script[^>]*>([\s\S]*?)<\/script>/gi;
  let scriptMatch: RegExpExecArray | null;
  while ((scriptMatch = scriptRegex.exec(html)) !== null) {
    const content = scriptMatch[1]?.trim();
    if (!content) continue;

    if (content.startsWith("{") || content.startsWith("[")) {
      try {
        const parsed = JSON.parse(content);
        extractStreamsFromUnknownPayload(parsed, baseUrl, streams);
      } catch {
        // Ignore non-JSON script bodies
      }
    }

    // Look for API endpoints referencing cctv / publik / stream
    const apiMatches = content.match(
      /(?:https?:\/\/[a-z0-9.-]*jakarta\.go\.id)?\/[a-zA-Z0-9_/?=&.-]*(?:cctv|publik|stream|kamera|camera)[a-zA-Z0-9_/?=&.-]*/gi
    );
    if (apiMatches) {
      for (const candidate of apiMatches) {
        if (/\.(css|png|jpg|svg|woff2?|ico)(\?|$)/i.test(candidate)) continue;
        try {
          const resolved = new URL(candidate, baseUrl).toString();
          if (isAllowedJakartaHost(resolved)) {
            discoveredEndpoints.add(resolved);
          }
        } catch {
          // Ignore malformed candidate
        }
      }
    }
  }

  // 2. Scan nearby HTML windows around THAMRIN C01/C02/C08/C09 occurrences
  const thamrinRegex = /THAMRIN[\s\S]{0,600}/gi;
  let match: RegExpExecArray | null;
  while ((match = thamrinRegex.exec(html)) !== null) {
    const startIdx = Math.max(0, match.index - 220);
    const endIdx = Math.min(html.length, match.index + 650);
    const windowText = html.slice(startIdx, endIdx);
    const plainText = windowText.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const slot = matchStrictBundaranHiSlot(plainText);
    if (!slot || streams.has(slot.id)) continue;

    const urlMatches = windowText.match(
      /(?:https?:\/\/[a-zA-Z0-9.-]*jakarta\.go\.id|\/)[a-zA-Z0-9_./?=&:%+-]+\.(?:m3u8|mp4|mjpg|mjpeg|jpe?g)(?:\?[a-zA-Z0-9_./?=&:%+-]*)?/gi
    );
    if (urlMatches) {
      const validUrls = urlMatches
        .map((u) => {
          try {
            return new URL(u, baseUrl).toString();
          } catch {
            return null;
          }
        })
        .filter((u): u is string => Boolean(u && isAllowedJakartaHost(u)))
        .sort((a, b) => scoreStreamUrl(b) - scoreStreamUrl(a));

      if (validUrls[0]) {
        streams.set(slot.id, validUrls[0]);
      }
    }
  }

  return {
    streams,
    discoveredEndpoints: Array.from(discoveredEndpoints).slice(0, 8),
  };
}
