"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  Crosshair,
  Gauge,
  Globe,
  Layers,
  LocateFixed,
  LogOut,
  MapPin,
  Plus,
  Radar,
  Radio,
  Route,
  Search,
  Trash2,
  UserPlus,
  Users,
  Waves,
  X,
} from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import type {
  DraftRadarState,
  MapFlyTarget,
} from "@/components/maps/AdminRiskMap";
import { BASEMAPS, type BasemapId } from "@/components/maps/basemaps";
import TmaLivePanel from "@/components/tma/TmaLivePanel";
import {
  JAKARTA_CENTER,
  JAKARTA_DEFAULT_ZOOM,
} from "@/data/jakartaRiskZones";
import { createClient } from "@/lib/supabase/client";
import type {
  LokasiPetugas,
  OfficerTrackingState,
  Profile,
  RiskLevel,
  TmaBanjir,
  ZonaRisiko,
} from "@/types/database";

const AdminRiskMap = dynamic(
  () => import("@/components/maps/AdminRiskMap"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-zinc-900 text-sm text-zinc-400">
        Memuat Peta Resiko PK3D DKI Jakarta...
      </div>
    ),
  }
);

interface AdminDashboardClientProps {
  adminProfile: Profile;
  initialOfficers: OfficerTrackingState[];
  initialRadarZones: ZonaRisiko[];
  initialTmaList: TmaBanjir[];
}

function formatWibShort(iso: string) {
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "2-digit",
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

export default function AdminDashboardClient({
  adminProfile,
  initialOfficers,
  initialRadarZones,
  initialTmaList,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const supabaseRef = useRef(createClient());

  const [officers, setOfficers] =
    useState<OfficerTrackingState[]>(initialOfficers);
  const [radarZones, setRadarZones] =
    useState<ZonaRisiko[]>(initialRadarZones);
  const [tmaList, setTmaList] = useState<TmaBanjir[]>(initialTmaList);

  const [activeTab, setActiveTab] = useState<"petugas" | "radar" | "tma">(
    "petugas"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [unitFilter, setUnitFilter] = useState<"ALL" | "Ambulans" | "TRC">(
    "ALL"
  );

  const [basemap, setBasemap] = useState<BasemapId>("dark");
  const [showRiskLayer, setShowRiskLayer] = useState(true);
  const [showRadarLayer, setShowRadarLayer] = useState(true);

  const [selectedOfficerId, setSelectedOfficerId] = useState<string | null>(
    null
  );
  const [routeOfficerId, setRouteOfficerId] = useState<string | null>(null);
  const [routePoints, setRoutePoints] = useState<LokasiPetugas[]>([]);
  const [flyTarget, setFlyTarget] = useState<MapFlyTarget | null>(null);

  const [isPickingRadar, setIsPickingRadar] = useState(false);
  const [radarForm, setRadarForm] = useState({
    namaZona: "",
    wilayah: "DKI Jakarta",
    jenisRisiko: "Banjir",
    tingkatRisiko: "Tinggi" as RiskLevel,
    radiusMeter: 1000,
    innerRadiusMeter: 0,
    fillOpacity: 0.3,
    deskripsi: "",
    latitude: null as number | null,
    longitude: null as number | null,
  });

  const [showCreateOfficer, setShowCreateOfficer] = useState(false);
  const [newOfficer, setNewOfficer] = useState({
    nama: "",
    email: "",
    password: "",
    unit: "Ambulans" as "Ambulans" | "TRC",
  });
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [requestingLocId, setRequestingLocId] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<
    "connecting" | "connected" | "error"
  >("connecting");

  const refreshAll = useCallback(async () => {
    const supabase = supabaseRef.current;
    const [{ data: profs }, { data: locs }] = await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .eq("role", "petugas")
        .order("is_online", { ascending: false })
        .order("last_seen", { ascending: false }),
      supabase
        .from("lokasi_petugas")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(500),
    ]);

    if (!profs) return;
    const latestMap = new Map<string, LokasiPetugas>();
    for (const loc of (locs ?? []) as LokasiPetugas[]) {
      if (!latestMap.has(loc.petugas_id)) {
        latestMap.set(loc.petugas_id, loc);
      }
    }
    setOfficers(
      (profs as Profile[]).map((profile) => ({
        profile,
        latestLocation: latestMap.get(profile.id) ?? null,
      }))
    );
  }, []);

  // Supabase Realtime untuk pergerakan GPS & status login/logout secara langsung
  useEffect(() => {
    const supabase = supabaseRef.current;

    const channel = supabase
      .channel("admin-command-center-live")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "lokasi_petugas",
        },
        (payload) => {
          const loc = payload.new as LokasiPetugas;
          setOfficers((prev) =>
            prev.map((o) =>
              o.profile.id === loc.petugas_id
                ? { ...o, latestLocation: loc }
                : o
            )
          );
          setRoutePoints((prev) => {
            if (routeOfficerId !== loc.petugas_id) return prev;
            return [...prev, loc];
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profiles",
        },
        (payload) => {
          if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id: string };
            setOfficers((prev) =>
              prev.filter((o) => o.profile.id !== oldRow.id)
            );
            return;
          }
          const prof = payload.new as Profile;
          if (prof.role !== "petugas") return;
          setOfficers((prev) => {
            const idx = prev.findIndex((o) => o.profile.id === prof.id);
            if (idx === -1) {
              return [{ profile: prof, latestLocation: null }, ...prev];
            }
            const next = [...prev];
            next[idx] = { ...next[idx], profile: prof };
            return next;
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "zona_risiko" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            setRadarZones((prev) => [payload.new as ZonaRisiko, ...prev]);
          } else if (payload.eventType === "UPDATE") {
            const z = payload.new as ZonaRisiko;
            setRadarZones((prev) => prev.map((x) => (x.id === z.id ? z : x)));
          } else if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id: string };
            setRadarZones((prev) => prev.filter((x) => x.id !== oldRow.id));
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "tma_banjir" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            setTmaList((prev) => [...prev, payload.new as TmaBanjir]);
          } else if (payload.eventType === "UPDATE") {
            const t = payload.new as TmaBanjir;
            setTmaList((prev) => prev.map((x) => (x.id === t.id ? t : x)));
          } else if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id: string };
            setTmaList((prev) => prev.filter((x) => x.id !== oldRow.id));
          }
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRealtimeStatus("connected");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRealtimeStatus("error");
        }
      });

    const fallbackInterval = setInterval(() => {
      void refreshAll();
    }, 15000);

    return () => {
      clearInterval(fallbackInterval);
      void supabase.removeChannel(channel);
    };
  }, [refreshAll, routeOfficerId]);

  const filteredOfficers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return officers.filter(({ profile }) => {
      const matchUnit =
        unitFilter === "ALL" || profile.unit_tim === unitFilter;
      const matchSearch =
        !q ||
        profile.nama_lengkap.toLowerCase().includes(q) ||
        profile.unit_tim.toLowerCase().includes(q);
      return matchUnit && matchSearch;
    });
  }, [officers, searchQuery, unitFilter]);

  const onlineOfficers = useMemo(
    () => filteredOfficers.filter((o) => o.profile.is_online),
    [filteredOfficers]
  );

  const offlineOfficers = useMemo(
    () => filteredOfficers.filter((o) => !o.profile.is_online),
    [filteredOfficers]
  );

  const totalOnlineCount = useMemo(
    () => officers.filter((o) => o.profile.is_online).length,
    [officers]
  );

  const handleFocusOfficer = (officer: OfficerTrackingState) => {
    setSelectedOfficerId(officer.profile.id);
    if (officer.latestLocation) {
      setFlyTarget({
        lat: officer.latestLocation.latitude,
        lng: officer.latestLocation.longitude,
        zoom: 16,
        seq: Date.now(),
      });
    }
  };

  const handleToggleRoute = async (officerId: string) => {
    if (routeOfficerId === officerId) {
      setRouteOfficerId(null);
      setRoutePoints([]);
      return;
    }
    setRouteOfficerId(officerId);
    const { data } = await supabaseRef.current
      .from("lokasi_petugas")
      .select("*")
      .eq("petugas_id", officerId)
      .order("updated_at", { ascending: true })
      .limit(200);
    setRoutePoints((data ?? []) as LokasiPetugas[]);
  };

  const handleRequestLocation = async (officerId: string) => {
    setRequestingLocId(officerId);
    try {
      await supabaseRef.current.rpc("admin_request_location", {
        p_petugas_id: officerId,
      });
    } finally {
      setTimeout(() => setRequestingLocId(null), 1200);
    }
  };

  const handleForceOffline = async (officerId: string) => {
    await supabaseRef.current
      .from("profiles")
      .update({ is_online: false })
      .eq("id", officerId);
  };

  const handleSaveRadar = async (e: FormEvent) => {
    e.preventDefault();
    if (radarForm.latitude === null || radarForm.longitude === null) return;

    const { error } = await supabaseRef.current.from("zona_risiko").insert({
      nama_zona: radarForm.namaZona.trim() || "Zona Radar Baru",
      wilayah: radarForm.wilayah.trim() || "DKI Jakarta",
      jenis_risiko: radarForm.jenisRisiko.trim() || "Banjir",
      tingkat_risiko: radarForm.tingkatRisiko,
      latitude: radarForm.latitude,
      longitude: radarForm.longitude,
      radius_meter: radarForm.radiusMeter,
      inner_radius_meter: radarForm.innerRadiusMeter,
      fill_opacity: radarForm.fillOpacity,
      deskripsi: radarForm.deskripsi.trim(),
      created_by: adminProfile.id,
    });

    if (!error) {
      setIsPickingRadar(false);
      setRadarForm((prev) => ({
        ...prev,
        namaZona: "",
        deskripsi: "",
        latitude: null,
        longitude: null,
      }));
    }
  };

  const handleDeleteRadar = async (id: string) => {
    await supabaseRef.current.from("zona_risiko").delete().eq("id", id);
  };

  const handleCreateOfficer = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const { error } = await supabaseRef.current.rpc("admin_create_officer", {
        p_email: newOfficer.email.trim(),
        p_password: newOfficer.password,
        p_nama: newOfficer.nama.trim(),
        p_unit: newOfficer.unit,
      });
      if (error) {
        setCreateError(error.message);
        return;
      }
      setShowCreateOfficer(false);
      setNewOfficer({ nama: "", email: "", password: "", unit: "Ambulans" });
      await refreshAll();
    } finally {
      setCreating(false);
    }
  };

  const handleLogout = async () => {
    await supabaseRef.current.auth.signOut();
    router.replace("/login");
    router.refresh();
  };

  const draftRadar: DraftRadarState = {
    latitude: radarForm.latitude,
    longitude: radarForm.longitude,
    tingkatRisiko: radarForm.tingkatRisiko,
    radiusMeter: radarForm.radiusMeter,
    innerRadiusMeter: radarForm.innerRadiusMeter,
    fillOpacity: radarForm.fillOpacity,
  };

  return (
    <div className="flex h-screen flex-col bg-[#090b0f] text-zinc-100">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/90 bg-zinc-950/90 px-3 py-2.5 sm:px-5">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" />
          <div className="hidden h-6 w-px bg-zinc-800 sm:block" />
          <div className="hidden sm:flex items-center gap-2">
            <span className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-zinc-200">
              Command Center
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                realtimeStatus === "connected"
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/15 text-amber-300"
              }`}
            >
              <Radio className="h-3 w-3 animate-pulse" />
              {totalOnlineCount} Online
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateOfficer(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tambah Petugas</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setFlyTarget({
                lat: JAKARTA_CENTER[0],
                lng: JAKARTA_CENTER[1],
                zoom: JAKARTA_DEFAULT_ZOOM,
                seq: Date.now(),
              })
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
          >
            <Crosshair className="h-3.5 w-3.5 text-sky-400" />
            <span className="hidden sm:inline">Jakarta</span>
          </button>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Sidebar */}
        <aside className="flex w-full shrink-0 flex-col border-b border-zinc-800/90 bg-zinc-950/75 lg:w-96 lg:border-b-0 lg:border-r">
          <div className="grid grid-cols-3 gap-1 border-b border-zinc-800/90 p-2">
            <button
              type="button"
              onClick={() => setActiveTab("petugas")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                activeTab === "petugas"
                  ? "border border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Petugas ({onlineOfficers.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("radar")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                activeTab === "radar"
                  ? "border border-amber-500/40 bg-amber-500/20 text-amber-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Radar className="h-3.5 w-3.5" />
              Radar ({radarZones.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("tma")}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                activeTab === "tma"
                  ? "border border-sky-500/40 bg-sky-500/20 text-sky-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Waves className="h-3.5 w-3.5" />
              TMA ({tmaList.length})
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {activeTab === "petugas" && (
              <>
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari nama petugas / unit..."
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-900/80 py-2 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(["ALL", "Ambulans", "TRC"] as const).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => setUnitFilter(unit)}
                        className={`rounded-lg py-1 text-[11px] font-semibold transition ${
                          unitFilter === unit
                            ? "bg-zinc-200 text-zinc-950"
                            : "border border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {unit === "ALL" ? "Semua" : unit}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Online Officers (ditampilkan di peta) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                    <span>Aktif di Peta ({onlineOfficers.length})</span>
                  </div>

                  {onlineOfficers.length === 0 ? (
                    <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 text-xs text-zinc-400">
                      Tidak ada petugas yang sedang online.
                    </div>
                  ) : (
                    onlineOfficers.map((officer) => {
                      const { profile, latestLocation } = officer;
                      const isSelected = selectedOfficerId === profile.id;
                      const isRouteActive = routeOfficerId === profile.id;
                      return (
                        <div
                          key={profile.id}
                          className={`rounded-xl border p-3 transition ${
                            isSelected
                              ? "border-amber-500/60 bg-amber-500/10"
                              : "border-zinc-800 bg-zinc-900/70"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
                                <span className="truncate text-xs font-bold text-zinc-100">
                                  {profile.nama_lengkap}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-zinc-400">
                                {profile.unit_tim} •{" "}
                                {formatWibShort(
                                  latestLocation?.updated_at ?? profile.last_seen
                                )}
                              </div>
                            </div>
                            {latestLocation && (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                                <Gauge className="h-3 w-3" />
                                {latestLocation.kecepatan_kmh.toFixed(0)} km/j
                              </span>
                            )}
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleFocusOfficer(officer)}
                              disabled={!latestLocation}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20 disabled:opacity-40"
                            >
                              <LocateFixed className="h-3 w-3" />
                              Fokus
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleRoute(profile.id)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                                isRouteActive
                                  ? "border-sky-400 bg-sky-500/25 text-sky-200"
                                  : "border-zinc-700 bg-zinc-800/80 text-zinc-300 hover:bg-zinc-800"
                              }`}
                            >
                              <Route className="h-3 w-3" />
                              Rute
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleRequestLocation(profile.id)
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                            >
                              <MapPin className="h-3 w-3" />
                              {requestingLocId === profile.id
                                ? "Diminta..."
                                : "Ping GPS"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleForceOffline(profile.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] font-semibold text-zinc-400 hover:border-red-500/40 hover:text-red-300"
                              title="Hapus titik dari peta (Set Offline)"
                            >
                              Offline
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Offline Officers (tidak ditampilkan di peta) */}
                {offlineOfficers.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      Offline / Logout ({offlineOfficers.length})
                    </div>
                    {offlineOfficers.map(({ profile }) => (
                      <div
                        key={profile.id}
                        className="flex items-center justify-between rounded-lg border border-zinc-800/60 bg-zinc-900/30 px-2.5 py-1.5 text-xs text-zinc-500"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium text-zinc-300">
                            {profile.nama_lengkap}
                          </div>
                          <div className="text-[10px]">
                            {profile.unit_tim} • {formatWibShort(profile.last_seen)}
                          </div>
                        </div>
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">
                          Offline
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {activeTab === "radar" && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setIsPickingRadar((v) => !v)}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                    isPickingRadar
                      ? "border border-amber-500/50 bg-amber-500/20 text-amber-200"
                      : "bg-amber-500 text-zinc-950 hover:bg-amber-400"
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {isPickingRadar
                    ? "Klik Peta untuk Pilih Titik Radar..."
                    : "Tambah Zona Radar"}
                </button>

                {isPickingRadar && (
                  <form
                    onSubmit={handleSaveRadar}
                    className="space-y-2.5 rounded-xl border border-amber-500/40 bg-zinc-900/80 p-3 text-xs"
                  >
                    <input
                      type="text"
                      required
                      value={radarForm.namaZona}
                      onChange={(e) =>
                        setRadarForm((p) => ({ ...p, namaZona: e.target.value }))
                      }
                      placeholder="Nama Zona Radar"
                      className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-zinc-100"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={radarForm.tingkatRisiko}
                        onChange={(e) =>
                          setRadarForm((p) => ({
                            ...p,
                            tingkatRisiko: e.target.value as RiskLevel,
                          }))
                        }
                        className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-zinc-100"
                      >
                        <option value="Tinggi">Tinggi</option>
                        <option value="Sedang">Sedang</option>
                        <option value="Rendah">Rendah</option>
                      </select>
                      <input
                        type="number"
                        min={100}
                        max={20000}
                        step={100}
                        value={radarForm.radiusMeter}
                        onChange={(e) =>
                          setRadarForm((p) => ({
                            ...p,
                            radiusMeter: Number(e.target.value),
                          }))
                        }
                        className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-zinc-100"
                      />
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Koordinat:{" "}
                      {radarForm.latitude !== null && radarForm.longitude !== null
                        ? `${radarForm.latitude.toFixed(5)}, ${radarForm.longitude.toFixed(5)}`
                        : "Belum dipilih (klik di peta)"}
                    </div>
                    <button
                      type="submit"
                      disabled={radarForm.latitude === null}
                      className="w-full rounded-lg bg-emerald-500 py-1.5 font-bold text-zinc-950 disabled:opacity-40"
                    >
                      Simpan Zona Radar
                    </button>
                  </form>
                )}

                <div className="space-y-2">
                  {radarZones.map((zone) => (
                    <div
                      key={zone.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 p-2.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setFlyTarget({
                            lat: zone.latitude,
                            lng: zone.longitude,
                            zoom: 14,
                            seq: Date.now(),
                          })
                        }
                        className="min-w-0 text-left"
                      >
                        <div className="truncate font-semibold text-zinc-100">
                          {zone.nama_zona}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {zone.tingkat_risiko} • {zone.radius_meter} m
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRadar(zone.id)}
                        className="rounded-lg p-1 text-zinc-500 hover:bg-red-500/15 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeTab === "tma" && <TmaLivePanel tmaList={tmaList} />}
          </div>
        </aside>

        {/* Map Area */}
        <main className="relative flex-1 min-h-[420px]">
          <div className="absolute right-3 top-3 z-[400] flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800/90 bg-zinc-950/90 p-1.5 shadow-xl backdrop-blur">
            <button
              type="button"
              onClick={() => setShowRiskLayer((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
                showRiskLayer
                  ? "bg-red-500/20 text-red-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Layers className="h-3 w-3" />
              Zona Risiko
            </button>
            <button
              type="button"
              onClick={() => setShowRadarLayer((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
                showRadarLayer
                  ? "bg-amber-500/20 text-amber-300"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Radar className="h-3 w-3" />
              Radar
            </button>
            <div className="h-4 w-px bg-zinc-800" />
            <div className="flex items-center gap-1">
              <Globe className="h-3 w-3 text-zinc-400" />
              {(Object.keys(BASEMAPS) as BasemapId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setBasemap(id)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                    basemap === id
                      ? "bg-zinc-200 text-zinc-950"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {BASEMAPS[id].label}
                </button>
              ))}
            </div>
          </div>

          <AdminRiskMap
            officers={officers}
            radarZones={radarZones}
            showRiskLayer={showRiskLayer}
            showRadarLayer={showRadarLayer}
            basemap={basemap}
            selectedOfficerId={selectedOfficerId}
            routeOfficerId={routeOfficerId}
            routePoints={routePoints}
            isPickingRadar={isPickingRadar}
            draftRadar={draftRadar}
            flyTarget={flyTarget}
            onSelectOfficer={(id) => setSelectedOfficerId(id)}
            onPickRadarCoord={(lat, lng) =>
              setRadarForm((p) => ({ ...p, latitude: lat, longitude: lng }))
            }
          />
        </main>
      </div>

      {/* Modal Tambah Petugas */}
      {showCreateOfficer && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">
                Tambah Akun Petugas
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateOfficer(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError && (
              <div className="mb-3 rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-300">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateOfficer} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Nama Lengkap / Call Sign"
                value={newOfficer.nama}
                onChange={(e) =>
                  setNewOfficer((p) => ({ ...p, nama: e.target.value }))
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
              />
              <select
                value={newOfficer.unit}
                onChange={(e) =>
                  setNewOfficer((p) => ({
                    ...p,
                    unit: e.target.value as "Ambulans" | "TRC",
                  }))
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
              >
                <option value="Ambulans">Ambulans</option>
                <option value="TRC">TRC</option>
              </select>
              <input
                type="email"
                required
                placeholder="Email"
                value={newOfficer.email}
                onChange={(e) =>
                  setNewOfficer((p) => ({ ...p, email: e.target.value }))
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
              />
              <input
                type="password"
                required
                minLength={6}
                placeholder="Password (min. 6 karakter)"
                value={newOfficer.password}
                onChange={(e) =>
                  setNewOfficer((p) => ({ ...p, password: e.target.value }))
                }
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
              />
              <button
                type="submit"
                disabled={creating}
                className="w-full rounded-xl bg-emerald-500 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {creating ? "Menyimpan..." : "Buat Akun Petugas"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
