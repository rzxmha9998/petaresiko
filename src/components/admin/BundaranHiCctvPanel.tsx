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
  Search,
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
  getBalitowerEmbedFallbackUrl,
  getBalitowerRelayFallbackUrl,
  getShortLabelForSlot,
  getZoneForSlot,
  isAllowedStreamHost,
  mergeWithBundaranHiRows,
  sanitizeDirectStreamUrl,
  type BundaranHiZone,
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
  lazyLoad?: boolean;
  staggerIndex?: number;
  scrollRoot?: HTMLElement | null;
  onOpenConfig?: () => void;
  className?: string;
}

const CctvStreamPlayer = memo(function CctvStreamPlayer({
  camera,
  reloadToken,
  paused = false,
  lazyLoad = true,
  staggerIndex = 0,
  scrollRoot = null,
  onOpenConfig,
  className = "",
}: CctvStreamPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [inViewport, setInViewport] = useState(!lazyLoad);
  const [playerState, setPlayerState] = useState<
    "idle" | "loading" | "playing" | "error"
  >("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [embedFallbackUrl, setEmbedFallbackUrl] = useState<string | null>(null);
  const [manualRetrySeq, setManualRetrySeq] = useState(0);

  const safeUrl = sanitizeDirectStreamUrl(camera.stream_url);
  const shouldPlay = !paused && (!lazyLoad || inViewport);
  const activeUrl = shouldPlay ? safeUrl : null;
  const streamType = camera.stream_type ?? "hls";

  useEffect(() => {
    if (!lazyLoad) {
      setInViewport(true);
      return;
    }
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        setInViewport(visible);
      },
      {
        root: scrollRoot ?? null,
        rootMargin: "240px 0px",
      }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [lazyLoad, scrollRoot]);

  useEffect(() => {
    setEmbedFallbackUrl(null);
    setErrorMsg(null);
  }, [safeUrl, reloadToken, manualRetrySeq]);

  useEffect(() => {
    const videoEl = videoRef.current;
    const imgEl = imgRef.current;
    let hls: Hls | null = null;
    let cancelled = false;
    let staggerTimer: ReturnType<typeof setTimeout> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanupMedia = () => {
      if (staggerTimer) {
        clearTimeout(staggerTimer);
        staggerTimer = null;
      }
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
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

    if (!activeUrl || embedFallbackUrl) {
      cleanupMedia();
      return cleanupMedia;
    }

    if (streamType === "iframe" || streamType === "mjpeg") {
      return cleanupMedia;
    }

    if (!videoEl) {
      return cleanupMedia;
    }

    const candidateRoutes: string[] = [activeUrl];
    const relayUrl = getBalitowerRelayFallbackUrl(activeUrl);
    if (relayUrl && !candidateRoutes.includes(relayUrl)) {
      candidateRoutes.push(relayUrl);
    }
    if (isAllowedStreamHost(activeUrl)) {
      const proxyUrl = buildCctvProxyUrl(activeUrl);
      if (!candidateRoutes.includes(proxyUrl)) {
        candidateRoutes.push(proxyUrl);
      }
    }

    let routeIdx = 0;
    let mediaRecoverCount = 0;

    const handlePlaying = () => {
      if (!cancelled) {
        setPlayerState("playing");
        setErrorMsg(null);
      }
    };
    const handleCanPlay = () => {
      if (!cancelled) {
        videoEl.muted = true;
        videoEl.play().catch(() => {});
      }
    };
    const handleError = () => {
      if (!cancelled && routeIdx >= candidateRoutes.length - 1) {
        setPlayerState("error");
        setErrorMsg("Stream sedang offline / tidak merespons");
      }
    };

    videoEl.addEventListener("playing", handlePlaying);
    videoEl.addEventListener("canplay", handleCanPlay);
    videoEl.addEventListener("error", handleError);

    const startHlsOnRoute = (idx: number) => {
      if (cancelled) return;
      routeIdx = idx;
      const sourceUrl = candidateRoutes[idx];
      if (!sourceUrl) return;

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
          defaultAudioCodec: "mp4a.40.2",
          liveSyncDurationCount: 3,
          liveMaxLatencyDurationCount: 6,
          maxBufferLength: 8,
          maxMaxBufferLength: 14,
          backBufferLength: 0,
          maxBufferHole: 0.5,
          highBufferWatchdogPeriod: 1,
          nudgeOffset: 0.1,
          nudgeMaxRetry: 5,
          manifestLoadingTimeOut: 12000,
          manifestLoadingMaxRetry: 4,
          manifestLoadingRetryDelay: 600,
          levelLoadingTimeOut: 12000,
          levelLoadingMaxRetry: 4,
          fragLoadingTimeOut: 15000,
          fragLoadingMaxRetry: 5,
          fragLoadingRetryDelay: 600,
          startFragPrefetch: true,
        });

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (cancelled) return;
          setErrorMsg(null);
          videoEl.muted = true;
          videoEl
            .play()
            .then(() => {
              if (!cancelled) setPlayerState("playing");
            })
            .catch(() => {
              if (!cancelled) setPlayerState("playing");
            });
        });

        hls.on(Hls.Events.FRAG_BUFFERED, () => {
          if (cancelled) return;
          setErrorMsg(null);
          setPlayerState("playing");
          if (videoEl.paused) {
            videoEl.muted = true;
            videoEl.play().catch(() => {});
          }
        });

        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (cancelled || !hls) return;

          if (
            data.details === "bufferAddCodecError" ||
            data.details === "bufferAppendError" ||
            data.type === Hls.ErrorTypes.MEDIA_ERROR
          ) {
            if (mediaRecoverCount < 3) {
              mediaRecoverCount += 1;
              try {
                hls.swapAudioCodec();
              } catch {
                // Ignore
              }
              try {
                hls.recoverMediaError();
              } catch {
                // Ignore
              }
              try {
                hls.startLoad();
              } catch {
                // Ignore
              }
              return;
            }
          }

          if (data.fatal) {
            if (routeIdx + 1 < candidateRoutes.length) {
              startHlsOnRoute(routeIdx + 1);
              return;
            }

            const embedUrl = getBalitowerEmbedFallbackUrl(activeUrl);
            if (embedUrl) {
              try {
                hls.destroy();
              } catch {
                // Ignore
              }
              hls = null;
              setEmbedFallbackUrl(embedUrl);
              setErrorMsg(null);
              return;
            }

            setPlayerState("error");
            setErrorMsg(
              data.type === Hls.ErrorTypes.NETWORK_ERROR
                ? "Koneksi stream terputus — mencoba ulang..."
                : "Stream terganggu — mencoba ulang..."
            );
            try {
              hls.destroy();
            } catch {
              // Ignore
            }
            hls = null;

            reconnectTimer = setTimeout(() => {
              if (!cancelled) {
                setManualRetrySeq((n) => n + 1);
              }
            }, 9000);
          }
        });

        hls.loadSource(sourceUrl);
        hls.attachMedia(videoEl);
      } else if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
        videoEl.src = sourceUrl;
        videoEl.play().catch(() => {});
      } else {
        const embedUrl = getBalitowerEmbedFallbackUrl(activeUrl);
        if (embedUrl) {
          queueMicrotask(() => {
            if (!cancelled) setEmbedFallbackUrl(embedUrl);
          });
        } else {
          queueMicrotask(() => {
            if (!cancelled) {
              setPlayerState("error");
              setErrorMsg("Browser tidak mendukung pemutaran HLS");
            }
          });
        }
      }
    };

    const delayMs = lazyLoad ? (staggerIndex % 8) * 160 : 0;
    if (delayMs > 0) {
      staggerTimer = setTimeout(() => {
        startHlsOnRoute(0);
      }, delayMs);
    } else {
      startHlsOnRoute(0);
    }

    return () => {
      cancelled = true;
      videoEl.removeEventListener("playing", handlePlaying);
      videoEl.removeEventListener("canplay", handleCanPlay);
      videoEl.removeEventListener("error", handleError);
      cleanupMedia();
    };
  }, [
    activeUrl,
    streamType,
    reloadToken,
    manualRetrySeq,
    embedFallbackUrl,
    lazyLoad,
    staggerIndex,
  ]);

  if (!safeUrl) {
    return (
      <div
        ref={containerRef}
        className={`flex flex-col items-center justify-center gap-2 bg-slate-900 px-3 text-center ${className}`}
      >
        <VideoOff className="h-5 w-5 text-slate-400" />
        <p className="max-w-[230px] text-[10.5px] font-medium leading-snug text-slate-300">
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
        ref={containerRef}
        className={`flex flex-col items-center justify-center gap-1.5 bg-slate-900 text-center ${className}`}
      >
        <Maximize2 className="h-4 w-4 text-sky-400" />
        <span className="text-[10px] font-medium text-slate-300">
          Stream dijeda
        </span>
      </div>
    );
  }

  if (!shouldPlay) {
    return (
      <div
        ref={containerRef}
        className={`flex flex-col items-center justify-center gap-1 bg-slate-900/95 text-center ${className}`}
      >
        <Camera className="h-4 w-4 text-slate-500" />
        <span className="text-[10px] text-slate-400">
          Siaga (scroll untuk memutar)
        </span>
      </div>
    );
  }

  if (streamType === "iframe" || embedFallbackUrl) {
    const iframeUrl = embedFallbackUrl ?? safeUrl;
    const iframeKey = `${camera.slot_key}-${reloadToken}-${manualRetrySeq}`;
    return (
      <div ref={containerRef} className={`relative overflow-hidden bg-black ${className}`}>
        <iframe
          key={iframeKey}
          src={iframeUrl}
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
      <div ref={containerRef} className={`relative overflow-hidden bg-black ${className}`}>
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
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-950/85 px-2 text-center">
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
    <div ref={containerRef} className={`relative overflow-hidden bg-black ${className}`}>
      <video
        ref={videoRef}
        muted
        autoPlay
        playsInline
        controls={false}
        className="h-full w-full object-cover"
      />

      {playerState === "error" && errorMsg && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-slate-950/85 px-2 text-center">
          <AlertTriangle className="h-4 w-4 text-amber-400" />
          <span className="text-[10px] font-semibold text-amber-200">
            {errorMsg}
          </span>
          <button
            type="button"
            onClick={() => setManualRetrySeq((n) => n + 1)}
            className="cursor-pointer rounded-md border border-sky-500/40 bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-200 hover:bg-sky-500/30"
          >
            Coba Lagi
          </button>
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
  isActive?: boolean;
}

function BundaranHiCctvPanelInner({
  onClose,
  isActive = true,
}: BundaranHiCctvPanelProps) {
  const supabase = useMemo(() => createClient(), []);
  const panelRootRef = useRef<HTMLElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [scrollRootEl, setScrollRootEl] = useState<HTMLDivElement | null>(null);

  const [cameras, setCameras] = useState<CctvBundaranHiRow[]>(() =>
    createDefaultBundaranHiRows()
  );
  const [loading, setLoading] = useState(true);
  const [syncingPantau, setSyncingPantau] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [reloadTokens, setReloadTokens] = useState<Record<string, number>>({});
  const [fullscreenSlotKey, setFullscreenSlotKey] =
    useState<CctvSlotKey | null>(null);

  const [zoneFilter, setZoneFilter] = useState<"all" | BundaranHiZone>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [isScrolled, setIsScrolled] = useState(false);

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

  // GPU Scroll Parallax (disabled automatically on < 768px or prefers-reduced-motion)
  useEffect(() => {
    const scroller = scrollContainerRef.current;
    const panelRoot = panelRootRef.current;
    if (!scroller || !panelRoot) return;

    let rafId: number | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let lastScrollTop = scroller.scrollTop;

    const handleScroll = () => {
      const top = scroller.scrollTop;
      setIsScrolled(top > 8);

      const desktopMq = window.matchMedia("(min-width: 768px)");
      const reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");
      if (!desktopMq.matches || reducedMq.matches) {
        panelRoot.style.setProperty("--cctv-scroll-y", "0px");
        panelRoot.style.setProperty("--cctv-scroll-delta", "0px");
        lastScrollTop = top;
        return;
      }

      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const delta = Math.max(-48, Math.min(48, top - lastScrollTop));
        lastScrollTop = top;
        panelRoot.style.setProperty("--cctv-scroll-y", `${top}px`);
        panelRoot.style.setProperty("--cctv-scroll-delta", `${delta}px`);
      });

      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        panelRoot.style.setProperty("--cctv-scroll-delta", "0px");
      }, 120);
    };

    scroller.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (settleTimer) clearTimeout(settleTimer);
    };
  }, []);

  useEffect(() => {
    if (!isActive) {
      setFullscreenSlotKey(null);
      setConfigModalOpen(false);
    }
  }, [isActive]);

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

  const filteredCameras = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return cameras.filter((cam) => {
      if (zoneFilter !== "all") {
        const zone = getZoneForSlot(cam.slot_key, cam.nama);
        if (zone !== zoneFilter) return false;
      }
      if (q) {
        const text = `${cam.nama} ${cam.kode_kamera} ${cam.slot_key}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [cameras, zoneFilter, searchTerm]);

  const configuredCount = cameras.filter((c) =>
    Boolean(sanitizeDirectStreamUrl(c.stream_url))
  ).length;

  const fullscreenCamera = fullscreenSlotKey
    ? cameras.find((c) => c.slot_key === fullscreenSlotKey) ?? null
    : null;

  return (
    <section
      ref={panelRootRef}
      aria-label="Panel CCTV Bundaran HI"
      className="no-print no-export cctv-glass-panel flex h-full w-full flex-col overflow-hidden border-t border-slate-200/80 text-slate-900 lg:border-l lg:border-t-0"
    >
      {/* Mobile Drag Indicator Pill */}
      <div className="flex justify-center pt-2 lg:hidden">
        <span className="h-1 w-10 rounded-full bg-slate-300" />
      </div>

      {/* Header Bar (Clean White Glass + Subtle Scroll Parallax) */}
      <div
        className={`cctv-parallax-header relative z-10 flex flex-col gap-2 border-b border-slate-200/85 bg-white/80 px-3.5 py-2.5 backdrop-blur-md sm:px-4 ${
          isScrolled ? "shadow-md shadow-slate-900/5" : ""
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-sky-600 shadow-xs">
              <Camera className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate text-xs font-extrabold tracking-tight text-slate-900 sm:text-sm">
                  CCTV Bundaran HI
                </h2>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-emerald-700">
                  {configuredCount}/{cameras.length} Live
                </span>
                {(loading || syncingPantau) && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500">
                    <RefreshCw className="h-3 w-3 animate-spin text-sky-500" />
                    {syncingPantau ? "Sync..." : "Memuat..."}
                  </span>
                )}
              </div>
              <p className="truncate text-[10px] font-medium text-slate-500">
                PantauCCTV Koridor HI • Thamrin • Imam Bonjol • Kebon Kacang
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="btn-tactile inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-100"
          >
            <X className="h-3.5 w-3.5" />
            <span>Tutup</span>
          </button>
        </div>

        {/* Action Strip */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleSyncPantauCctv()}
              disabled={syncingPantau}
              title="Sinkronkan ulang daftar kamera terbaru sekitar Bundaran HI dari pantaucctv.com/?city=jakarta"
              className="btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/90 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
            >
              <CloudDownload
                className={`h-3.5 w-3.5 ${syncingPantau ? "animate-pulse" : ""}`}
              />
              <span>Sync PantauCCTV</span>
            </button>

            <button
              type="button"
              onClick={openConfigModal}
              className="btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-200 bg-sky-50/90 px-2.5 py-1 text-[11px] font-bold text-sky-700 hover:bg-sky-100"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Atur Link</span>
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
              className="btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              <span>Refresh</span>
            </button>

            <a
              href={PANTAU_CCTV_JAKARTA_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-tactile inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-sky-300 hover:text-sky-700"
            >
              <ExternalLink className="h-3 w-3" />
              <span>Portal</span>
            </a>
          </div>
        </div>

        {/* Filter Zona & Pencarian */}
        <div className="flex flex-col gap-1.5 pt-0.5">
          <div className="thin-scroll flex items-center gap-1 overflow-x-auto pb-0.5">
            {[
              { id: "all" as const, label: `Semua (${cameras.length})` },
              { id: "ring1" as const, label: "Ring 1 HI" },
              { id: "thamrin" as const, label: "Thamrin • UOB • Sarinah" },
              { id: "sekitar" as const, label: "Kebon Kacang • Johar" },
            ].map((tab) => {
              const active = zoneFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setZoneFilter(tab.id)}
                  className={`shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                    active
                      ? "bg-slate-900 text-white shadow-xs"
                      : "border border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari jalan atau titik CCTV Bundaran HI..."
              className="w-full rounded-xl border border-slate-200 bg-white/90 py-1.5 pl-8 pr-3 text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Supabase error banner */}
      {dbError && (
        <div className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-3.5 py-1.5 text-[11px] text-rose-700">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
          <span>{dbError}</span>
        </div>
      )}

      {/* 2-Column Scrollable Grid with GPU Scroll Parallax */}
      <div
        ref={(node) => {
          scrollContainerRef.current = node;
          setScrollRootEl(node);
        }}
        className="thin-scroll min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-3.5"
      >
        {filteredCameras.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs font-medium text-slate-500">
            Tidak ada kamera yang cocok dengan filter pencarian.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {filteredCameras.map((cam, idx) => {
              const isCctv01 = cam.kode_kamera === "CCTV-01";
              const hasStream = Boolean(sanitizeDirectStreamUrl(cam.stream_url));
              const isStreamingInFullscreen = fullscreenSlotKey === cam.slot_key;
              const shortLabel = getShortLabelForSlot(cam.slot_key, cam.nama);
              const colClass =
                idx % 2 === 0 ? "cctv-card-col-a" : "cctv-card-col-b";

              return (
                <article
                  key={cam.slot_key}
                  className={`cctv-card-parallax cctv-card-view-reveal ${colClass} flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-xs`}
                >
                  <div className="relative aspect-video w-full overflow-hidden bg-slate-950">
                    <CctvStreamPlayer
                      camera={cam}
                      reloadToken={reloadTokens[cam.slot_key] ?? 0}
                      paused={!isActive || isStreamingInFullscreen}
                      lazyLoad
                      staggerIndex={idx}
                      scrollRoot={scrollRootEl}
                      onOpenConfig={openConfigModal}
                      className="h-full w-full"
                    />

                    {/* Top overlay badges */}
                    <div className="pointer-events-none absolute left-2 right-2 top-2 flex items-center justify-between gap-1.5">
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[9.5px] font-bold shadow-sm ${
                          isCctv01
                            ? "bg-sky-500 text-white"
                            : "bg-amber-400 text-slate-950"
                        }`}
                      >
                        {cam.kode_kamera}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide backdrop-blur-xs ${
                          hasStream
                            ? "bg-slate-950/65 text-emerald-300 ring-1 ring-emerald-400/40"
                            : "bg-slate-950/70 text-slate-300 ring-1 ring-white/15"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            hasStream ? "bg-emerald-400" : "bg-slate-400"
                          }`}
                        />
                        {hasStream ? "Live" : "Kosong"}
                      </span>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                    <div className="min-w-0 flex-1">
                      <p
                        className="truncate text-[11px] font-bold text-slate-900"
                        title={`${cam.nama} — ${cam.kode_kamera}`}
                      >
                        {cam.nama}
                      </p>
                      <p className="truncate text-[9.5px] font-medium text-slate-500">
                        {shortLabel} • {cam.kode_kamera}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => bumpCameraReload(cam.slot_key)}
                        title="Refresh stream kamera ini"
                        className="btn-tactile inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <RefreshCw className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setFullscreenSlotKey(cam.slot_key)}
                        title="Perbesar tampilan kamera"
                        className="btn-tactile inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 text-[10px] font-bold text-sky-700 hover:bg-sky-100"
                      >
                        <Maximize2 className="h-3 w-3" />
                        <span>Perbesar</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Fullscreen Kamera */}
      {fullscreenCamera && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Fullscreen ${fullscreenCamera.nama} ${fullscreenCamera.kode_kamera}`}
          className="fixed inset-0 z-[950] flex items-center justify-center bg-slate-950/90 p-3 backdrop-blur-md sm:p-6"
          onClick={() => setFullscreenSlotKey(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200/20 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-white/95 px-4 py-3 text-slate-900">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                      fullscreenCamera.kode_kamera === "CCTV-01"
                        ? "bg-sky-500 text-white"
                        : "bg-amber-400 text-slate-950"
                    }`}
                  >
                    {fullscreenCamera.kode_kamera}
                  </span>
                  <h3 className="truncate text-sm font-extrabold text-slate-900 sm:text-base">
                    {fullscreenCamera.nama}
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => bumpCameraReload(fullscreenCamera.slot_key)}
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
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
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-100"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>Atur Link</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenSlotKey(null)}
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-100"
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
                paused={!isActive}
                lazyLoad={false}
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

      {/* Modal "Atur Link Stream" (Clean White Glass) */}
      {configModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Atur Link Stream CCTV Bundaran HI"
          className="fixed inset-0 z-[960] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm sm:p-6"
          onClick={() => setConfigModalOpen(false)}
        >
          <form
            onSubmit={handleSaveConfig}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/95 text-slate-900 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5">
              <div>
                <div className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-sky-600" />
                  <h3 className="text-sm font-extrabold text-slate-900 sm:text-base">
                    Atur Link Stream — Kamera Bundaran HI ({drafts.length} Slot)
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Sumber utama terisi otomatis dari{" "}
                  <a
                    href={PANTAU_CCTV_JAKARTA_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-sky-600 underline underline-offset-2"
                  >
                    pantaucctv.com/?city=jakarta
                  </a>{" "}
                  (radius Bundaran HI / Jl. MH. Thamrin). Admin dapat mengubah
                  atau mengganti link kapan saja.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfigModalOpen(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup pengaturan stream"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="thin-scroll flex-1 space-y-2.5 overflow-y-auto bg-slate-50/70 p-4 sm:p-5">
              {drafts.map((slot, idx) => (
                <div
                  key={slot.slot_key}
                  className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-[10px] font-bold text-slate-400">
                        #{idx + 1}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          slot.kode_kamera === "CCTV-01"
                            ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200"
                            : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                        }`}
                      >
                        {slot.kode_kamera}
                      </span>
                      <span className="truncate text-xs font-bold text-slate-900">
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
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 focus:border-sky-500 focus:outline-none"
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
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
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
                        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {saveError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {saveError}
                </div>
              )}

              {saveSuccess && (
                <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                  <Check className="h-4 w-4" />
                  <span>Link stream berhasil disimpan ke Supabase!</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 sm:px-5">
              <span className="text-[11px] text-slate-500">
                Perubahan tersimpan di Supabase &amp; langsung menyinkronkan
                pemutaran di browser.
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfigModalOpen(false)}
                  className="btn-tactile cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50"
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
