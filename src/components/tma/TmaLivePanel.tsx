"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Droplets, Waves } from "lucide-react";
import { getSiagaBadgeStyles } from "@/lib/tmaUtils";
import type { TmaBanjir } from "@/types/database";

export type TmaRegionFilter = "all" | "jakarta" | "katulampa" | "tangerang";

export function getTmaRegionCategory(
  item: TmaBanjir
): Exclude<TmaRegionFilter, "all"> {
  const id = item.id.toLowerCase();
  const wilayah = item.wilayah.toLowerCase();
  const pintu = item.pintu_air.toLowerCase();
  const sungai = item.sungai.toLowerCase();

  if (
    id.includes("katulampa") ||
    wilayah.includes("bogor") ||
    pintu.includes("katulampa")
  ) {
    return "katulampa";
  }
  if (
    id.includes("tangerang") ||
    wilayah.includes("tangerang") ||
    sungai.includes("cisadane")
  ) {
    return "tangerang";
  }
  return "jakarta";
}

function formatWibShort(iso: string) {
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      }).format(new Date(iso)) + " WIB"
    );
  } catch {
    return iso;
  }
}

interface TmaLivePanelProps {
  tmaList: TmaBanjir[];
  compact?: boolean;
}

export default function TmaLivePanel({
  tmaList,
  compact = false,
}: TmaLivePanelProps) {
  const [regionFilter, setRegionFilter] = useState<TmaRegionFilter>("all");

  const counts = useMemo(() => {
    const c = { all: tmaList.length, jakarta: 0, katulampa: 0, tangerang: 0 };
    for (const item of tmaList) {
      c[getTmaRegionCategory(item)] += 1;
    }
    return c;
  }, [tmaList]);

  const sorted = useMemo(() => {
    const filtered =
      regionFilter === "all"
        ? tmaList
        : tmaList.filter((item) => getTmaRegionCategory(item) === regionFilter);

    return [...filtered].sort((a, b) => {
      const pA = getSiagaBadgeStyles(a.status_siaga).priority;
      const pB = getSiagaBadgeStyles(b.status_siaga).priority;
      if (pB !== pA) return pB - pA;
      return b.tinggi_cm - a.tinggi_cm;
    });
  }, [tmaList, regionFilter]);

  const filterTabs: { id: TmaRegionFilter; label: string; count: number }[] = [
    { id: "all", label: "Semua", count: counts.all },
    { id: "jakarta", label: "DKI Jakarta", count: counts.jakarta },
    { id: "katulampa", label: "Bendung Katulampa", count: counts.katulampa },
    { id: "tangerang", label: "Tangerang", count: counts.tangerang },
  ];

  return (
    <div className="space-y-3">
      {!compact && (
        <div
          role="tablist"
          aria-label="Filter Wilayah TMA"
          className="flex flex-wrap gap-1.5"
        >
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={regionFilter === tab.id}
              onClick={() => setRegionFilter(tab.id)}
              className={`btn-tactile cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                regionFilter === tab.id
                  ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
                  : "border-zinc-800 bg-[#0b0e14] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>
      )}

      {sorted.length === 0 ? (
        <div className="rounded-xl border border-zinc-800 bg-[#0b0e14] p-4 text-xs text-zinc-400">
          Belum ada data TMA untuk wilayah ini.
        </div>
      ) : (
        <div
          className={
            compact
              ? "space-y-2"
              : "grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
          }
        >
          {sorted.map((item) => {
            const styles = getSiagaBadgeStyles(item.status_siaga);
            const pct = Math.max(
              4,
              Math.min(
                100,
                Math.round((item.tinggi_cm / Math.max(1, item.batas_siaga1)) * 100)
              )
            );
            return (
              <div
                key={item.id}
                className="card-interactive rounded-xl border border-zinc-800 bg-[#0d1118] p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-100">
                      <Waves className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                      <span className="truncate">{item.pintu_air}</span>
                    </div>
                    {!compact && (
                      <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                        {item.sungai} • {item.wilayah}
                      </div>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold ${styles.badge}`}
                  >
                    {item.status_siaga}
                  </span>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1 font-mono text-sm font-bold text-zinc-100">
                    <Droplets className="h-3.5 w-3.5 text-sky-400" />
                    {item.tinggi_cm} cm
                  </span>
                  <span className="flex items-center gap-1 text-[11px] font-medium text-zinc-300">
                    {item.tren === "Naik" && (
                      <ArrowUp className="h-3.5 w-3.5 text-red-400" />
                    )}
                    {item.tren === "Turun" && (
                      <ArrowDown className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                    {item.tren === "Stabil" && (
                      <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
                    )}
                    {item.tren}
                  </span>
                </div>

                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${styles.bar}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {!compact && (
                  <div className="mt-2 flex items-center justify-between text-[10px] text-zinc-500">
                    <span>Siaga 1: {item.batas_siaga1} cm</span>
                    <span>{formatWibShort(item.updated_at)}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
