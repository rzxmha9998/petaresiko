"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowRight, Lock, Mail, User } from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
import { createClient } from "@/lib/supabase/client";

interface AdminLoginFormProps {
  isSupabaseConfigured: boolean;
  onAuthenticated: (role: "admin" | "petugas") => void;
}

export default function AdminLoginForm({
  isSupabaseConfigured,
  onAuthenticated,
}: AdminLoginFormProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [namaLengkap, setNamaLengkap] = useState("");
  const [unitTim, setUnitTim] = useState<"TRC" | "Ambulans">("TRC");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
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

      onAuthenticated(targetRole);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Terjadi kesalahan saat autentikasi."
      );
      setLoading(false);
    }
  };

  return (
    <div className="panel-enter glass-panel w-full max-w-md rounded-2xl p-6 shadow-2xl sm:p-8">
      <div className="mb-6 flex flex-col items-center text-center">
        <BrandLogo size="md" />
        <p className="mt-2.5 text-xs text-zinc-400">
          Masuk dengan akun Admin atau Petugas Lapangan PK3D DKI Jakarta
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/30 p-1">
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setErrorMsg(null);
          }}
          className={`btn-tactile cursor-pointer rounded-lg py-2 text-xs font-semibold ${
            mode === "login"
              ? "bg-white/10 text-white shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Masuk
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("register");
            setErrorMsg(null);
          }}
          className={`btn-tactile cursor-pointer rounded-lg py-2 text-xs font-semibold ${
            mode === "register"
              ? "bg-white/10 text-white shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          Daftar Petugas
        </button>
      </div>

      {errorMsg && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2.5 text-xs text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {mode === "register" && (
          <>
            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Nama Lengkap / Call Sign
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  required
                  value={namaLengkap}
                  onChange={(e) => setNamaLengkap(e.target.value)}
                  placeholder="Contoh: Ambulans 01 - Budi"
                  className="w-full rounded-xl border border-white/10 bg-black/35 py-2.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-400/60 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Unit Tim
              </label>
              <select
                value={unitTim}
                onChange={(e) =>
                  setUnitTim(e.target.value as "TRC" | "Ambulans")
                }
                className="w-full rounded-xl border border-white/10 bg-black/35 px-3 py-2.5 text-xs text-zinc-100 focus:border-sky-400/60 focus:outline-none"
              >
                <option value="TRC" className="bg-[#0b0f18]">
                  TRC (Tim Reaksi Cepat)
                </option>
                <option value="Ambulans" className="bg-[#0b0f18]">
                  Ambulans PK3D
                </option>
              </select>
            </div>
          </>
        )}

        <div>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Email Operasional
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@pk3d-jakarta.go.id"
              className="w-full rounded-xl border border-white/10 bg-black/35 py-2.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-400/60 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="password"
              required
              minLength={6}
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="w-full rounded-xl border border-white/10 bg-black/35 py-2.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-sky-400/60 focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-tactile mt-2 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          <span>
            {loading
              ? "Memverifikasi..."
              : mode === "login"
                ? "Masuk ke Sistem"
                : "Daftar & Aktifkan GPS"}
          </span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
