"use client";

import type { KegiatanPloting, PlotingItem } from "@/types/database";

interface PlotingSummaryCardProps {
  kegiatan: KegiatanPloting;
  items: PlotingItem[];
  variant?: "panel" | "briefing";
}

export default function PlotingSummaryCard({
  kegiatan,
  items,
  variant = "panel",
}: PlotingSummaryCardProps) {
  const pk3dCount = items.filter((i) => i.tipe === "ambulans_pk3d").length;
  const dinkesCount = items.filter((i) => i.tipe === "ambulans_dinkes").length;
  const pmiCount = items.filter((i) => i.tipe === "mobil_pmi").length;
  const totalUnit = pk3dCount + dinkesCount + pmiCount;
  const tendaCount = items.filter((i) => i.tipe === "tenda").length;
  const labelCount = items.filter((i) => i.tipe === "label_lokasi").length;
  const stageCount = items.filter((i) => i.tipe === "stage").length;
  const vipCount = items.filter((i) => i.tipe === "vip").length;

  const isBriefing = variant === "briefing";
  const isKrisis = kegiatan.kategori === "krisis_kesehatan";
  const isPublished = Boolean(kegiatan.is_published_to_petugas);

  return (
    <div
      className={`rounded-xl border-2 border-dashed ${
        isKrisis ? "border-rose-500" : "border-teal-500"
      } bg-white text-slate-900 shadow-lg ${isBriefing ? "p-4" : "p-3.5"}`}
    >
      <div
        className={`border-b-2 pb-2 text-center ${
          isKrisis ? "border-rose-500/80" : "border-teal-500/80"
        }`}
      >
        <div className="text-[10px] font-bold uppercase tracking-widest text-teal-700">
          PK3D Dinkes DKI Jakarta
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
          <span
            className={`rounded-full px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wide ${
              isKrisis
                ? "bg-rose-100 text-rose-700 ring-1 ring-rose-300"
                : "bg-teal-100 text-teal-800 ring-1 ring-teal-300"
            }`}
          >
            {isKrisis ? "Plotingan Krisis Kesehatan" : "Ploting Kegiatan"}
          </span>
          {!isBriefing && (
            <span
              className={`rounded-full px-2 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wide ${
                isPublished
                  ? "bg-emerald-100 text-emerald-700 ring-1 ring-emerald-300"
                  : "bg-amber-100 text-amber-800 ring-1 ring-amber-300"
              }`}
            >
              {isPublished ? "Live di Petugas" : "Draft Admin"}
            </span>
          )}
        </div>
        <h3
          className={`mt-1 font-black uppercase tracking-wide text-slate-900 ${
            isBriefing ? "text-base" : "text-sm"
          }`}
        >
          PLOTING {kegiatan.nama_kegiatan}
        </h3>
        {kegiatan.keterangan && (
          <p className="mt-0.5 text-[11px] font-medium text-slate-600">
            {kegiatan.keterangan}
          </p>
        )}
      </div>

      <div className="mt-3 space-y-2.5">
        <div className="flex items-center justify-between gap-3 rounded-lg bg-sky-50/90 px-2.5 py-2 ring-1 ring-sky-200/80">
          <div className="flex items-center gap-2.5">
            <img
              src="/images/ploting/ambulans-pk3d.png"
              alt="Ambulans PK3D"
              className="h-auto w-14 shrink-0 object-contain drop-shadow-sm"
            />
            <span className="text-xs font-extrabold tracking-wide text-sky-900">
              PK3D
            </span>
          </div>
          <span className="font-mono text-base font-black text-sky-700">
            : {pk3dCount}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg bg-emerald-50/90 px-2.5 py-2 ring-1 ring-emerald-200/80">
          <div className="flex items-center gap-2.5">
            <img
              src="/images/ploting/ambulans-dinkes.svg"
              alt="Ambulans Dinkes"
              className="h-8 w-12 shrink-0 object-contain"
            />
            <span className="text-xs font-extrabold tracking-wide text-emerald-900">
              DINKES
            </span>
          </div>
          <span className="font-mono text-base font-black text-emerald-700">
            : {dinkesCount}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg bg-rose-50/90 px-2.5 py-2 ring-1 ring-rose-200/80">
          <div className="flex items-center gap-2.5">
            <img
              src="/images/ploting/mobil-pmi.svg"
              alt="Mobil PMI"
              className="h-8 w-12 shrink-0 object-contain"
            />
            <span className="text-xs font-extrabold tracking-wide text-rose-900">
              PMI
            </span>
          </div>
          <span className="font-mono text-base font-black text-rose-700">
            : {pmiCount}
          </span>
        </div>

        <div className="flex items-center justify-between rounded-lg border-y-2 border-teal-500/80 bg-teal-50 px-3 py-2">
          <span className="text-xs font-black uppercase tracking-wider text-teal-900">
            TOTAL
          </span>
          <span className="font-mono text-sm font-black uppercase text-teal-800">
            {totalUnit} UNIT
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg bg-sky-50/70 px-2.5 py-2 ring-1 ring-slate-200">
          <div className="flex items-center gap-2.5">
            <img
              src="/images/ploting/tenda-medis.svg"
              alt="Tenda Medis"
              className="h-9 w-9 shrink-0 object-contain"
            />
            <span className="text-xs font-black uppercase tracking-wide text-slate-800">
              {tendaCount} TENDA MEDIS
            </span>
          </div>
          <span className="rounded-md bg-sky-600 px-2 py-0.5 font-mono text-xs font-black text-white">
            {tendaCount}
          </span>
        </div>
      </div>

      {(labelCount > 0 || stageCount > 0 || vipCount > 0) && (
        <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-200 pt-2">
          {stageCount > 0 && (
            <span className="rounded border border-red-400 bg-white px-2 py-0.5 text-[10px] font-extrabold text-red-700">
              {stageCount} STAGE
            </span>
          )}
          {vipCount > 0 && (
            <span className="rounded border border-amber-500 bg-yellow-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-950">
              {vipCount} AREA VIP
            </span>
          )}
          {labelCount > 0 && (
            <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-extrabold text-white">
              {labelCount} LABEL LOKASI
            </span>
          )}
        </div>
      )}
    </div>
  );
}
