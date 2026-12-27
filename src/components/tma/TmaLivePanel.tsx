"use client";

import { ArrowDown, ArrowRight, ArrowUp, Droplets, Waves } from "lucide-react";
import { getSiagaBadgeStyles } from "@/lib/tmaUtils";
import type { TmaBanjir } from "@/types/database";

interface TmaLivePanelProps {
  tmaList: TmaBanjir[];
  compact?: boolean;
}

export default function TmaLivePanel({
  tmaList,
  compact = false,
}: TmaLivePanelProps) {
  const sorted = [...tmaList].sort((a, b) => {
    const pA = getSiagaBadgeStyles(a.status_siaga).priority;
    const pB = getSiagaBadgeStyles(b.status_siaga).priority;
    if (pB !== pA) return pB - pA;
    return b.tinggi_cm - a.tinggi_cm;
  });

  if (sorted.length === 0) {
    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 text-xs text-zinc-400">
        Belum ada data TMA pintu air.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {sorted.map((item) => {
        const styles = getSiagaBadgeStyles(item.status_siaga);
        const pct = Math.min(
          100,
          Math.round((item.tinggi_cm / Math.max(1, item.batas_siaga1)) * 100)
        );
        return (
          <div
            key={item.id}
            className="rounded-xl border border-zinc-800/90 bg-zinc-900/65 p-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
                  <Waves className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                  <span className="truncate">{item.pintu_air}</span>
                </div>
                {!compact && (
                  <div className="mt-0.5 text-[11px] text-zinc-400">
                    {item.sungai} • {item.wilayah}
                  </div>
                )}
              </div>
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${styles.badge}`}
              >
                {item.status_siaga}
              </span>
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1 font-mono font-semibold text-zinc-200">
                <Droplets className="h-3 w-3 text-sky-400" />
                {item.tinggi_cm} cm
              </span>
              <span className="flex items-center gap-1 text-zinc-400">
                {item.tren === "Naik" && (
                  <ArrowUp className="h-3 w-3 text-red-400" />
                )}
                {item.tren === "Turun" && (
                  <ArrowDown className="h-3 w-3 text-emerald-400" />
                )}
                {item.tren === "Stabil" && (
                  <ArrowRight className="h-3 w-3 text-zinc-400" />
                )}
                {item.tren}
              </span>
            </div>

            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
              <div
                className={`h-full rounded-full transition-all ${styles.bar}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
