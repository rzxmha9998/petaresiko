"use client";

import Hls from "hls.js";
import {
  AlertTriangle,
  Camera,
  Check,
  CloudDownload,
  ExternalLink,
  Link2,
  Maximize2,
  RefreshCw,
  Settings2,
  Trash2,
  VideoOff,
  X,
} from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PANTAU_CCTV_JAKARTA_URL,
  buildCctvProxyUrl,
  createDefaultBundaranHiRows,
  detectStreamTypeFromUrl,
  getShortLabelForSlot,
  isAllowedStreamHost,
  mergeWithBundaranHiRows,
  sanitizeDirectStreamUrl,
} from "@/lib/cctv/bundaranHiCctv";
import { createClient } from "@/lib/supabase/client";
import type {
  CctvBundaranHiRow,
  CctvSlotKey,
  CctvStreamType,
} from "@/types/database";

interface CctvStreamPlayerProps {
  camera: CctvBundaranHiRow;
  reloadToken: number;
  paused?: boolean;
  onOpenConfig?: () => void;
  className?: string;
}

const CctvStreamPlayer = memo(function CctvStreamPlayer({
  camera,
  reloadToken,
  paused = false,
  onOpenConfig,
  className = "",
}: CctvStreamPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [playerState, setPlayerState] = useState<
    "idle" | "loading" | "playing" | "error"
  >("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const safeUrl = sanitizeDirectStreamUrl(camera.stream_url);
  const activeUrl = paused ? null : safeUrl;
  const streamType = camera.stream_type ?? "hls";

  useEffect(() => {
    const videoEl = videoRef.current;
    const imgEl = imgRef.current;
    let hls: Hls | null = null;
    let cancelled = false;
    let usedProxyFallback = false;

    const cleanupMedia = () => {
      if (hls) {
        try {
          hls.destroy();
        } catch {
          // Ignore Hls destroy error
        }
        hls = null;
      }
      if (videoEl) {
        try {
          videoEl.pause();
          videoEl.removeAttribute("src");
          videoEl.load();
        } catch {
          // Ignore cleanup error
        }
      }
      if (imgEl) {
        imgEl.removeAttribute("src");
      }
    };

    if (!activeUrl) {
      cleanupMedia();
      return cleanupMedia;
    }

    if (streamType === "iframe" || streamType === "mjpeg") {
      return cleanupMedia;
    }

    if (!videoEl) {
      return cleanupMedia;
    }

    const handlePlaying = () => {
      if (!cancelled) {
        setPlayerState("playing");
        setErrorMsg(null);
      }
    };
    const handleError = () => {
      if (!cancelled) {
        setPlayerState("error");
        setErrorMsg("Stream HLS gagal dimuat");
      }
    };

    videoEl.addEventListener("playing", handlePlaying);
    videoEl.addEventListener("error", handleError);

    const startHls = (sourceUrl: string) => {
      if (cancelled) return;
      if (hls) {
        try {
          hls.destroy();
        } catch {
          // Ignore
        }
        hls = null;
      }

      if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          backBufferLength: 10,
          maxBufferLength: 15,
          manifestLoadingTimeOut: 12000,
          fragLoadingTimeOut: 12000,
        });

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (cancelled) return;
          setErrorMsg(null);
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
            if (
              data.type === Hls.ErrorTypes.NETWORK_ERROR &&
              !usedProxyFallback &&
              isAllowedStreamHost(activeUrl)
            ) {
              usedProxyFallback = true;
              startHls(buildCctvProxyUrl(activeUrl));
              return;
            }
            setPlayerState("error");
            setErrorMsg(
              data.type === Hls.ErrorTypes.NETWORK_ERROR
                ? "Stream terputus / sedang offline"
                : "Format stream tidak kompatibel"
            );
            try {
              hls?.destroy();
            } catch {
              // Ignore
            }
            hls = null;
          }
        });

        hls.loadSource(sourceUrl);
        hls.attachMedia(videoEl);
      } else if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
        videoEl.src = sourceUrl;
        videoEl.play().catch(() => {});
      } else {
        queueMicrotask(() => {
          if (!cancelled) {
            setPlayerState("error");
            setErrorMsg("Browser tidak mendukung pemutaran HLS");
          }
        });
      }
    };

    startHls(activeUrl);

    return () => {
      cancelled = true;
      videoEl.removeEventListener("playing", handlePlaying);
      videoEl.removeEventListener("error", handleError);
      cleanupMedia();
    };
  }, [activeUrl, streamType, reloadToken]);

  if (!safeUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-slate-900/95 px-3 text-center ${className}`}
      >
        <VideoOff className="h-5 w-5 text-slate-500" />
        <p className="max-w-[230px] text-[10.5px] font-medium leading-snug text-slate-400">
          Link stream belum diisi — klik{" "}
          {onOpenConfig ? (
            <button
              type="button"
              onClick={onOpenConfig}
              className="cursor-pointer font-bold text-sky-400 underline underline-offset-2 hover:text-sky-300"
            >
              Atur Link Stream
            </button>
          ) : (
            <span className="font-bold text-sky-400">Atur Link Stream</span>
          )}
        </p>
      </div>
    );
  }

  if (paused) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 bg-slate-950 text-center ${className}`}
      >
        <Maximize2 className="h-4 w-4 text-sky-400" />
        <span className="text-[10px] font-medium text-slate-400">
          Ditampilkan dalam mode layar penuh
        </span>
      </div>
    );
  }

  if (streamType === "iframe") {
    const iframeKey = `${camera.slot_key}-${reloadToken}`;
    return (
      <div className={`relative overflow-hidden bg-black ${className}`}>
        <iframe
          key={iframeKey}
          src={safeUrl}
          title={`${camera.nama} ${camera.kode_kamera}`}
          allow="autoplay; fullscreen"
          allowFullScreen
          referrerPolicy="no-referrer-when-downgrade"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-forms"
          className="h-full w-full border-0"
        />
      </div>
    );
  }

  if (streamType === "mjpeg") {
    const separator = safeUrl.includes("?") ? "&" : "?";
    const imgUrl =
      reloadToken > 0 ? `${safeUrl}${separator}_r=${reloadToken}` : safeUrl;
    return (
      <div className={`relative overflow-hidden bg-black ${className}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          src={imgUrl}
          alt={`${camera.nama} ${camera.kode_kamera}`}
          onLoad={() => {
            setPlayerState("playing");
            setErrorMsg(null);
          }}
          onError={() => {
            setPlayerState("error");
            setErrorMsg("Gambar/MJPEG tidak dapat dimuat");
          }}
          className="h-full w-full object-cover"
        />
        {playerState === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-950/85 px-2 text-center">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <span className="text-[10px] font-semibold text-amber-200">
              {errorMsg ?? "Stream gagal dimuat"}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-black ${className}`}>
      <video
        ref={videoRef}
        muted
        autoPlay
        playsInline
        controls={false}
        className="h-full w-full object-cover"
      />

      {playerState === "error" && errorMsg && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-slate-950/85 px-2 text-center">
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          <span className="text-[10px] font-semibold text-amber-200">
            {errorMsg}
          </span>
        </div>
      )}
    </div>
  );
});

interface SlotDraft {
  slot_key: CctvSlotKey;
  nama: string;
  kode_kamera: string;
  urutan: number;
  stream_url: string;
  stream_type: CctvStreamType;
}

export interface BundaranHiCctvPanelProps {
  onClose: () => void;
}

function BundaranHiCctvPanelInner({ onClose }: BundaranHiCctvPanelProps) {
  const supabase = useMemo(() => createClient(), []);
  const [cameras, setCameras] = useState<CctvBundaranHiRow[]>(() =>
    createDefaultBundaranHiRows()
  );
  const [loading, setLoading] = useState(true);
  const [syncingPantau, setSyncingPantau] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [reloadTokens, setReloadTokens] = useState<Record<string, number>>({});
  const [fullscreenSlotKey, setFullscreenSlotKey] =
    useState<CctvSlotKey | null>(null);

  // Modal "Atur Link Stream" state
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [drafts, setDrafts] = useState<SlotDraft[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const loadCameras = useCallback(async () => {
    setLoading(true);
    setDbError(null);
    try {
      const { data, error } = await supabase
        .from("cctv_bundaran_hi")
        .select("*")
        .order("urutan", { ascending: true });

      if (error) {
        throw error;
      }
      setCameras(mergeWithBundaranHiRows(data as CctvBundaranHiRow[] | null));
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal membaca daftar CCTV Bundaran HI dari Supabase";
      setDbError(msg);
      setCameras((prev) =>
        prev.length > 0 ? prev : createDefaultBundaranHiRows()
      );
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadCameras();

    const channel = supabase
      .channel("cctv_bundaran_hi_realtime")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "cctv_bundaran_hi",
        },
        () => {
          void loadCameras();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadCameras, supabase]);

  useEffect(() => {
    if (!fullscreenSlotKey && !configModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (configModalOpen) {
          setConfigModalOpen(false);
        } else if (fullscreenSlotKey) {
          setFullscreenSlotKey(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fullscreenSlotKey, configModalOpen]);

  const handleSyncPantauCctv = async () => {
    setSyncingPantau(true);
    setDbError(null);
    try {
      const res = await fetch("/api/cctv-bundaran-hi", {
        method: "POST",
        cache: "no-store",
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        cameras?: CctvBundaranHiRow[];
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error ?? "Gagal menyinkronkan PantauCCTV");
      }
      if (Array.isArray(json.cameras)) {
        setCameras(mergeWithBundaranHiRows(json.cameras));
      } else {
        await loadCameras();
      }
    } catch (err) {
      setDbError(
        err instanceof Error
          ? err.message
          : "Gagal sinkronisasi dari pantaucctv.com"
      );
    } finally {
      setSyncingPantau(false);
    }
  };

  const openConfigModal = () => {
    setSaveError(null);
    setSaveSuccess(false);
    setDrafts(
      cameras.map((c) => ({
        slot_key: c.slot_key,
        nama: c.nama,
        kode_kamera: c.kode_kamera,
        urutan: c.urutan,
        stream_url: c.stream_url ?? "",
        stream_type: c.stream_type ?? "hls",
      }))
    );
    setConfigModalOpen(true);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setSaveError(null);
    setSaveSuccess(false);

    try {
      for (const item of drafts) {
        const trimmed = item.stream_url.trim();
        if (trimmed && !sanitizeDirectStreamUrl(trimmed)) {
          throw new Error(
            `URL pada ${item.nama} (${item.kode_kamera}) harus diawali http:// atau https://`
          );
        }
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();

      const rowsToUpsert = drafts.map((d) => ({
        slot_key: d.slot_key,
        nama: d.nama,
        kode_kamera: d.kode_kamera,
        urutan: d.urutan,
        stream_url: d.stream_url.trim() || null,
        stream_type: d.stream_type,
        updated_by: user?.id ?? null,
      }));

      const { data, error } = await supabase
        .from("cctv_bundaran_hi")
        .upsert(rowsToUpsert, { onConflict: "slot_key" })
        .select("*")
        .order("urutan", { ascending: true });

      if (error) {
        throw error;
      }

      setCameras(mergeWithBundaranHiRows(data as CctvBundaranHiRow[] | null));
      setReloadTokens((prev) => {
        const next: Record<string, number> = { ...prev };
        for (const d of drafts) {
          next[d.slot_key] = (next[d.slot_key] ?? 0) + 1;
        }
        return next;
      });
      setSaveSuccess(true);
      setTimeout(() => {
        setConfigModalOpen(false);
        setSaveSuccess(false);
      }, 450);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan link stream ke Supabase."
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const bumpCameraReload = (slotKey: CctvSlotKey) => {
    setReloadTokens((prev) => ({
      ...prev,
      [slotKey]: (prev[slotKey] ?? 0) + 1,
    }));
  };

  const configuredCount = cameras.filter((c) =>
    Boolean(sanitizeDirectStreamUrl(c.stream_url))
  ).length;

  const fullscreenCamera = fullscreenSlotKey
    ? cameras.find((c) => c.slot_key === fullscreenSlotKey) ?? null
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
              <span className="rounded-md border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-emerald-300">
                {configuredCount}/{cameras.length} Aktif
              </span>
              {(loading || syncingPantau) && (
                <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                  <RefreshCw className="h-3 w-3 animate-spin" />
                  {syncingPantau ? "Sync PantauCCTV..." : "Memuat..."}
                </span>
              )}
            </div>
            <p className="truncate text-[10px] text-slate-400">
              Sumber PantauCCTV — Filter Koridor Bundaran HI / Jl. MH. Thamrin /
              Kebon Kacang (Direct HLS)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleSyncPantauCctv()}
            disabled={syncingPantau}
            title="Ambil ulang daftar kamera terbaru sekitar Bundaran HI dari pantaucctv.com/?city=jakarta"
            className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
          >
            <CloudDownload
              className={`h-3.5 w-3.5 ${syncingPantau ? "animate-pulse" : ""}`}
            />
            <span className="hidden md:inline">Sync PantauCCTV</span>
          </button>

          <button
            type="button"
            onClick={openConfigModal}
            className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>Atur Link Stream</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void loadCameras();
              setReloadTokens((prev) => {
                const next: Record<string, number> = { ...prev };
                for (const c of cameras) {
                  next[c.slot_key] = (next[c.slot_key] ?? 0) + 1;
                }
                return next;
              });
            }}
            disabled={loading}
            className="btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <a
            href={PANTAU_CCTV_JAKARTA_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-sky-500/40 hover:text-sky-200"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">PantauCCTV</span>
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

      {/* Supabase error banner (only shown if Supabase/sync query itself failed) */}
      {dbError && (
        <div className="flex items-center gap-2 border-b border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-200 sm:px-4">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
          <span>{dbError}</span>
        </div>
      )}

      {/* Camera Grid (4-col Desktop, 2-col Tablet, 1-col Mobile) */}
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-2.5 sm:p-3">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {cameras.map((cam) => {
            const isCctv01 = cam.kode_kamera === "CCTV-01";
            const hasStream = Boolean(sanitizeDirectStreamUrl(cam.stream_url));
            const isStreamingInFullscreen = fullscreenSlotKey === cam.slot_key;
            const shortLabel = getShortLabelForSlot(cam.slot_key, cam.nama);

            return (
              <div
                key={cam.slot_key}
                className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 shadow-md transition-colors hover:border-slate-700"
              >
                <div className="relative aspect-video w-full bg-black">
                  <CctvStreamPlayer
                    camera={cam}
                    reloadToken={reloadTokens[cam.slot_key] ?? 0}
                    paused={isStreamingInFullscreen}
                    onOpenConfig={openConfigModal}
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
                      {cam.kode_kamera}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide ${
                        hasStream
                          ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                          : "bg-slate-900/80 text-slate-400 ring-1 ring-white/10"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          hasStream ? "bg-emerald-400" : "bg-slate-500"
                        }`}
                      />
                      {hasStream ? cam.stream_type.toUpperCase() : "Kosong"}
                    </span>
                  </div>
                </div>

                {/* Card Footer */}
                <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate text-[10.5px] font-bold text-slate-100"
                      title={`${cam.nama} — ${cam.kode_kamera}`}
                    >
                      {cam.nama}
                    </p>
                    <p className="truncate text-[9.5px] text-slate-400">
                      {shortLabel} • {cam.kode_kamera}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => bumpCameraReload(cam.slot_key)}
                      title="Refresh stream kamera ini"
                      className="btn-tactile inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-600 hover:text-white"
                    >
                      <RefreshCw className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFullscreenSlotKey(cam.slot_key)}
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

      {/* Modal Fullscreen Kamera */}
      {fullscreenCamera && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Fullscreen ${fullscreenCamera.nama} ${fullscreenCamera.kode_kamera}`}
          className="fixed inset-0 z-[950] flex items-center justify-center bg-slate-950/92 p-3 backdrop-blur-sm sm:p-6"
          onClick={() => setFullscreenSlotKey(null)}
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
                      fullscreenCamera.kode_kamera === "CCTV-01"
                        ? "bg-sky-500 text-slate-950"
                        : "bg-amber-400 text-slate-950"
                    }`}
                  >
                    {fullscreenCamera.kode_kamera}
                  </span>
                  <h3 className="truncate text-sm font-bold text-white sm:text-base">
                    {fullscreenCamera.nama}
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => bumpCameraReload(fullscreenCamera.slot_key)}
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Refresh Stream</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFullscreenSlotKey(null);
                    openConfigModal();
                  }}
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>Atur Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenSlotKey(null)}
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
                reloadToken={reloadTokens[fullscreenCamera.slot_key] ?? 0}
                onOpenConfig={() => {
                  setFullscreenSlotKey(null);
                  openConfigModal();
                }}
                className="h-full w-full"
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal "Atur Link Stream" (Admin Edit Slot Supabase) */}
      {configModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Atur Link Stream CCTV Bundaran HI"
          className="fixed inset-0 z-[960] flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-sm sm:p-6"
          onClick={() => setConfigModalOpen(false)}
        >
          <form
            onSubmit={handleSaveConfig}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-4 py-3.5 sm:px-5">
              <div>
                <div className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-sky-400" />
                  <h3 className="text-sm font-bold text-white sm:text-base">
                    Atur Link Stream — Kamera Bundaran HI ({drafts.length} Slot)
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  Sumber utama terisi otomatis dari{" "}
                  <a
                    href={PANTAU_CCTV_JAKARTA_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-sky-400 underline underline-offset-2"
                  >
                    pantaucctv.com/?city=jakarta
                  </a>{" "}
                  (filter koridor Bundaran HI / Jl. MH. Thamrin). Admin dapat
                  mengubah atau mengganti link kapan saja.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfigModalOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Tutup pengaturan stream"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="thin-scroll flex-1 space-y-2.5 overflow-y-auto p-4 sm:p-5">
              {drafts.map((slot, idx) => (
                <div
                  key={slot.slot_key}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-[10px] font-bold text-slate-500">
                        #{idx + 1}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          slot.kode_kamera === "CCTV-01"
                            ? "bg-sky-500/20 text-sky-300"
                            : "bg-amber-500/20 text-amber-300"
                        }`}
                      >
                        {slot.kode_kamera}
                      </span>
                      <span className="truncate text-xs font-bold text-slate-100">
                        {slot.nama}
                      </span>
                    </div>

                    <select
                      value={slot.stream_type}
                      onChange={(e) => {
                        const nextType = e.target.value as CctvStreamType;
                        setDrafts((prev) =>
                          prev.map((row) =>
                            row.slot_key === slot.slot_key
                              ? { ...row, stream_type: nextType }
                              : row
                          )
                        );
                      }}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-200 focus:border-sky-500 focus:outline-none"
                    >
                      <option value="hls">HLS (.m3u8)</option>
                      <option value="iframe">Iframe Embed</option>
                      <option value="mjpeg">MJPEG / Gambar</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={slot.stream_url}
                      onChange={(e) => {
                        const val = e.target.value;
                        const detected = val.trim()
                          ? detectStreamTypeFromUrl(val)
                          : null;
                        setDrafts((prev) =>
                          prev.map((row) =>
                            row.slot_key === slot.slot_key
                              ? {
                                  ...row,
                                  stream_url: val,
                                  stream_type:
                                    detected && !row.stream_url.trim()
                                      ? detected
                                      : row.stream_type,
                                }
                              : row
                          )
                        );
                      }}
                      placeholder="https://.../index.m3u8 atau URL stream"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    {slot.stream_url && (
                      <button
                        type="button"
                        onClick={() =>
                          setDrafts((prev) =>
                            prev.map((row) =>
                              row.slot_key === slot.slot_key
                                ? { ...row, stream_url: "" }
                                : row
                            )
                          )
                        }
                        title="Kosongkan link slot ini"
                        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {saveError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {saveError}
                </div>
              )}

              {saveSuccess && (
                <div className="flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-200">
                  <Check className="h-4 w-4" />
                  <span>Link stream berhasil disimpan ke Supabase!</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/60 px-4 py-3 sm:px-5">
              <span className="text-[11px] text-slate-400">
                Perubahan tersimpan di Supabase &amp; langsung menyinkronkan
                pemutaran di browser.
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfigModalOpen(false)}
                  className="btn-tactile cursor-pointer rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  {savingConfig ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {savingConfig ? "Menyimpan..." : "Simpan Link Stream"}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

const BundaranHiCctvPanel = memo(BundaranHiCctvPanelInner);
export default BundaranHiCctvPanel;
