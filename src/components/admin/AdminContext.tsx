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
  LokasiPetugas,
  OfficerTrackingState,
  Profile,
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

interface AdminContextValue {
  adminProfile: Profile;
  officers: OfficerTrackingState[];
  onlineOfficers: OfficerTrackingState[];
  radarZones: ZonaRisiko[];
  tmaList: TmaBanjir[];
  titikRujukan: TitikRujukan[];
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
  deleteRadarZone: (zone: ZonaRisiko) => Promise<void>;
  createTitikRujukan: (input: TitikRujukanInput) => Promise<TitikRujukan>;
  updateTitikRujukan: (id: string, input: Partial<TitikRujukanInput>) => Promise<TitikRujukan>;
  deleteTitikRujukan: (id: string) => Promise<void>;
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
    unit: "Ambulans" | "TRC";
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
  const [realtimeStatus, setRealtimeStatus] = useState<"connecting" | "connected" | "error">("connecting");
  const [lastRefreshedAt, setLastRefreshedAt] = useState<string>(() => new Date().toISOString());
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [requestingLocId, setRequestingLocId] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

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
      setLastRefreshedAt(new Date().toISOString());
    } finally {
      setRefreshing(false);
    }
  }, []);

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

    const channel = supabase
      .channel("admin-peta-resiko-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "officer_live_positions" },
        (payload) => {
          if (payload.eventType === "DELETE") return;
          const loc = payload.new as LokasiPetugas;
          setOfficers((prev) =>
            prev.map((o) =>
              o.profile.id === loc.petugas_id ? { ...o, latestLocation: loc } : o
            )
          );
          setLastRefreshedAt(new Date().toISOString());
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
      unit: "Ambulans" | "TRC";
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

  return (
    <AdminContext.Provider
      value={{
        adminProfile,
        officers,
        onlineOfficers,
        radarZones,
        tmaList,
        titikRujukan,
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
        deleteRadarZone,
        createTitikRujukan,
        updateTitikRujukan,
        deleteTitikRujukan,
        syncRsDinkes,
        createOfficerAccount,
        logout,
      }}
    >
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
