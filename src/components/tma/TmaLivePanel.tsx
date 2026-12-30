"use client";

import { memo, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Droplets, Minus, Waves } from "lucide-react";
import type { TmaBanjir } from "@/types/database";

const TMA_REGIONS = [
  "Semua",
  "DKI Jakarta",
  "Bendung Katulampa",
  "Tangerang",
] as const;

type TmaRegionFilter = (typeof TMA_REGIONS)[number];

function matchesRegion(tma: TmaBanjir, region: TmaRegionFilter): boolean {
  if (region === "Semua") return true;
  const wilayah = (tma.wilayah ?? "").toLowerCase();
  const pintu = (tma.pintu_air ?? "").toLowerCase();
  if (region === "DKI Jakarta") {
    return (
      wilayah.includes("jakarta") ||
      wilayah.includes("dki") ||
      (!wilayah.includes("katulampa") &&
        !pintu.includes("katulampa") &&
        !wilayah.includes("tangerang") &&
        !pintu.includes("cisadane"))
    );
  }
  if (region === "Bendung Katulampa") {
    return (
      wilayah.includes("katulampa") ||
      pintu.includes("katulampa") ||
      wilayah.includes("bogor")
    );
  }
  return (
    wilayah.includes("tangerang") ||
    pintu.includes("tangerang") ||
    pintu.includes("cisadane")
  );
}

function getSiagaBadgeStyle(status: string): string {
  const lower = status.toLowerCase();
  if (lower.includes("siaga 1") || lower.includes("awas")) {
    return "bg-rose-100 text-rose-800 ring-1 ring-rose-300";
  }
  if (lower.includes("siaga 2")) {
    return "bg-orange-100 text-orange-800 ring-1 ring-orange-300";
  }
  if (lower.includes("siaga 3") || lower.includes("waspada")) {
    return "bg-amber-100 text-amber-800 ring-1 ring-amber-300";
  }
  return "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200";
}

function formatWibTime(iso: string) {
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      }).format(new Date(iso)) + " WIB"
    );
  } catch {
    return iso;
  }
}

const TmaStationCard = memo(function TmaStationCard({ tma }: { tma: TmaBanjir }) {
  const tren = (tma.tren ?? "Stabil").toLowerCase();
  const isUp = tren.includes("naik");
  const isDown = tren.includes("turun");

  return (
    <article className="bento-card-v18 flex flex-col justify-between rounded-2xl p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-slate-900">
            {tma.pintu_air}
          </h3>
          <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500">
            {tma.wilayah}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${getSiagaBadgeStyle(
            tma.status_siaga
          )}`}
        >
          {tma.status_siaga}
        </span>
      </div>

      <div className="mt-4 flex items-end justify-between gap-2">
        <div className="flex items-baseline gap-1">
          <span className="text-2xl font-black tracking-tight tabular-nums text-slate-900">
            {tma.tinggi_cm}
          </span>
          <span className="text-xs font-bold text-slate-500">cm</span>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${
            isUp
              ? "bg-rose-50 text-rose-700"
              : isDown
                ? "bg-emerald-50 text-emerald-700"
                : "bg-slate-100 text-slate-600"
          }`}
        >
          {isUp ? (
            <ArrowUpRight className="h-3.5 w-3.5" />
          ) : isDown ? (
            <ArrowDownRight className="h-3.5 w-3.5" />
          ) : (
            <Minus className="h-3.5 w-3.5" />
          )}
          <span>{tma.tren || "Stabil"}</span>
        </span>
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[10.5px] font-medium text-slate-400">
        <span className="inline-flex items-center gap-1">
          <Droplets className="h-3 w-3 text-sky-500" />
          <span>Pemantauan TMA</span>
        </span>
        <span className="tabular-nums">{formatWibTime(tma.updated_at)}</span>
      </div>
    </article>
  );
});

export default function TmaLivePanel({ tmaList }: { tmaList: TmaBanjir[] }) {
  const [regionFilter, setRegionFilter] = useState<TmaRegionFilter>("Semua");

  const filteredList = useMemo(
    () => tmaList.filter((item) => matchesRegion(item, regionFilter)),
    [tmaList, regionFilter]
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/80">
            <Waves className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-slate-900">
              Pemantauan TMA Banjir Realtime
            </h2>
            <p className="text-xs font-medium text-slate-500">
              DKI Jakarta, Bendung Katulampa &amp; Tangerang — sinkron otomatis
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {TMA_REGIONS.map((region) => {
            const active = regionFilter === region;
            return (
              <button
                key={region}
                type="button"
                onClick={() => setRegionFilter(region)}
                className={`btn-tactile cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold ${
                  active
                    ? "bg-slate-900 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {region}
              </button>
            );
          })}
        </div>
      </div>

      {filteredList.length === 0 ? (
        <div className="bento-card-v18 rounded-2xl p-8 text-center text-xs font-medium text-slate-500">
          Belum ada data pos pantau TMA untuk wilayah {regionFilter}.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {filteredList.map((tma) => (
            <TmaStationCard key={tma.id} tma={tma} />
          ))}
        </div>
      )}
    </section>
  );
}
