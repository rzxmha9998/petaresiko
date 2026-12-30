"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Download, Loader2, X } from "lucide-react";
import {
  fetchRoadDistancesBatch,
  formatEvacuationDistanceKm,
  getTopHospitalsHaversine,
  type EvacuationHospitalEntry,
} from "@/lib/geo/evacuationGeometry";
import type { JalurEvakuasi, TitikRujukan } from "@/types/database";

interface EvacuationInfographicOverlayProps {
  title: string;
  jalurList: JalurEvakuasi[];
  titikRujukan: TitikRujukan[];
  arrowScreenPoints: Record<string, { x: number; y: number }>;
  containerRef: RefObject<HTMLDivElement | null>;
  exporting: boolean;
  exportError: string | null;
  onClearExportError: () => void;
  onExportPng: () => void;
  onExit: () => void;
  onSelectHospital: (jalur: JalurEvakuasi, hospital: TitikRujukan) => void;
}

export default function EvacuationInfographicOverlay({
  title,
  jalurList,
  titikRujukan,
  arrowScreenPoints,
  containerRef,
  exporting,
  exportError,
  onClearExportError,
  onExportPng,
  onExit,
  onSelectHospital,
}: EvacuationInfographicOverlayProps) {
  const [roadCache, setRoadCache] = useState<
    Record<string, EvacuationHospitalEntry[]>
  >({});
  const [connectorLines, setConnectorLines] = useState<
    Array<{
      id: string;
      x1: number;
      y1: number;
      elbowX: number;
      x2: number;
      y2: number;
    }>
  >([]);

  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const leftJalur = useMemo(
    () => jalurList.filter((j) => j.posisi_kartu === "kiri"),
    [jalurList]
  );
  const rightJalur = useMemo(
    () => jalurList.filter((j) => j.posisi_kartu === "kanan"),
    [jalurList]
  );

  // Instant Haversine baseline + async OSRM road distance enrichment per arrow endpoint
  useEffect(() => {
    let cancelled = false;
    if (jalurList.length === 0 || titikRujukan.length === 0) return;

    const loadAll = async () => {
      await Promise.all(
        jalurList.map(async (j) => {
          const results = await fetchRoadDistancesBatch(
            j.end_lat,
            j.end_lng,
            titikRujukan,
            7
          );
          if (!cancelled) {
            setRoadCache((prev) => ({ ...prev, [j.id]: results }));
          }
        })
      );
    };
    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [jalurList, titikRujukan]);

  // Compute red SVG elbow lines from card inner border to projected arrow center on map
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const rootRect = root.getBoundingClientRect();

    const nextLines: Array<{
      id: string;
      x1: number;
      y1: number;
      elbowX: number;
      x2: number;
      y2: number;
    }> = [];

    for (const j of jalurList) {
      const cardEl = cardRefs.current.get(j.id);
      const pt = arrowScreenPoints[j.id];
      if (!cardEl || !pt) continue;

      const cRect = cardEl.getBoundingClientRect();
      const x1 =
        j.posisi_kartu === "kiri"
          ? cRect.right - rootRect.left
          : cRect.left - rootRect.left;
      const y1 = cRect.top - rootRect.top + cRect.height / 2;
      const x2 = pt.x;
      const y2 = pt.y;

      // Orthogonal elbow point near the arrow X so line looks clean like infographic reference
      const elbowX =
        j.posisi_kartu === "kiri"
          ? Math.max(x1 + 12, x2)
          : Math.min(x1 - 12, x2);

      nextLines.push({ id: j.id, x1, y1, elbowX, x2, y2 });
    }

    setConnectorLines(nextLines);
  }, [jalurList, arrowScreenPoints, containerRef, roadCache]);

  const renderCard = (jalur: JalurEvakuasi) => {
    const hospitals =
      roadCache[jalur.id] ??
      getTopHospitalsHaversine(jalur.end_lat, jalur.end_lng, titikRujukan, 7);

    return (
      <div
        key={jalur.id}
        ref={(el) => {
          if (el) cardRefs.current.set(jalur.id, el);
          else cardRefs.current.delete(jalur.id);
        }}
        className="pointer-events-auto w-full rounded-2xl border-[3px] border-red-600 bg-white px-3.5 py-2.5 text-slate-900 shadow-xl"
      >
        <div className="text-center leading-tight">
          <div className="text-[11px] font-black uppercase tracking-wide text-slate-950">
            JALUR EVAKUASI MELEWATI
          </div>
          <div className="mt-0.5 text-xs font-black uppercase tracking-wide text-red-700">
            {jalur.nama_jalur}
          </div>
          {jalur.catatan && (
            <div className="mt-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
              {jalur.catatan}
            </div>
          )}
          <div className="mt-1.5 border-b border-slate-200 pb-1 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-800">
            RUMAH SAKIT TERDEKAT
          </div>
        </div>

        <ol className="mt-1.5 space-y-0.5 text-[10.5px] leading-snug text-slate-900">
          {hospitals.length === 0 ? (
            <li className="py-1 text-center text-slate-500">
              Data RS belum tersedia
            </li>
          ) : (
            hospitals.map((entry, idx) => (
              <li key={entry.hospital.id}>
                <button
                  type="button"
                  onClick={() => onSelectHospital(jalur, entry.hospital)}
                  className="flex w-full cursor-pointer items-baseline justify-between gap-1.5 rounded px-1 py-0.5 text-left font-bold transition hover:bg-red-50 hover:text-red-700"
                  title="Klik untuk tampilkan rute jalan raya ke RS ini"
                >
                  <span className="truncate uppercase">
                    {idx + 1}. {entry.hospital.nama}
                  </span>
                  <span className="shrink-0 font-mono text-[10.5px] font-extrabold text-red-700">
                    : {formatEvacuationDistanceKm(entry.distanceMeters)}
                  </span>
                </button>
              </li>
            ))
          )}
        </ol>
      </div>
    );
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-[455] overflow-hidden">
      {/* SVG Red Elbow Connector Lines between Cards & Map Arrows */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block"
      >
        {connectorLines.map((line) => (
          <g key={line.id}>
            <polyline
              points={`${line.x1},${line.y1} ${line.elbowX},${line.y1} ${line.x2},${line.y2}`}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.7"
            />
            <polyline
              points={`${line.x1},${line.y1} ${line.elbowX},${line.y1} ${line.x2},${line.y2}`}
              fill="none"
              stroke="#DC2626"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx={line.x2}
              cy={line.y2}
              r="4.5"
              fill="#DC2626"
              stroke="#FFFFFF"
              strokeWidth="1.5"
            />
            <circle cx={line.x1} cy={line.y1} r="3.5" fill="#DC2626" />
          </g>
        ))}
      </svg>

      {/* Top Center Green Title Banner */}
      <div className="absolute left-1/2 top-3 z-20 -translate-x-1/2 px-3">
        <div className="rounded-xl border-2 border-white/90 bg-emerald-800 px-5 py-1.5 text-center text-xs font-black uppercase tracking-wider text-white shadow-xl sm:text-sm">
          {title}
        </div>
      </div>

      {/* Non-exported Control Buttons (Top Right) */}
      <div className="no-export no-print pointer-events-auto absolute right-3 top-3 z-30 flex items-center gap-2 rounded-xl border border-zinc-700/90 bg-[#0d1118]/95 p-1.5 shadow-xl">
        <button
          type="button"
          disabled={exporting}
          onClick={onExportPng}
          className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-60"
        >
          {exporting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Download className="h-3.5 w-3.5" />
          )}
          <span>{exporting ? "Menyimpan..." : "Simpan Gambar (PNG)"}</span>
        </button>
        <button
          type="button"
          onClick={onExit}
          className="btn-tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
        >
          <X className="h-3.5 w-3.5" />
          <span>Keluar Mode Evakuasi</span>
        </button>
      </div>

      {exportError && (
        <div className="no-export no-print pointer-events-auto absolute right-3 top-14 z-30 flex max-w-xs items-center gap-2 rounded-xl border border-red-500/50 bg-[#0d1118]/95 px-3 py-2 text-[11px] text-red-200 shadow-xl">
          <span>{exportError}</span>
          <button
            type="button"
            onClick={onClearExportError}
            className="shrink-0 cursor-pointer text-zinc-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Left Column Cards (posisi_kartu = 'kiri') */}
      {leftJalur.length > 0 && (
        <div className="thin-scroll pointer-events-none absolute bottom-4 left-3 top-16 z-10 flex w-[250px] flex-col justify-evenly gap-3 overflow-y-auto pr-1 sm:w-[270px]">
          {leftJalur.map((jalur) => renderCard(jalur))}
        </div>
      )}

      {/* Right Column Cards (posisi_kartu = 'kanan') */}
      {rightJalur.length > 0 && (
        <div className="thin-scroll pointer-events-none absolute bottom-4 right-3 top-16 z-10 flex w-[250px] flex-col justify-evenly gap-3 overflow-y-auto pl-1 sm:w-[270px]">
          {rightJalur.map((jalur) => renderCard(jalur))}
        </div>
      )}

      {jalurList.length === 0 && (
        <div className="no-export pointer-events-auto absolute left-1/2 top-20 -translate-x-1/2 rounded-xl border border-red-500/40 bg-[#0d1118]/95 px-4 py-3 text-center text-xs text-zinc-200 shadow-xl">
          Belum ada jalur evakuasi. Keluar dari Mode Evakuasi lalu klik{" "}
          <b className="text-rose-400">+ Panah Evakuasi</b> untuk menambah jalur.
        </div>
      )}
    </div>
  );
}
