"use client";

import Link from "next/link";
import { memo, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Activity,
  CheckCircle2,
  Eye,
  Lock,
  MapPin,
  Navigation,
  Plus,
  Radar,
  Radio,
  ShieldAlert,
  UserPlus,
  Users,
  Waves,
} from "lucide-react";
import { useAdminData } from "@/components/admin/AdminContext";
import AnimatedNumber from "@/components/common/AnimatedNumber";
import ModalShell from "@/components/common/ModalShell";
import {
  isOfficerGpsLive,
  isOfficerSessionActive,
} from "@/components/maps/officerIcon";
import TmaLivePanel from "@/components/tma/TmaLivePanel";
import type { OfficerTrackingState, TmaBanjir } from "@/types/database";

function getHighestTmaSeverity(tmaList: TmaBanjir[]): {
  label: string;
  tone: "normal" | "waspada" | "bahaya";
} {
  let highest = 4;
  let label = "Normal";
  for (const tma of tmaList) {
    const s = tma.status_siaga.toLowerCase();
    if (s.includes("siaga 1") || s.includes("awas")) {
      return { label: "Siaga 1", tone: "bahaya" };
    }
    if ((s.includes("siaga 2") || s.includes("siaga ii")) && highest > 2) {
      highest = 2;
      label = "Siaga 2";
    } else if (
      (s.includes("siaga 3") || s.includes("waspada")) &&
      highest > 3
    ) {
      highest = 3;
      label = "Siaga 3";
    }
  }
  return {
    label,
    tone: highest <= 2 ? "bahaya" : highest === 3 ? "waspada" : "normal",
  };
}

function formatWibTime(iso: string | null | undefined) {
  if (!iso) return "-";
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZone: "Asia/Jakarta",
      }).format(new Date(iso)) + " WIB"
    );
  } catch {
    return iso;
  }
}

interface KpiCardProps {
  title: string;
  value: number;
  subtitle: string;
  icon: typeof Users;
  accentClass: string;
  badgeText?: string;
}

const KpiBentoCard = memo(function KpiBentoCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accentClass,
  badgeText,
}: KpiCardProps) {
  return (
    <div className="bento-card-v18 rounded-2xl p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {title}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-black tracking-tight tabular-nums text-slate-900">
              <AnimatedNumber value={value} />
            </span>
            {badgeText && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-700">
                {badgeText}
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-xs font-medium text-slate-500">
            {subtitle}
          </p>
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${accentClass}`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
});

interface OfficerRowProps {
  officer: OfficerTrackingState;
  nowMs: number;
  isRequesting: boolean;
  onRequestLocation: (id: string) => void;
}

const OfficerRowCard = memo(function OfficerRowCard({
  officer,
  nowMs,
  isRequesting,
  onRequestLocation,
}: OfficerRowProps) {
  const { profile, latestLocation } = officer;
  const gpsLive = isOfficerGpsLive(latestLocation?.updated_at, nowMs);
  const isStandby = !gpsLive;
  const statusLabel = gpsLive ? "GPS Live" : "Standby / HP Terkunci";

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 transition-colors hover:border-slate-300 hover:bg-white sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl text-xs font-black ${
            profile.unit_tim === "TRC Ranger"
              ? "bg-sky-50 text-sky-700 ring-1 ring-sky-300"
              : gpsLive
                ? "bg-emerald-100 text-emerald-700 ring-1 ring-emerald-300"
                : "bg-amber-100 text-amber-700 ring-1 ring-amber-300"
          }`}
        >
          {profile.unit_tim === "TRC Ranger" ? (
            <img
              src="/images/trc-ranger-motor.png"
              alt="TRC Ranger"
              className="h-7 w-9 object-contain"
            />
          ) : profile.unit_tim === "TRC" ? (
            "TRC"
          ) : (
            "AMB"
          )}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-sm font-bold text-slate-900">
              {profile.nama_lengkap}
            </span>
            {profile.unit_tim === "TRC Ranger" && (
              <span className="inline-flex items-center rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800 ring-1 ring-sky-300">
                TRC Ranger
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                gpsLive
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
              }`}
            >
              {isStandby ? (
                <Lock className="h-2.5 w-2.5" />
              ) : (
                <Radio className="h-2.5 w-2.5" />
              )}
              <span>{statusLabel}</span>
            </span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500">
            <span>Unit {profile.unit_tim}</span>
            <span>•</span>
            <span className="tabular-nums">
              {Math.round(latestLocation?.kecepatan_kmh ?? 0)} km/jam
            </span>
            <span>•</span>
            <span className="tabular-nums">
              Update {formatWibTime(latestLocation?.updated_at ?? profile.last_seen)}
            </span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          disabled={isRequesting}
          onClick={() => onRequestLocation(profile.id)}
          className="btn-tactile inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50"
        >
          <Navigation className="h-3.5 w-3.5 text-sky-600" />
          <span>{isRequesting ? "Meminta..." : "Cek Lokasi"}</span>
        </button>
        <Link
          href={`/admin/peta?focus=${profile.id}`}
          className="btn-tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-slate-800"
        >
          <MapPin className="h-3.5 w-3.5" />
          <span>Lihat di Peta</span>
        </Link>
      </div>
    </div>
  );
});

export default function DashboardAllBento() {
  const {
    officers,
    onlineOfficers,
    radarZones,
    tmaList,
    kegiatanPlotingList,
    titikRujukan,
    nowMs,
    lastRefreshedAt,
    requestingLocId,
    requestOfficerLocation,
    createOfficerAccount,
  } = useAdminData();

  const heroParallaxRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newNama, setNewNama] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newUnit, setNewUnit] = useState<"Ambulans" | "TRC" | "TRC Ranger">(
    "Ambulans"
  );
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);

  // Desktop-only lightweight GPU Parallax on Command Banner (<768px & reduced-motion automatically disabled)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const isDesktop = window.matchMedia("(min-width: 768px)").matches;
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (!isDesktop || reducedMotion) return;

    const scrollParent = heroParallaxRef.current?.closest("main");
    const target: EventTarget = scrollParent ?? window;
    let rafId = 0;

    const updateParallax = () => {
      rafId = 0;
      const el = heroParallaxRef.current;
      if (!el) return;
      const scrollY = scrollParent
        ? (scrollParent as HTMLElement).scrollTop
        : window.scrollY;
      const shift = Math.min(24, Math.max(0, scrollY * 0.14));
      el.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
    };

    const onScroll = () => {
      if (rafId === 0) {
        rafId = requestAnimationFrame(updateParallax);
      }
    };

    target.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      target.removeEventListener("scroll", onScroll);
      if (rafId !== 0) cancelAnimationFrame(rafId);
    };
  }, []);

  const liveGpsCount = useMemo(
    () =>
      onlineOfficers.filter((o) =>
        isOfficerGpsLive(o.latestLocation?.updated_at, nowMs)
      ).length,
    [onlineOfficers, nowMs]
  );

  const publishedRadarCount = useMemo(
    () => radarZones.filter((z) => z.is_published_to_petugas).length,
    [radarZones]
  );

  const publishedKegiatanCount = useMemo(
    () => kegiatanPlotingList.filter((k) => k.is_published_to_petugas).length,
    [kegiatanPlotingList]
  );

  const highestTma = useMemo(() => getHighestTmaSeverity(tmaList), [tmaList]);

  const filteredOnlineOfficers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const active = officers.filter(({ profile, latestLocation }) =>
      isOfficerSessionActive(
        profile.is_online,
        profile.last_seen,
        latestLocation?.updated_at,
        nowMs
      )
    );
    if (!q) return active;
    return active.filter(
      ({ profile }) =>
        profile.nama_lengkap.toLowerCase().includes(q) ||
        profile.unit_tim.toLowerCase().includes(q)
    );
  }, [officers, nowMs, searchQuery]);

  const handleCreateOfficer = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    setCreateSuccess(null);
    const res = await createOfficerAccount({
      nama: newNama,
      email: newEmail,
      password: newPassword,
      unit: newUnit,
    });
    setCreating(false);
    if (res.error) {
      setCreateError(res.error);
      return;
    }
    setCreateSuccess(`Akun petugas ${newNama} berhasil didaftarkan.`);
    setNewNama("");
    setNewEmail("");
    setNewPassword("");
  };

  return (
    <div className="w-full space-y-6 px-4 py-5 sm:px-6 lg:px-8">
      {/* Command Hero Banner with Desktop GPU Parallax */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-gradient-to-br from-white via-sky-50/70 to-emerald-50/60 p-5 shadow-sm sm:p-6">
        <div
          ref={heroParallaxRef}
          aria-hidden="true"
          className="parallax-gpu pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-gradient-to-br from-sky-200/45 to-teal-200/30"
        />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-sky-700 ring-1 ring-sky-200">
              <Activity className="h-3.5 w-3.5" />
              <span>SiagaGIS Command Center • PK3D DKI Jakarta</span>
            </div>
            <h1 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
              Ringkasan Kesiapsiagaan &amp; Operasi Lapangan
            </h1>
            <p className="max-w-2xl text-xs font-medium leading-relaxed text-slate-600 sm:text-sm">
              Pantau pergerakan unit ambulans/TRC real-time, status tinggi muka
              air Jabodetabek, serta kontrol visibilitas Radar &amp; Plotingan
              Krisis Kesehatan sebelum tampil ke petugas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setCreateSuccess(null);
                setCreateModalOpen(true);
              }}
              className="btn-tactile inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 shadow-xs hover:bg-slate-50"
            >
              <UserPlus className="h-4 w-4 text-sky-600" />
              <span>Tambah Petugas</span>
            </button>
            <Link
              href="/admin/peta"
              className="btn-tactile inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-sky-600/20 hover:from-sky-500 hover:to-teal-500"
            >
              <MapPin className="h-4 w-4" />
              <span>Buka Peta Esri GIS</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 4 KPI Bento Cards */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiBentoCard
          title="Petugas Online / GPS Live"
          value={onlineOfficers.length}
          subtitle={`${liveGpsCount} unit mengirim GPS aktif saat ini`}
          icon={Users}
          accentClass="bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200"
          badgeText={`${liveGpsCount} Live`}
        />
        <KpiBentoCard
          title="Zona Radar Risiko"
          value={radarZones.length}
          subtitle={`${publishedRadarCount} aktif tampil di akun Petugas`}
          icon={Radar}
          accentClass="bg-amber-50 text-amber-600 ring-1 ring-amber-200"
          badgeText={`${publishedRadarCount} Live`}
        />
        <KpiBentoCard
          title="Plotingan & Krisis"
          value={kegiatanPlotingList.length}
          subtitle={`${publishedKegiatanCount} dipublikasikan ke lapangan`}
          icon={ShieldAlert}
          accentClass="bg-sky-50 text-sky-600 ring-1 ring-sky-200"
          badgeText={`${titikRujukan.length} Faskes`}
        />
        <div className="bento-card-v18 rounded-2xl p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Status TMA Tertinggi
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span
                  className={`rounded-xl px-3 py-1 text-lg font-black tracking-tight ${
                    highestTma.tone === "bahaya"
                      ? "bg-rose-100 text-rose-800"
                      : highestTma.tone === "waspada"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {highestTma.label}
                </span>
              </div>
              <p className="mt-1.5 text-xs font-medium tabular-nums text-slate-500">
                {tmaList.length} Pos Pantau • Update{" "}
                {formatWibTime(lastRefreshedAt)}
              </p>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600 ring-1 ring-teal-200">
              <Waves className="h-5 w-5" />
            </div>
          </div>
        </div>
      </section>

      {/* TMA Banjir Realtime Panel */}
      <TmaLivePanel tmaList={tmaList} />

      {/* Active Field Officers & Publish Overview Bento */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="bento-card-v18 rounded-2xl p-4 sm:p-5 xl:col-span-2">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-slate-900">
                Unit Petugas Aktif di Lapangan
              </h2>
              <p className="text-xs font-medium text-slate-500">
                Menampilkan petugas yang sedang login / siaga ({filteredOnlineOfficers.length} unit)
              </p>
            </div>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama petugas / unit..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none sm:w-64"
            />
          </div>

          {filteredOnlineOfficers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center text-xs font-medium text-slate-500">
              Belum ada unit petugas yang sedang online saat ini.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredOnlineOfficers.map((officer) => (
                <OfficerRowCard
                  key={officer.profile.id}
                  officer={officer}
                  nowMs={nowMs}
                  isRequesting={requestingLocId === officer.profile.id}
                  onRequestLocation={(id) => void requestOfficerLocation(id)}
                />
              ))}
            </div>
          )}
        </div>

        <div className="bento-card-v18 flex flex-col justify-between rounded-2xl p-4 sm:p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold tracking-tight text-slate-900">
                Ringkasan Publikasi Petugas
              </h2>
              <Eye className="h-4.5 w-4.5 text-sky-600" />
            </div>
            <p className="text-xs font-medium leading-relaxed text-slate-500">
              Kontrol langsung apa yang muncul di Peta Petugas Web dan APK
              Android Native. Item baru berstatus <b>Draft Admin</b> hingga Anda
              aktifkan.
            </p>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs">
                <span className="font-semibold text-slate-700">
                  Radar 3 Cincin Live
                </span>
                <span className="font-mono font-extrabold tabular-nums text-emerald-700">
                  {publishedRadarCount} / {radarZones.length}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs">
                <span className="font-semibold text-slate-700">
                  Ploting &amp; Krisis Live
                </span>
                <span className="font-mono font-extrabold tabular-nums text-sky-700">
                  {publishedKegiatanCount} / {kegiatanPlotingList.length}
                </span>
              </div>
            </div>
          </div>

          <Link
            href="/admin/peta"
            className="btn-tactile mt-5 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-bold text-sky-700 hover:bg-sky-100"
          >
            <Plus className="h-4 w-4" />
            <span>Kelola Radar &amp; Plotingan di Peta</span>
          </Link>
        </div>
      </section>

      {/* Quick Create Officer Modal (Clean White variant) */}
      <ModalShell
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Daftarkan Akun Petugas Baru"
        subtitle="Petugas yang dibuat akan langsung bisa login di Web dan APK Android SiagaGIS."
        variant="light"
      >
        <form onSubmit={handleCreateOfficer} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-bold text-slate-700">
              Nama Lengkap *
            </label>
            <input
              type="text"
              required
              value={newNama}
              onChange={(e) => setNewNama(e.target.value)}
              placeholder="Contoh: Tim Ambulans Jakpus 01"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-700">
              Unit Tim *
            </label>
            <select
              value={newUnit}
              onChange={(e) =>
                setNewUnit(
                  e.target.value as "Ambulans" | "TRC" | "TRC Ranger"
                )
              }
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-900 focus:border-sky-500 focus:outline-none"
            >
              <option value="Ambulans">Ambulans PK3D</option>
              <option value="TRC">TRC / Reaksi Cepat</option>
              <option value="TRC Ranger">
                TRC Ranger (Motor Reaksi Cepat)
              </option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-700">Email *</label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="petugas@pk3d.jakarta.go.id"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-700">
              Password *
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {createError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-medium text-rose-700">
              {createError}
            </div>
          )}
          {createSuccess && (
            <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{createSuccess}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateModalOpen(false)}
              className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 font-bold text-slate-600 hover:bg-slate-100"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={creating}
              className="cursor-pointer rounded-xl bg-sky-600 px-4 py-2 font-bold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {creating ? "Menyimpan..." : "Simpan Akun"}
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
