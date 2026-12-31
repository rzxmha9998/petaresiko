"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { isOfficerSessionActive } from "@/components/maps/officerIcon";
import { createClient } from "@/lib/supabase/client";
import type {
  JalurEvakuasi,
  JalurPipaGas,
  KegiatanKategori,
  KegiatanPloting,
  LokasiPetugas,
  OfficerTrackingState,
  PlotingItem,
  PlotingItemTipe,
  PosisiKartuEvakuasi,
  Profile,
  TekananPipaGas,
  TitikRujukan,
  TitikRujukanKategori,
  TmaBanjir,
  ZonaRisiko,
} from "@/types/database";

export interface ConcentricRadarInput {
  namaZona: string;
  wilayah: string;
  jenisRisiko: string;
  deskripsi: string;
  latitude: number;
  longitude: number;
  merahRadius: number;
  kuningRadius: number;
  hijauRadius: number;
  fillOpacity: number;
}

export interface TitikRujukanInput {
  nama: string;
  kategori: TitikRujukanKategori;
  telepon?: string | null;
  alamat?: string | null;
  keterangan?: string | null;
  lat: number;
  lng: number;
  is_valid_coord?: boolean;
}

export interface KegiatanPlotingInput {
  nama_kegiatan: string;
  kategori?: KegiatanKategori;
  keterangan?: string | null;
  center_lat?: number | null;
  center_lng?: number | null;
  zoom?: number;
  is_published_to_petugas?: boolean;
}

export interface PlotingItemInput {
  kegiatan_id: string;
  tipe: PlotingItemTipe;
  nama: string;
  badge_color?: string | null;
  keterangan?: string | null;
  lat: number;
  lng: number;
  rotation?: number;
  scale?: number;
}

export interface JalurEvakuasiInput {
  kegiatan_id?: string | null;
  nama_jalur: string;
  start_lat: number;
  start_lng: number;
  end_lat: number;
  end_lng: number;
  posisi_kartu: PosisiKartuEvakuasi;
  urutan?: number;
  warna?: string;
  catatan?: string | null;
  scale?: number;
  rs_terdekat?: Array<{ nama: string; jarak: string }>;
}

export interface JalurPipaGasInput {
  nama_jalur: string;
  operator?: string | null;
  tekanan: TekananPipaGas;
  diameter?: string | null;
  keterangan?: string | null;
  coordinates: [number, number][];
}

interface AdminContextValue {
  adminProfile: Profile;
  officers: OfficerTrackingState[];
  onlineOfficers: OfficerTrackingState[];
  radarZones: ZonaRisiko[];
  tmaList: TmaBanjir[];
  titikRujukan: TitikRujukan[];
  kegiatanPlotingList: KegiatanPloting[];
  plotingItems: PlotingItem[];
  jalurEvakuasiList: JalurEvakuasi[];
  jalurPipaGasList: JalurPipaGas[];
  realtimeStatus: "connecting" | "connected" | "error";
  lastRefreshedAt: string;
  refreshing: boolean;
  nowMs: number;
  requestingLocId: string | null;
  refreshAll: () => Promise<void>;
  requestOfficerLocation: (officerId: string) => Promise<void>;
  forceOfficerOffline: (officerId: string) => Promise<void>;
  fetchOfficerRoute: (officerId: string) => Promise<LokasiPetugas[]>;
  saveConcentricRadarGroup: (input: ConcentricRadarInput) => Promise<void>;
  toggleRadarPublish: (zone: ZonaRisiko, published: boolean) => Promise<void>;
  deleteRadarZone: (zone: ZonaRisiko) => Promise<void>;
  createTitikRujukan: (input: TitikRujukanInput) => Promise<TitikRujukan>;
  updateTitikRujukan: (id: string, input: Partial<TitikRujukanInput>) => Promise<TitikRujukan>;
  deleteTitikRujukan: (id: string) => Promise<void>;
  createKegiatanPloting: (input: KegiatanPlotingInput) => Promise<KegiatanPloting>;
  updateKegiatanPloting: (
    id: string,
    input: Partial<KegiatanPlotingInput>
  ) => Promise<KegiatanPloting>;
  toggleKegiatanPublish: (id: string, published: boolean) => Promise<void>;
  deleteKegiatanPloting: (id: string) => Promise<void>;
  createPlotingItem: (input: PlotingItemInput) => Promise<PlotingItem>;
  updatePlotingItem: (
    id: string,
    input: Partial<PlotingItemInput>
  ) => Promise<PlotingItem>;
  deletePlotingItem: (id: string) => Promise<void>;
  createJalurEvakuasi: (input: JalurEvakuasiInput) => Promise<JalurEvakuasi>;
  updateJalurEvakuasi: (
    id: string,
    input: Partial<JalurEvakuasiInput>
  ) => Promise<JalurEvakuasi>;
  deleteJalurEvakuasi: (id: string) => Promise<void>;
  createJalurPipaGas: (input: JalurPipaGasInput) => Promise<JalurPipaGas>;
  createBulkJalurPipaGas: (inputs: JalurPipaGasInput[]) => Promise<JalurPipaGas[]>;
  updateJalurPipaGas: (
    id: string,
    input: Partial<JalurPipaGasInput>
  ) => Promise<JalurPipaGas>;
  deleteJalurPipaGas: (id: string) => Promise<void>;
  syncRsDinkes: () => Promise<{
    total: number;
    rsPemerintah: number;
    rsSwasta: number;
    rejected: number;
  }>;
  createOfficerAccount: (input: {
    nama: string;
    email: string;
    password: string;
    unit: "Ambulans" | "TRC" | "TRC Ranger";
  }) => Promise<{ error: string | null }>;
  logout: () => Promise<void>;
}

const AdminContext = createContext<AdminContextValue | null>(null);

interface AdminProviderProps {
  adminProfile: Profile;
  initialOfficers: OfficerTrackingState[];
  initialRadarZones: ZonaRisiko[];
  initialTmaList: TmaBanjir[];
  initialTitikRujukan?: TitikRujukan[];
  children: ReactNode;
}

export function AdminProvider({
  adminProfile,
  initialOfficers,
  initialRadarZones,
  initialTmaList,
  initialTitikRujukan = [],
  children,
}: AdminProviderProps) {
  const router = useRouter();
  const supabaseRef = useRef(createClient());

  const [officers, setOfficers] = useState<OfficerTrackingState[]>(initialOfficers);
  const [radarZones, setRadarZones] = useState<ZonaRisiko[]>(initialRadarZones);
  const [tmaList, setTmaList] = useState<TmaBanjir[]>(initialTmaList);
  const [titikRujukan, setTitikRujukan] = useState<TitikRujukan[]>(initialTitikRujukan);
  const [kegiatanPlotingList, setKegiatanPlotingList] = useState<KegiatanPloting[]>([]);
  const [plotingItems, setPlotingItems] = useState<PlotingItem[]>([]);
  const [jalurEvakuasiList, setJalurEvakuasiList] = useState<JalurEvakuasi[]>([]);
  const [jalurPipaGasList, setJalurPipaGasList] = useState<JalurPipaGas[]>([]);
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "connected" | "error">("connecting");
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string>(() => new Date().toISOString());
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [requestingLocId, setRequestingLocId] = useState<string | null>(null);
  const pendingOfficerLocsRef = useRef<Map<string, LokasiPetugas>>(new Map());
  const officerFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const fetchAllJalurPipaGas = useCallback(
    async (client: ReturnType<typeof createClient>) => {
      const allRows: JalurPipaGas[] = [];
      const pageSize = 1000;
      for (let from = 0; from < 10000; from += pageSize) {
        const { data, error } = await client
          .from("jalur_pipa_gas")
          .select("*")
          .order("created_at", { ascending: false })
          .range(from, from + pageSize - 1);
        if (error || !data || data.length === 0) break;
        allRows.push(...(data as JalurPipaGas[]));
        if (data.length < pageSize) break;
      }
      return allRows;
    },
    []
  );

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const supabase = supabaseRef.current;
      const [
        { data: profs },
        { data: locs },
        { data: zones },
        { data: tmas },
        { data: rujukans },
        { data: kegiatans },
        { data: pItems },
        { data: jalurs },
        gasPipes,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("role", "petugas")
          .order("is_online", { ascending: false })
          .order("last_seen", { ascending: false }),
        supabase.rpc("get_latest_officer_locations"),
        supabase
          .from("zona_risiko")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("tma_banjir")
          .select("*")
          .order("pintu_air", { ascending: true }),
        supabase
          .from("titik_rujukan")
          .select("*")
          .order("nama", { ascending: true })
          .limit(2000),
        supabase
          .from("kegiatan_ploting")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("ploting_items")
          .select("*")
          .order("created_at", { ascending: true }),
        supabase
          .from("jalur_evakuasi")
          .select("*")
          .order("urutan", { ascending: true })
          .order("created_at", { ascending: true }),
        fetchAllJalurPipaGas(supabase),
      ]);

      if (profs) {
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
      }
      if (zones) setRadarZones(zones as ZonaRisiko[]);
      if (tmas) setTmaList(tmas as TmaBanjir[]);
      if (rujukans) setTitikRujukan(rujukans as TitikRujukan[]);
      if (kegiatans) setKegiatanPlotingList(kegiatans as KegiatanPloting[]);
      if (pItems) setPlotingItems(pItems as PlotingItem[]);
      if (jalurs) setJalurEvakuasiList(jalurs as JalurEvakuasi[]);
      setJalurPipaGasList(gasPipes);
      setLastRefreshedAt(new Date().toISOString());
    } finally {
      setRefreshing(false);
    }
  }, [fetchAllJalurPipaGas]);

  useEffect(() => {
    const supabase = supabaseRef.current;
    // Muat titik_rujukan saat mount jika belum terisi dari SSR
    if (initialTitikRujukan.length === 0) {
      supabase
        .from("titik_rujukan")
        .select("*")
        .order("nama", { ascending: true })
        .limit(2000)
        .then(({ data }) => {
          if (data) setTitikRujukan(data as TitikRujukan[]);
        });
    }

    // Muat modul kegiatan_ploting, ploting_items, jalur_evakuasi & jalur_pipa_gas saat mount
    Promise.all([
      supabase
        .from("kegiatan_ploting")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("ploting_items")
        .select("*")
        .order("created_at", { ascending: true }),
      supabase
        .from("jalur_evakuasi")
        .select("*")
        .order("urutan", { ascending: true })
        .order("created_at", { ascending: true }),
      fetchAllJalurPipaGas(supabase),
    ]).then(([kRes, iRes, jRes, gRows]) => {
      if (kRes.data) setKegiatanPlotingList(kRes.data as KegiatanPloting[]);
      if (iRes.data) setPlotingItems(iRes.data as PlotingItem[]);
      if (jRes.data) setJalurEvakuasiList(jRes.data as JalurEvakuasi[]);
      setJalurPipaGasList(gRows);
    });

    const channel = supabase
      .channel("admin-peta-resiko-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "officer_live_positions" },
        (payload) => {
          if (payload.eventType === "DELETE") return;
          const loc = payload.new as LokasiPetugas;
          pendingOfficerLocsRef.current.set(loc.petugas_id, loc);
          if (!officerFlushTimerRef.current) {
            officerFlushTimerRef.current = setTimeout(() => {
              officerFlushTimerRef.current = null;
              const batch = new Map(pendingOfficerLocsRef.current);
              pendingOfficerLocsRef.current.clear();
              if (batch.size === 0) return;
              setOfficers((prev) =>
                prev.map((o) => {
                  const nextLoc = batch.get(o.profile.id);
                  return nextLoc ? { ...o, latestLocation: nextLoc } : o;
                })
              );
              setLastRefreshedAt(new Date().toISOString());
            }, 150);
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        (payload) => {
          if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id: string };
            setOfficers((prev) => prev.filter((o) => o.profile.id !== oldRow.id));
            return;
          }
          const prof = payload.new as Profile;
          if (prof.role !== "petugas") return;
          setOfficers((prev) => {
            const idx = prev.findIndex((o) => o.profile.id === prof.id);
            if (idx === -1) return [{ profile: prof, latestLocation: null }, ...prev];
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
            const z = payload.new as ZonaRisiko;
            setRadarZones((prev) =>
              prev.some((x) => x.id === z.id) ? prev : [z, ...prev]
            );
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
            const t = payload.new as TmaBanjir;
            setTmaList((prev) =>
              prev.some((x) => x.id === t.id) ? prev : [...prev, t]
            );
          } else if (payload.eventType === "UPDATE") {
            const t = payload.new as TmaBanjir;
            setTmaList((prev) => prev.map((x) => (x.id === t.id ? t : x)));
          } else if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id: string };
            setTmaList((prev) => prev.filter((x) => x.id !== oldRow.id));
          }
          setLastRefreshedAt(new Date().toISOString());
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "titik_rujukan" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const r = payload.new as TitikRujukan;
            setTitikRujukan((prev) =>
              prev.some((x) => x.id === r.id) ? prev : [r, ...prev]
            );
          } else if (payload.eventType === "UPDATE") {
            const r = payload.new as TitikRujukan;
            setTitikRujukan((prev) => prev.map((x) => (x.id === r.id ? r : x)));
          } else if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id: string };
            setTitikRujukan((prev) => prev.filter((x) => x.id !== oldRow.id));
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "kegiatan_ploting" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const k = payload.new as KegiatanPloting;
            setKegiatanPlotingList((prev) =>
              prev.some((x) => x.id === k.id) ? prev : [k, ...prev]
            );
          } else if (payload.eventType === "UPDATE") {
            const k = payload.new as KegiatanPloting;
            setKegiatanPlotingList((prev) =>
              prev.map((x) => (x.id === k.id ? k : x))
            );
          } else if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id: string };
            setKegiatanPlotingList((prev) =>
              prev.filter((x) => x.id !== oldRow.id)
            );
            setPlotingItems((prev) =>
              prev.filter((i) => i.kegiatan_id !== oldRow.id)
            );
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "ploting_items" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const item = payload.new as PlotingItem;
            setPlotingItems((prev) =>
              prev.some((x) => x.id === item.id) ? prev : [...prev, item]
            );
          } else if (payload.eventType === "UPDATE") {
            const item = payload.new as PlotingItem;
            setPlotingItems((prev) =>
              prev.map((x) => (x.id === item.id ? item : x))
            );
          } else if (payload.eventType === "DELETE") {
            const oldRow = payload.old as { id: string };
            setPlotingItems((prev) => prev.filter((x) => x.id !== oldRow.id));
          }
        }
      )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "jalur_evakuasi" },
          (payload) => {
            if (payload.eventType === "INSERT") {
              const j = payload.new as JalurEvakuasi;
              setJalurEvakuasiList((prev) =>
                prev.some((x) => x.id === j.id)
                  ? prev
                  : [...prev, j].sort((a, b) => a.urutan - b.urutan)
              );
            } else if (payload.eventType === "UPDATE") {
              const j = payload.new as JalurEvakuasi;
              setJalurEvakuasiList((prev) =>
                prev
                  .map((x) => (x.id === j.id ? j : x))
                  .sort((a, b) => a.urutan - b.urutan)
              );
            } else if (payload.eventType === "DELETE") {
              const oldRow = payload.old as { id: string };
              setJalurEvakuasiList((prev) =>
                prev.filter((x) => x.id !== oldRow.id)
              );
            }
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "jalur_pipa_gas" },
          (payload) => {
            if (payload.eventType === "INSERT") {
              const g = payload.new as JalurPipaGas;
              setJalurPipaGasList((prev) =>
                prev.some((x) => x.id === g.id) ? prev : [g, ...prev]
              );
            } else if (payload.eventType === "UPDATE") {
              const g = payload.new as JalurPipaGas;
              setJalurPipaGasList((prev) =>
                prev.map((x) => (x.id === g.id ? g : x))
              );
            } else if (payload.eventType === "DELETE") {
              const oldRow = payload.old as { id: string };
              setJalurPipaGasList((prev) =>
                prev.filter((x) => x.id !== oldRow.id)
              );
            }
          }
        )
        .subscribe((status) => {
        if (status === "SUBSCRIBED") setRealtimeStatus("connected");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
          setRealtimeStatus("error");
      });

    // Auto-refresh berkala tiap 30 detik sebagai fallback Realtime
    const autoRefresh = setInterval(() => {
      void refreshAll();
    }, 30000);

    return () => {
      clearInterval(autoRefresh);
      if (officerFlushTimerRef.current) {
        clearTimeout(officerFlushTimerRef.current);
        officerFlushTimerRef.current = null;
      }
      pendingOfficerLocsRef.current.clear();
      void supabase.removeChannel(channel);
    };
  }, [refreshAll]);

  const onlineOfficers = useMemo(
    () =>
      officers.filter(({ profile, latestLocation }) =>
        isOfficerSessionActive(
          profile.is_online,
          profile.last_seen,
          latestLocation?.updated_at,
          nowMs
        )
      ),
    [officers, nowMs]
  );

  const requestOfficerLocation = useCallback(async (officerId: string) => {
    setRequestingLocId(officerId);
    await supabaseRef.current
      .from("profiles")
      .update({ location_requested_at: new Date().toISOString() })
      .eq("id", officerId);
    setTimeout(() => setRequestingLocId(null), 1500);
  }, []);

  const forceOfficerOffline = useCallback(
    async (officerId: string) => {
      await supabaseRef.current
        .from("profiles")
        .update({ is_online: false })
        .eq("id", officerId);
      await refreshAll();
    },
    [refreshAll]
  );

  const fetchOfficerRoute = useCallback(async (officerId: string) => {
    const { data } = await supabaseRef.current
      .from("lokasi_petugas")
      .select("*")
      .eq("petugas_id", officerId)
      .order("updated_at", { ascending: true })
      .limit(120);
    return (data ?? []) as LokasiPetugas[];
  }, []);

  const saveConcentricRadarGroup = useCallback(
    async (input: ConcentricRadarInput) => {
      const groupId = crypto.randomUUID();
      const baseName = input.namaZona.trim();
      const rows = [
        {
          nama_zona: `${baseName} — Zona Merah`,
          wilayah: input.wilayah,
          jenis_risiko: input.jenisRisiko,
          tingkat_risiko: "Tinggi",
          latitude: input.latitude,
          longitude: input.longitude,
          radius_meter: input.merahRadius,
          inner_radius_meter: 0,
          fill_opacity: input.fillOpacity,
          deskripsi: input.deskripsi || "Cincin dalam (Bahaya)",
          group_id: groupId,
          is_published_to_petugas: false,
          created_by: adminProfile.id,
        },
        {
          nama_zona: `${baseName} — Zona Kuning`,
          wilayah: input.wilayah,
          jenis_risiko: input.jenisRisiko,
          tingkat_risiko: "Sedang",
          latitude: input.latitude,
          longitude: input.longitude,
          radius_meter: input.kuningRadius,
          inner_radius_meter: input.merahRadius,
          fill_opacity: Math.max(0.15, Number((input.fillOpacity - 0.05).toFixed(2))),
          deskripsi: input.deskripsi || "Cincin tengah (Waspada)",
          group_id: groupId,
          is_published_to_petugas: false,
          created_by: adminProfile.id,
        },
        {
          nama_zona: `${baseName} — Zona Hijau`,
          wilayah: input.wilayah,
          jenis_risiko: input.jenisRisiko,
          tingkat_risiko: "Rendah",
          latitude: input.latitude,
          longitude: input.longitude,
          radius_meter: input.hijauRadius,
          inner_radius_meter: input.kuningRadius,
          fill_opacity: Math.max(0.12, Number((input.fillOpacity - 0.1).toFixed(2))),
          deskripsi: input.deskripsi || "Cincin luar (Pantau)",
          group_id: groupId,
          is_published_to_petugas: false,
          created_by: adminProfile.id,
        },
      ];

      const { data, error } = await supabaseRef.current
        .from("zona_risiko")
        .insert(rows)
        .select("*");

      if (error) {
        throw new Error(error.message);
      }
      if (data) {
        setRadarZones((prev) => [...(data as ZonaRisiko[]), ...prev]);
      }
    },
    [adminProfile.id]
  );

  const toggleRadarPublish = useCallback(
    async (zone: ZonaRisiko, published: boolean) => {
      const query = zone.group_id
        ? supabaseRef.current
            .from("zona_risiko")
            .update({ is_published_to_petugas: published })
            .eq("group_id", zone.group_id)
        : supabaseRef.current
            .from("zona_risiko")
            .update({ is_published_to_petugas: published })
            .eq("id", zone.id);

      const { error } = await query;
      if (error) {
        throw new Error(error.message);
      }
      setRadarZones((prev) =>
        prev.map((z) => {
          const matches = zone.group_id
            ? z.group_id === zone.group_id
            : z.id === zone.id;
          return matches ? { ...z, is_published_to_petugas: published } : z;
        })
      );
    },
    []
  );

  const deleteRadarZone = useCallback(async (zone: ZonaRisiko) => {
    if (zone.group_id) {
      await supabaseRef.current
        .from("zona_risiko")
        .delete()
        .eq("group_id", zone.group_id);
      setRadarZones((prev) => prev.filter((z) => z.group_id !== zone.group_id));
    } else {
      await supabaseRef.current.from("zona_risiko").delete().eq("id", zone.id);
      setRadarZones((prev) => prev.filter((z) => z.id !== zone.id));
    }
  }, []);

  const createOfficerAccount = useCallback(
    async (input: {
      nama: string;
      email: string;
      password: string;
      unit: "Ambulans" | "TRC" | "TRC Ranger";
    }) => {
      const { error } = await supabaseRef.current.rpc("register_petugas", {
        p_email: input.email.trim(),
        p_password: input.password,
        p_nama: input.nama.trim(),
        p_unit: input.unit,
      });
      if (error) return { error: error.message };
      await refreshAll();
      return { error: null };
    },
    [refreshAll]
  );

  const logout = useCallback(async () => {
    await supabaseRef.current.auth.signOut();
    router.replace("/login");
    router.refresh();
  }, [router]);

  const createTitikRujukan = useCallback(
    async (input: TitikRujukanInput): Promise<TitikRujukan> => {
      const { data, error } = await supabaseRef.current
        .from("titik_rujukan")
        .insert({
          nama: input.nama.trim(),
          kategori: input.kategori,
          telepon: input.telepon?.trim() || null,
          alamat: input.alamat?.trim() || null,
          keterangan: input.keterangan?.trim() || null,
          lat: input.lat,
          lng: input.lng,
          is_valid_coord: input.is_valid_coord ?? true,
          created_by: adminProfile.id,
        })
        .select("*")
        .single();

      if (error || !data) {
        throw new Error(error?.message || "Gagal menyimpan titik rujukan.");
      }
      const created = data as TitikRujukan;
      setTitikRujukan((prev) =>
        prev.some((x) => x.id === created.id) ? prev : [created, ...prev]
      );
      return created;
    },
    [adminProfile.id]
  );

  const updateTitikRujukan = useCallback(
    async (
      id: string,
      input: Partial<TitikRujukanInput>
    ): Promise<TitikRujukan> => {
      const payload: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (input.nama !== undefined) payload.nama = input.nama.trim();
      if (input.kategori !== undefined) payload.kategori = input.kategori;
      if (input.telepon !== undefined) payload.telepon = input.telepon?.trim() || null;
      if (input.alamat !== undefined) payload.alamat = input.alamat?.trim() || null;
      if (input.keterangan !== undefined)
        payload.keterangan = input.keterangan?.trim() || null;
      if (input.lat !== undefined) payload.lat = input.lat;
      if (input.lng !== undefined) payload.lng = input.lng;
      if (input.is_valid_coord !== undefined)
        payload.is_valid_coord = input.is_valid_coord;

      const { data, error } = await supabaseRef.current
        .from("titik_rujukan")
        .update(payload)
        .eq("id", id)
        .select("*")
        .single();

      if (error || !data) {
        throw new Error(error?.message || "Gagal memperbarui titik rujukan.");
      }
      const updated = data as TitikRujukan;
      setTitikRujukan((prev) =>
        prev.map((x) => (x.id === updated.id ? updated : x))
      );
      return updated;
    },
    []
  );

  const deleteTitikRujukan = useCallback(async (id: string) => {
    const { error } = await supabaseRef.current
      .from("titik_rujukan")
      .delete()
      .eq("id", id);
    if (error) {
      throw new Error(error.message);
    }
    setTitikRujukan((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const createKegiatanPloting = useCallback(
    async (input: KegiatanPlotingInput): Promise<KegiatanPloting> => {
      const { data, error } = await supabaseRef.current
        .from("kegiatan_ploting")
        .insert({
          nama_kegiatan: input.nama_kegiatan.trim(),
          kategori: input.kategori ?? "kegiatan",
          keterangan: input.keterangan?.trim() || null,
          center_lat: input.center_lat ?? null,
          center_lng: input.center_lng ?? null,
          zoom: input.zoom ?? 16,
          is_published_to_petugas: input.is_published_to_petugas ?? false,
          created_by: adminProfile.id,
        })
        .select("*")
        .single();

      if (error || !data) {
        throw new Error(error?.message || "Gagal membuat kegiatan ploting.");
      }
      const created = data as KegiatanPloting;
      setKegiatanPlotingList((prev) =>
        prev.some((x) => x.id === created.id) ? prev : [created, ...prev]
      );
      return created;
    },
    [adminProfile.id]
  );

  const updateKegiatanPloting = useCallback(
    async (
      id: string,
      input: Partial<KegiatanPlotingInput>
    ): Promise<KegiatanPloting> => {
      const payload: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (input.nama_kegiatan !== undefined) {
        payload.nama_kegiatan = input.nama_kegiatan.trim();
      }
      if (input.kategori !== undefined) {
        payload.kategori = input.kategori;
      }
      if (input.keterangan !== undefined) {
        payload.keterangan = input.keterangan?.trim() || null;
      }
      if (input.center_lat !== undefined) payload.center_lat = input.center_lat;
      if (input.center_lng !== undefined) payload.center_lng = input.center_lng;
      if (input.zoom !== undefined) payload.zoom = input.zoom;
      if (input.is_published_to_petugas !== undefined) {
        payload.is_published_to_petugas = input.is_published_to_petugas;
      }

      const { data, error } = await supabaseRef.current
        .from("kegiatan_ploting")
        .update(payload)
        .eq("id", id)
        .select("*")
        .single();

      if (error || !data) {
        throw new Error(error?.message || "Gagal memperbarui kegiatan ploting.");
      }
      const updated = data as KegiatanPloting;
      setKegiatanPlotingList((prev) =>
        prev.map((x) => (x.id === updated.id ? updated : x))
      );
      return updated;
    },
    []
  );

  const toggleKegiatanPublish = useCallback(
    async (id: string, published: boolean) => {
      await updateKegiatanPloting(id, { is_published_to_petugas: published });
    },
    [updateKegiatanPloting]
  );

  const deleteKegiatanPloting = useCallback(async (id: string) => {
    const { error } = await supabaseRef.current
      .from("kegiatan_ploting")
      .delete()
      .eq("id", id);
    if (error) {
      throw new Error(error.message);
    }
    setKegiatanPlotingList((prev) => prev.filter((x) => x.id !== id));
    setPlotingItems((prev) => prev.filter((i) => i.kegiatan_id !== id));
  }, []);

  const createPlotingItem = useCallback(
    async (input: PlotingItemInput): Promise<PlotingItem> => {
      const { data, error } = await supabaseRef.current
        .from("ploting_items")
        .insert({
          kegiatan_id: input.kegiatan_id,
          tipe: input.tipe,
          nama: input.nama.trim(),
          badge_color: input.badge_color?.trim() || null,
          keterangan: input.keterangan?.trim() || null,
          lat: input.lat,
          lng: input.lng,
          rotation: input.rotation ?? 0,
          scale:
            typeof input.scale === "number" && Number.isFinite(input.scale)
              ? Math.max(0.4, Math.min(2.5, input.scale))
              : 1.0,
        })
        .select("*")
        .single();

      if (error || !data) {
        throw new Error(error?.message || "Gagal menyimpan item ploting.");
      }
      const created = data as PlotingItem;
      setPlotingItems((prev) =>
        prev.some((x) => x.id === created.id) ? prev : [...prev, created]
      );
      return created;
    },
    []
  );

  const updatePlotingItem = useCallback(
    async (
      id: string,
      input: Partial<PlotingItemInput>
    ): Promise<PlotingItem> => {
      const payload: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (input.kegiatan_id !== undefined) payload.kegiatan_id = input.kegiatan_id;
      if (input.tipe !== undefined) payload.tipe = input.tipe;
      if (input.nama !== undefined) payload.nama = input.nama.trim();
      if (input.badge_color !== undefined) {
        payload.badge_color = input.badge_color?.trim() || null;
      }
      if (input.keterangan !== undefined) {
        payload.keterangan = input.keterangan?.trim() || null;
      }
      if (input.lat !== undefined) payload.lat = input.lat;
      if (input.lng !== undefined) payload.lng = input.lng;
      if (input.rotation !== undefined) payload.rotation = input.rotation;
      if (input.scale !== undefined) {
        payload.scale =
          typeof input.scale === "number" && Number.isFinite(input.scale)
            ? Math.max(0.4, Math.min(2.5, input.scale))
            : 1.0;
      }

      const { data, error } = await supabaseRef.current
        .from("ploting_items")
        .update(payload)
        .eq("id", id)
        .select("*")
        .single();

      if (error || !data) {
        throw new Error(error?.message || "Gagal memperbarui item ploting.");
      }
      const updated = data as PlotingItem;
      setPlotingItems((prev) =>
        prev.map((x) => (x.id === updated.id ? updated : x))
      );
      return updated;
    },
    []
  );

  const deletePlotingItem = useCallback(async (id: string) => {
    const { error } = await supabaseRef.current
      .from("ploting_items")
      .delete()
      .eq("id", id);
    if (error) {
      throw new Error(error.message);
    }
    setPlotingItems((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const createJalurEvakuasi = useCallback(
    async (input: JalurEvakuasiInput): Promise<JalurEvakuasi> => {
      const payload = {
        kegiatan_id: input.kegiatan_id ?? null,
        nama_jalur: input.nama_jalur.trim().toUpperCase(),
        start_lat: input.start_lat,
        start_lng: input.start_lng,
        end_lat: input.end_lat,
        end_lng: input.end_lng,
        posisi_kartu: input.posisi_kartu,
        urutan: Number.isFinite(input.urutan) ? Number(input.urutan) : 0,
        warna: input.warna?.trim() || "#E11D48",
        catatan: input.catatan?.trim() || null,
        scale:
          typeof input.scale === "number" && Number.isFinite(input.scale)
            ? Math.max(0.4, Math.min(2.5, input.scale))
            : 1.0,
        rs_terdekat: Array.isArray(input.rs_terdekat)
          ? input.rs_terdekat
              .map((r) => ({
                nama: String(r.nama ?? "").trim(),
                jarak: String(r.jarak ?? "").trim(),
              }))
              .filter((r) => r.nama.length > 0)
          : [],
      };
      const { data, error } = await supabaseRef.current
        .from("jalur_evakuasi")
        .insert(payload)
        .select("*")
        .single();
      if (error || !data) {
        throw new Error(error?.message || "Gagal membuat panah jalur evakuasi.");
      }
      const created = data as JalurEvakuasi;
      setJalurEvakuasiList((prev) =>
        [...prev.filter((x) => x.id !== created.id), created].sort(
          (a, b) => a.urutan - b.urutan
        )
      );
      return created;
    },
    []
  );

  const updateJalurEvakuasi = useCallback(
    async (
      id: string,
      input: Partial<JalurEvakuasiInput>
    ): Promise<JalurEvakuasi> => {
      const patch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (input.kegiatan_id !== undefined) patch.kegiatan_id = input.kegiatan_id;
      if (input.nama_jalur !== undefined)
        patch.nama_jalur = input.nama_jalur.trim().toUpperCase();
      if (input.start_lat !== undefined) patch.start_lat = input.start_lat;
      if (input.start_lng !== undefined) patch.start_lng = input.start_lng;
      if (input.end_lat !== undefined) patch.end_lat = input.end_lat;
      if (input.end_lng !== undefined) patch.end_lng = input.end_lng;
      if (input.posisi_kartu !== undefined) patch.posisi_kartu = input.posisi_kartu;
      if (input.urutan !== undefined) patch.urutan = input.urutan;
      if (input.warna !== undefined) patch.warna = input.warna;
      if (input.catatan !== undefined)
        patch.catatan = input.catatan?.trim() || null;
      if (input.scale !== undefined) {
        patch.scale =
          typeof input.scale === "number" && Number.isFinite(input.scale)
            ? Math.max(0.4, Math.min(2.5, input.scale))
            : 1.0;
      }
      if (input.rs_terdekat !== undefined) {
        patch.rs_terdekat = Array.isArray(input.rs_terdekat)
          ? input.rs_terdekat
              .map((r) => ({
                nama: String(r.nama ?? "").trim(),
                jarak: String(r.jarak ?? "").trim(),
              }))
              .filter((r) => r.nama.length > 0)
          : [];
      }

      const { data, error } = await supabaseRef.current
        .from("jalur_evakuasi")
        .update(patch)
        .eq("id", id)
        .select("*")
        .single();
      if (error || !data) {
        throw new Error(error?.message || "Gagal memperbarui jalur evakuasi.");
      }
      const updated = data as JalurEvakuasi;
      setJalurEvakuasiList((prev) =>
        prev
          .map((x) => (x.id === updated.id ? updated : x))
          .sort((a, b) => a.urutan - b.urutan)
      );
      return updated;
    },
    []
  );

  const deleteJalurEvakuasi = useCallback(async (id: string) => {
    const { error } = await supabaseRef.current
      .from("jalur_evakuasi")
      .delete()
      .eq("id", id);
    if (error) {
      throw new Error(error.message);
    }
    setJalurEvakuasiList((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const createJalurPipaGas = useCallback(
    async (input: JalurPipaGasInput): Promise<JalurPipaGas> => {
      if (!Array.isArray(input.coordinates) || input.coordinates.length < 2) {
        throw new Error("Jalur pipa gas harus memiliki minimal 2 titik koordinat.");
      }
      const { data, error } = await supabaseRef.current
        .from("jalur_pipa_gas")
        .insert({
          nama_jalur: input.nama_jalur.trim(),
          operator: input.operator?.trim() || null,
          tekanan: input.tekanan || "menengah",
          diameter: input.diameter?.trim() || null,
          keterangan: input.keterangan?.trim() || null,
          coordinates: input.coordinates,
          created_by: adminProfile.id,
        })
        .select("*")
        .single();
      if (error || !data) {
        throw new Error(error?.message || "Gagal menyimpan jalur pipa gas.");
      }
      const created = data as JalurPipaGas;
      setJalurPipaGasList((prev) =>
        prev.some((x) => x.id === created.id) ? prev : [created, ...prev]
      );
      return created;
    },
    [adminProfile.id]
  );

  const createBulkJalurPipaGas = useCallback(
    async (inputs: JalurPipaGasInput[]): Promise<JalurPipaGas[]> => {
      const validRows = inputs
        .filter((i) => Array.isArray(i.coordinates) && i.coordinates.length >= 2)
        .map((i) => ({
          nama_jalur: i.nama_jalur.trim() || "Jalur Pipa Gas",
          operator: i.operator?.trim() || null,
          tekanan: i.tekanan || "menengah",
          diameter: i.diameter?.trim() || null,
          keterangan: i.keterangan?.trim() || null,
          coordinates: i.coordinates,
          created_by: adminProfile.id,
        }));

      if (validRows.length === 0) {
        throw new Error("Tidak ada jalur pipa gas valid untuk diimpor.");
      }

      const inserted: JalurPipaGas[] = [];
      const CHUNK_SIZE = 100;
      for (let i = 0; i < validRows.length; i += CHUNK_SIZE) {
        const chunk = validRows.slice(i, i + CHUNK_SIZE);
        const { data, error } = await supabaseRef.current
          .from("jalur_pipa_gas")
          .insert(chunk)
          .select("*");
        if (error) {
          throw new Error(error.message || "Gagal mengimpor sebagian jalur pipa gas.");
        }
        if (data) {
          inserted.push(...(data as JalurPipaGas[]));
        }
      }

      if (inserted.length > 0) {
        setJalurPipaGasList((prev) => {
          const existingIds = new Set(prev.map((x) => x.id));
          const fresh = inserted.filter((x) => !existingIds.has(x.id));
          return [...fresh, ...prev];
        });
      }
      return inserted;
    },
    [adminProfile.id]
  );

  const updateJalurPipaGas = useCallback(
    async (
      id: string,
      input: Partial<JalurPipaGasInput>
    ): Promise<JalurPipaGas> => {
      const patch: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };
      if (input.nama_jalur !== undefined) patch.nama_jalur = input.nama_jalur.trim();
      if (input.operator !== undefined) patch.operator = input.operator?.trim() || null;
      if (input.tekanan !== undefined) patch.tekanan = input.tekanan;
      if (input.diameter !== undefined) patch.diameter = input.diameter?.trim() || null;
      if (input.keterangan !== undefined)
        patch.keterangan = input.keterangan?.trim() || null;
      if (input.coordinates !== undefined) patch.coordinates = input.coordinates;

      const { data, error } = await supabaseRef.current
        .from("jalur_pipa_gas")
        .update(patch)
        .eq("id", id)
        .select("*")
        .single();

      if (error || !data) {
        throw new Error(error?.message || "Gagal memperbarui jalur pipa gas.");
      }
      const updated = data as JalurPipaGas;
      setJalurPipaGasList((prev) =>
        prev.map((x) => (x.id === updated.id ? updated : x))
      );
      return updated;
    },
    []
  );

  const deleteJalurPipaGas = useCallback(async (id: string) => {
    const { error } = await supabaseRef.current
      .from("jalur_pipa_gas")
      .delete()
      .eq("id", id);
    if (error) {
      throw new Error(error.message);
    }
    setJalurPipaGasList((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const syncRsDinkes = useCallback(async () => {
    const res = await fetch("/api/admin/sync-rs-dinkes", {
      method: "POST",
      headers: { Accept: "application/json" },
    });
    const data = (await res.json()) as {
      ok?: boolean;
      error?: string;
      total?: number;
      rsPemerintah?: number;
      rsSwasta?: number;
      rejected?: number;
    };
    if (!res.ok || !data.ok) {
      throw new Error(data.error || "Gagal menyinkronkan data RS Dinkes.");
    }
    await refreshAll();
    return {
      total: Number(data.total ?? 0),
      rsPemerintah: Number(data.rsPemerintah ?? 0),
      rsSwasta: Number(data.rsSwasta ?? 0),
      rejected: Number(data.rejected ?? 0),
    };
  }, [refreshAll]);

  const contextValue = useMemo<AdminContextValue>(
    () => ({
      adminProfile,
      officers,
      onlineOfficers,
      radarZones,
      tmaList,
      titikRujukan,
      kegiatanPlotingList,
      plotingItems,
      jalurEvakuasiList,
      jalurPipaGasList,
      realtimeStatus,
      lastRefreshedAt,
      refreshing,
      nowMs,
      requestingLocId,
      refreshAll,
      requestOfficerLocation,
      forceOfficerOffline,
      fetchOfficerRoute,
      saveConcentricRadarGroup,
      toggleRadarPublish,
      deleteRadarZone,
      createTitikRujukan,
      updateTitikRujukan,
      deleteTitikRujukan,
      createKegiatanPloting,
      updateKegiatanPloting,
      toggleKegiatanPublish,
      deleteKegiatanPloting,
      createPlotingItem,
      updatePlotingItem,
      deletePlotingItem,
      createJalurEvakuasi,
      updateJalurEvakuasi,
      deleteJalurEvakuasi,
      createJalurPipaGas,
      createBulkJalurPipaGas,
      updateJalurPipaGas,
      deleteJalurPipaGas,
      syncRsDinkes,
      createOfficerAccount,
      logout,
    }),
    [
      adminProfile,
      officers,
      onlineOfficers,
      radarZones,
      tmaList,
      titikRujukan,
      kegiatanPlotingList,
      plotingItems,
      jalurEvakuasiList,
      jalurPipaGasList,
      realtimeStatus,
      lastRefreshedAt,
      refreshing,
      nowMs,
      requestingLocId,
      refreshAll,
      requestOfficerLocation,
      forceOfficerOffline,
      fetchOfficerRoute,
      saveConcentricRadarGroup,
      toggleRadarPublish,
      deleteRadarZone,
      createTitikRujukan,
      updateTitikRujukan,
      deleteTitikRujukan,
      createKegiatanPloting,
      updateKegiatanPloting,
      toggleKegiatanPublish,
      deleteKegiatanPloting,
      createPlotingItem,
      updatePlotingItem,
      deletePlotingItem,
      createJalurEvakuasi,
      updateJalurEvakuasi,
      deleteJalurEvakuasi,
      createJalurPipaGas,
      createBulkJalurPipaGas,
      updateJalurPipaGas,
      deleteJalurPipaGas,
      syncRsDinkes,
      createOfficerAccount,
      logout,
    ]
  );

  return (
    <AdminContext.Provider value={contextValue}>
      {children}
    </AdminContext.Provider>
  );
}

export function useAdminData() {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error("useAdminData must be used inside AdminProvider");
  }
  return ctx;
}
