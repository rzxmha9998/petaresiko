"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Lock,
  Mail,
  Radar,
  ShieldCheck,
  User,
  Users,
  Waves,
} from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import RadarLogoPlayer from "@/components/auth/RadarLogoPlayer";
import { createClient } from "@/lib/supabase/client";

interface LoginFormProps {
  isSupabaseConfigured: boolean;
}

export default function LoginForm({ isSupabaseConfigured }: LoginFormProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [namaLengkap, setNamaLengkap] = useState("");
  const [unitTim, setUnitTim] = useState<"TRC" | "Ambulans">("TRC");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [enteringRole, setEnteringRole] = useState<"admin" | "petugas" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!isSupabaseConfigured) {
      setErrorMsg(
        "Environment Supabase belum dikonfigurasi. Lengkapi NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY terlebih dahulu."
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();

      if (mode === "register") {
        const cleanEmail = email.trim();
        const { error: regError } = await supabase.rpc("register_petugas", {
          p_email: cleanEmail,
          p_password: password,
          p_nama: namaLengkap.trim() || cleanEmail.split("@")[0],
          p_unit: unitTim,
        });

        if (regError) {
          setErrorMsg(regError.message);
          setLoading(false);
          return;
        }
      }

      const { data: authData, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (signInError || !authData.user) {
        setErrorMsg(
          signInError?.message ?? "Gagal masuk. Periksa email dan password Anda."
        );
        setLoading(false);
        return;
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", authData.user.id)
        .maybeSingle();

      const targetRole: "admin" | "petugas" =
        profile?.role === "admin" ? "admin" : "petugas";

      if (targetRole === "petugas") {
        await supabase
          .from("profiles")
          .update({
            is_online: true,
            last_seen: new Date().toISOString(),
          })
          .eq("id", authData.user.id);
      }

      setEnteringRole(targetRole);
      setTimeout(() => {
        router.replace(targetRole === "admin" ? "/admin" : "/petugas");
        router.refresh();
      }, 480);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Terjadi kesalahan saat autentikasi."
      );
      setLoading(false);
    }
  };

  return (
    <>
      {enteringRole && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090b0f] transition-opacity duration-300">
          <div className="modal-enter flex flex-col items-center gap-4 rounded-2xl border border-zinc-800 bg-[#11151d] px-8 py-7 text-center shadow-2xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
              <CheckCircle2 className="h-6 w-6 animate-pulse" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide text-zinc-100">
                Akses Terverifikasi
              </div>
              <div className="mt-1 text-xs text-zinc-400">
                {enteringRole === "admin"
                  ? "Membuka Command Center Peta Risiko..."
                  : "Mengaktifkan Pelacakan GPS Petugas..."}
              </div>
            </div>
          </div>
        </div>
      )}

      <div
        className={`panel-enter grid w-full max-w-4xl overflow-hidden rounded-2xl border border-zinc-800 bg-[#11151d] shadow-2xl transition-all duration-500 lg:grid-cols-12 ${
          enteringRole ? "scale-[0.98] opacity-0" : "scale-100 opacity-100"
        }`}
      >
        {/* Left Identity Panel */}
        <div className="flex flex-col justify-between border-b border-zinc-800 bg-[#0d1118] p-6 sm:p-8 lg:col-span-5 lg:border-b-0 lg:border-r">
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-2">
              <BrandLogo size="md" />
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live
              </span>
            </div>

            <div className="flex justify-center py-2">
              <RadarLogoPlayer />
            </div>

            <div>
              <h1 className="text-base font-bold tracking-tight text-zinc-100">
                Command Center Peta Risiko
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                Sistem pemantauan pergerakan unit PK3D, status TMA pintu air, dan
                zona radar bahaya wilayah DKI Jakarta secara real-time.
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-2 border-t border-zinc-800/80 pt-4 text-[11px] text-zinc-400">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>Pelacakan GPS petugas real-time &amp; arah hadap</span>
            </div>
            <div className="flex items-center gap-2">
              <Waves className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              <span>Pantauan TMA Jakarta, Katulampa &amp; Tangerang</span>
            </div>
            <div className="flex items-center gap-2">
              <Radar className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>Pemetaan zona risiko &amp; radar 3 cincin konsentris</span>
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="flex flex-col justify-center p-6 sm:p-8 lg:col-span-7">
          <div className="mb-6">
            <div className="text-[11px] font-semibold uppercase tracking-widest text-zinc-500">
              Otentikasi Personel
            </div>
            <h2 className="mt-1 text-xl font-bold tracking-tight text-zinc-100">
              {mode === "login" ? "Masuk ke Sistem" : "Registrasi Akun Petugas"}
            </h2>
          </div>

          <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-[#0b0e14] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setErrorMsg(null);
              }}
              className={`btn-tactile cursor-pointer rounded-lg py-2 text-xs font-semibold ${
                mode === "login"
                  ? "bg-zinc-100 text-zinc-950 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Masuk Akun
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setErrorMsg(null);
              }}
              className={`btn-tactile cursor-pointer rounded-lg py-2 text-xs font-semibold ${
                mode === "register"
                  ? "bg-zinc-100 text-zinc-950 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Daftar Petugas
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Nama Lengkap / Call Sign
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      required
                      value={namaLengkap}
                      onChange={(e) => setNamaLengkap(e.target.value)}
                      placeholder="B 1742 PHX / TRC 1"
                      className="w-full rounded-xl border border-zinc-800 bg-[#0b0e14] py-2.5 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                    Unit Tim
                  </label>
                  <div className="relative">
                    <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                    <select
                      value={unitTim}
                      onChange={(e) =>
                        setUnitTim(e.target.value as "TRC" | "Ambulans")
                      }
                      className="w-full rounded-xl border border-zinc-800 bg-[#0b0e14] py-2.5 pl-9 pr-3 text-sm text-zinc-100 focus:border-zinc-500 focus:outline-none"
                    >
                      <option value="Ambulans">Ambulans</option>
                      <option value="TRC">TRC (Tim Reaksi Cepat)</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Email Dinas
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="petugas@pk3d.jakarta.go.id"
                  className="w-full rounded-xl border border-zinc-800 bg-[#0b0e14] py-2.5 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-zinc-300">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full rounded-xl border border-zinc-800 bg-[#0b0e14] py-2.5 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || enteringRole !== null}
              className="btn-tactile flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>
                {loading
                  ? "Memverifikasi..."
                  : mode === "login"
                    ? "Masuk ke Sistem"
                    : "Daftar & Mulai Tugas"}
              </span>
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
