"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Lock,
  Mail,
  Radio,
  User,
  Users,
} from "lucide-react";
import BrandLogo from "@/components/common/BrandLogo";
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

      if (profile?.role === "admin") {
        router.replace("/admin");
      } else {
        await supabase
          .from("profiles")
          .update({
            is_online: true,
            last_seen: new Date().toISOString(),
          })
          .eq("id", authData.user.id);
        router.replace("/petugas");
      }
      router.refresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Terjadi kesalahan saat autentikasi."
      );
      setLoading(false);
    }
  };

  return (
    <div className="panel-enter w-full max-w-md rounded-2xl border border-zinc-800/90 bg-zinc-950/90 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
      <div className="mb-6 flex items-center justify-between">
        <BrandLogo size="lg" />
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
          <Radio className="h-3 w-3 animate-pulse" />
          LIVE
        </span>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-900/70 p-1">
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setErrorMsg(null);
          }}
          className={`btn-tactile rounded-lg py-2 text-xs font-semibold ${
            mode === "login"
              ? "bg-emerald-500 text-zinc-950 shadow"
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
          className={`btn-tactile rounded-lg py-2 text-xs font-semibold ${
            mode === "register"
              ? "bg-emerald-500 text-zinc-950 shadow"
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
          <>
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
                  placeholder="Contoh: B 1742 PHX / Tim TRC 1"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 py-2.5 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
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
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 py-2.5 pl-9 pr-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="Ambulans">Ambulans</option>
                  <option value="TRC">TRC (Tim Reaksi Cepat)</option>
                </select>
              </div>
            </div>
          </>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-medium text-zinc-300">
            Email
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
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 py-2.5 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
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
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900/90 py-2.5 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading
            ? "Memproses..."
            : mode === "login"
              ? "Masuk ke Sistem"
              : "Daftar & Mulai Tugas"}
        </button>
      </form>
    </div>
  );
}
