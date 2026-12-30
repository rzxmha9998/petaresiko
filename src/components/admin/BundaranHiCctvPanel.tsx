"use client";

import Hls from "hls.js";
import {
  AlertTriangle,
  Camera,
  ExternalLink,
  Maximize2,
  RefreshCw,
  VideoOff,
  X,
} from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  JAKCCTV_PORTAL_URL,
  createEmptyBundaranHiSlots,
  type BundaranHiCameraSlot,
} from "@/lib/cctv/bundaranHiCctv";

interface BundaranHiCctvResponse {
  ok: boolean;
  upstreamReachable: boolean;
  upstreamError?: string;
  portalUrl: string;
  fetchedAt: string;
  cameras: BundaranHiCameraSlot[];
}

interface CctvStreamPlayerProps {
  camera: BundaranHiCameraSlot;
  reloadToken: number;
  paused?: boolean;
  className?: string;
}

const CctvStreamPlayer = memo(function CctvStreamPlayer({
  camera,
  reloadToken,
  paused = false,
  className = "",
}: CctvStreamPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [playerState, setPlayerState] = useState<
    "idle" | "loading" | "playing" | "error"
  >("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const src = paused ? null : camera.proxiedStreamUrl;
  const isImageStream =
    camera.streamKind === "mjpeg" || camera.streamKind === "image";

  useEffect(() => {
    const videoEl = videoRef.current;
    const imgEl = imgRef.current;
    let hls: Hls | null = null;
    let cancelled = false;

    const cleanupVideo = () => {
      if (hls) {
        try {
          hls.destroy();
        } catch {
          // Ignore destroy failure
        }
        hls = null;
      }
      if (videoEl) {
        try {
          videoEl.pause();
          videoEl.removeAttribute("src");
          videoEl.load();
        } catch {
          // Ignore cleanup errors
        }
      }
      if (imgEl) {
        imgEl.removeAttribute("src");
      }
    };

    if (!src) {
      cleanupVideo();
      setPlayerState("idle");
      setErrorMsg(null);
      return cleanupVideo;
    }

    if (isImageStream) {
      setPlayerState("loading");
      setErrorMsg(null);
      return cleanupVideo;
    }

    if (!videoEl) {
      return cleanupVideo;
    }

    setPlayerState("loading");
    setErrorMsg(null);

    const handlePlaying = () => {
      if (!cancelled) setPlayerState("playing");
    };
    const handleError = () => {
      if (!cancelled) {
        setPlayerState("error");
        setErrorMsg("Stream video gagal dimuat");
      }
    };

    videoEl.addEventListener("playing", handlePlaying);
    videoEl.addEventListener("error", handleError);

    if (camera.streamKind === "hls" || camera.streamKind === "unknown") {
      if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 10,
          maxBufferLength: 15,
          manifestLoadingTimeOut: 10000,
          fragLoadingTimeOut: 10000,
        });
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (cancelled) return;
          videoEl
            .play()
            .then(() => {
              if (!cancelled) setPlayerState("playing");
            })
            .catch(() => {
              if (!cancelled) setPlayerState("playing");
            });
        });
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (cancelled) return;
          if (data.fatal) {
            setPlayerState("error");
            setErrorMsg(
              data.type === Hls.ErrorTypes.NETWORK_ERROR
                ? "Koneksi stream terputus"
                : "Dekode stream gagal"
            );
            try {
              hls?.destroy();
            } catch {
              // Ignore
            }
            hls = null;
          }
        });
        hls.loadSource(src);
        hls.attachMedia(videoEl);
      } else if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
        videoEl.src = src;
        videoEl.play().catch(() => {});
      } else {
        setPlayerState("error");
        setErrorMsg("Browser tidak mendukung pemutaran HLS");
      }
    } else {
      videoEl.src = src;
      videoEl.play().catch(() => {});
    }

    return () => {
      cancelled = true;
      videoEl.removeEventListener("playing", handlePlaying);
      videoEl.removeEventListener("error", handleError);
      cleanupVideo();
    };
  }, [src, camera.streamKind, isImageStream, reloadToken]);

  if (!camera.proxiedStreamUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 bg-slate-900/90 px-3 text-center ${className}`}
      >
        <VideoOff className="h-5 w-5 text-slate-500" />
        <span className="text-[10.5px] font-semibold text-slate-300">
          Stream Tidak Tersedia
        </span>
        {camera.note && (
          <span className="line-clamp-2 max-w-[240px] text-[9.5px] leading-snug text-slate-500">
            {camera.note}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-black ${className}`}>
      {isImageStream ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          src={paused ? undefined : `${camera.proxiedStreamUrl}&_t=${reloadToken}`}
          alt={camera.fullName}
          onLoad={() => setPlayerState("playing")}
          onError={() => {
            setPlayerState("error");
            setErrorMsg("Gambar CCTV gagal dimuat");
          }}
          className="h-full w-full object-cover"
        />
      ) : (
        <video
          ref={videoRef}
          muted
          autoPlay
          playsInline
          controls={false}
          className="h-full w-full object-cover"
        />
      )}

      {playerState === "loading" && !paused && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-950/75">
          <RefreshCw className="h-4 w-4 animate-spin text-sky-400" />
          <span className="text-[10px] font-medium text-slate-300">
            Memuat stream...
          </span>
        </div>
      )}

      {playerState === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-950/85 px-2 text-center">
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          <span className="text-[10px] font-semibold text-amber-200">
            {errorMsg ?? "Stream offline"}
          </span>
        </div>
      )}
    </div>
  );
});

export interface BundaranHiCctvPanelProps {
  onClose: () => void;
}

function BundaranHiCctvPanelInner({ onClose }: BundaranHiCctvPanelProps) {
  const [cameras, setCameras] = useState<BundaranHiCameraSlot[]>(() =>
    createEmptyBundaranHiSlots("Memuat data kamera Bundaran HI...")
  );
  const [loading, setLoading] = useState(true);
  const [upstreamError, setUpstreamError] = useState<string | null>(null);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [reloadTokens, setReloadTokens] = useState<Record<string, number>>({});
  const [fullscreenCameraId, setFullscreenCameraId] = useState<string | null>(
    null
  );

  const loadCameras = useCallback(async () => {
    setLoading(true);
    setUpstreamError(null);
    try {
      const res = await fetch("/api/cctv-bundaran-hi", {
        cache: "no-store",
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as BundaranHiCctvResponse;
      if (Array.isArray(data.cameras) && data.cameras.length > 0) {
        setCameras(data.cameras);
      }
      setUpstreamError(data.upstreamError ?? null);
      setFetchedAt(data.fetchedAt ?? null);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal menghubungi API CCTV Bundaran HI";
      setUpstreamError(msg);
      setCameras(createEmptyBundaranHiSlots(msg));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCameras();
  }, [loadCameras]);

  useEffect(() => {
    if (!fullscreenCameraId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFullscreenCameraId(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fullscreenCameraId]);

  const bumpCameraReload = (cameraId: string) => {
    setReloadTokens((prev) => ({
      ...prev,
      [cameraId]: (prev[cameraId] ?? 0) + 1,
    }));
  };

  const onlineCount = cameras.filter((c) => c.proxiedStreamUrl !== null).length;
  const fullscreenCamera = fullscreenCameraId
    ? cameras.find((c) => c.id === fullscreenCameraId) ?? null
    : null;

  return (
    <section
      aria-label="Panel CCTV Bundaran HI"
      className="no-print no-export flex h-full w-full flex-col overflow-hidden border-t border-slate-800 bg-slate-950 text-slate-100"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-slate-900/95 px-3 py-2 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
            <Camera className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-xs font-bold tracking-tight text-white sm:text-sm">
                CCTV Bundaran HI
              </h2>
              <span className="rounded-md border border-sky-500/30 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-sky-300">
                {onlineCount}/8 Live
              </span>
              {loading && (
                <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  Sinkronisasi...
                </span>
              )}
            </div>
            <p className="truncate text-[10px] text-slate-400">
              Filter khusus 8 kamera koridor MH. Thamrin (C08, C01, C02, C09)
              {fetchedAt
                ? ` • Update ${new Date(fetchedAt).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void loadCameras()}
            disabled={loading}
            className="btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">Muat Ulang</span>
          </button>

          <a
            href={JAKCCTV_PORTAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1.5 text-[11px] font-semibold text-sky-300 hover:border-sky-500/40 hover:bg-slate-800"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Portal JakCCTV</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            className="btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/25"
          >
            <X className="h-3.5 w-3.5" />
            <span>Tutup CCTV</span>
          </button>
        </div>
      </div>

      {/* Upstream Warning Banner (only shown if server unreachable / zero streams parsed) */}
      {upstreamError && !loading && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200 sm:px-4">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>{upstreamError}</span>
          </div>
          <a
            href={JAKCCTV_PORTAL_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-amber-300 underline underline-offset-2 hover:text-amber-100"
          >
            Buka JakCCTV Publik ↗
          </a>
        </div>
      )}

      {/* 8-Camera Grid (4x2 Desktop, 2-col Tablet, 1-col Mobile) */}
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-2.5 sm:p-3">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {cameras.map((cam) => {
            const isCctv01 = cam.channel === "CCTV-01";
            const isStreamingInFullscreen = fullscreenCameraId === cam.id;
            return (
              <div
                key={cam.id}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 shadow-md transition-colors hover:border-slate-700"
              >
                <div className="relative aspect-video w-full bg-black">
                  <CctvStreamPlayer
                    camera={cam}
                    reloadToken={reloadTokens[cam.id] ?? 0}
                    paused={isStreamingInFullscreen}
                    className="h-full w-full"
                  />

                  {/* Top overlay badges */}
                  <div className="pointer-events-none absolute left-2 right-2 top-2 flex items-center justify-between gap-1.5">
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold shadow ${
                        isCctv01
                          ? "bg-sky-500/90 text-slate-950"
                          : "bg-amber-400/90 text-slate-950"
                      }`}
                    >
                      {cam.channel}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide ${
                        cam.proxiedStreamUrl
                          ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                          : "bg-slate-900/80 text-slate-400 ring-1 ring-white/10"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          cam.proxiedStreamUrl
                            ? "bg-emerald-400"
                            : "bg-slate-500"
                        }`}
                      />
                      {cam.proxiedStreamUrl ? "Live" : "Offline"}
                    </span>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-[10.5px] font-bold text-slate-100"
                      title={cam.fullName}
                    >
                      {cam.locationName}
                    </p>
                    <p className="truncate text-[9.5px] text-slate-400">
                      {cam.shortLabel}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (cam.proxiedStreamUrl) {
                          bumpCameraReload(cam.id);
                        } else {
                          void loadCameras();
                        }
                      }}
                      title="Muat ulang stream kamera ini"
                      className="btn-tactile inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-600 hover:text-white"
                    >
                      <RefreshCw className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFullscreenCameraId(cam.id)}
                      title="Perbesar tampilan kamera"
                      className="btn-tactile inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/15 px-2 text-[10.5px] font-bold text-sky-300 hover:bg-sky-500/25"
                    >
                      <Maximize2 className="h-3 w-3" />
                      <span>Perbesar</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Fullscreen CCTV Modal */}
      {fullscreenCamera && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Fullscreen ${fullscreenCamera.fullName}`}
          className="fixed inset-0 z-[950] flex items-center justify-center bg-slate-950/92 p-3 backdrop-blur-sm sm:p-6"
          onClick={() => setFullscreenCameraId(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                      fullscreenCamera.channel === "CCTV-01"
                        ? "bg-sky-500 text-slate-950"
                        : "bg-amber-400 text-slate-950"
                    }`}
                  >
                    {fullscreenCamera.channel}
                  </span>
                  <h3 className="truncate text-sm font-bold text-white sm:text-base">
                    {fullscreenCamera.locationName}
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (fullscreenCamera.proxiedStreamUrl) {
                      bumpCameraReload(fullscreenCamera.id);
                    } else {
                      void loadCameras();
                    }
                  }}
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Refresh Stream</span>
                </button>
                <a
                  href={JAKCCTV_PORTAL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-tactile inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-slate-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Portal JakCCTV</span>
                </a>
                <button
                  type="button"
                  onClick={() => setFullscreenCameraId(null)}
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/25"
                >
                  <X className="h-4 w-4" />
                  <span>Tutup</span>
                </button>
              </div>
            </div>

            <div className="relative aspect-video w-full bg-black">
              <CctvStreamPlayer
                camera={fullscreenCamera}
                reloadToken={reloadTokens[fullscreenCamera.id] ?? 0}
                className="h-full w-full"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

const BundaranHiCctvPanel = memo(BundaranHiCctvPanelInner);
export default BundaranHiCctvPanel;
