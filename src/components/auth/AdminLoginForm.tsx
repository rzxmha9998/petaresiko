"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { animate, stagger } from "animejs";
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
  const cardRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const registerGroupRef = useRef<HTMLDivElement | null>(null);
  const submitBtnRef = useRef<HTMLButtonElement | null>(null);

  const [mode, setMode] = useState<"login" | "register">("login");
  const [namaLengkap, setNamaLengkap] = useState("");
  const [unitTim, setUnitTim] = useState<"TRC" | "Ambulans" | "TRC Ranger">("TRC");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Stagger entrance halus (GPU-accelerated transform & opacity saja)
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    const animCard = animate(card, {
      opacity: [0, 1],
      scale: [0.97, 1],
      translateY: [16, 0],
      duration: 420,
      ease: "outCubic",
    });

    const items = card.querySelectorAll("[data-login-stagger]");
    const animItems = animate(items, {
      opacity: [0, 1],
      translateY: [12, 0],
      duration: 380,
      delay: stagger(55, { start: 80 }),
      ease: "outCubic",
    });

    return () => {
      animCard.pause();
      animItems.pause();
    };
  }, []);

  // Sliding pill animation saat berpindah tab Masuk <-> Daftar Petugas
  useEffect(() => {
    const pill = pillRef.current;
    if (pill) {
      animate(pill, {
        translateX: mode === "login" ? "0%" : "100%",
        duration: 260,
        ease: "outCubic",
      });
    }

    if (mode === "register" && registerGroupRef.current) {
      const fields = registerGroupRef.current.querySelectorAll("[data-reg-field]");
      animate(fields, {
        opacity: [0, 1],
        translateY: [10, 0],
        duration: 280,
        delay: stagger(50),
        ease: "outCubic",
      });
    }
  }, [mode]);

  const pulseButton = (el: HTMLElement | null) => {
    if (!el) return;
    animate(el, {
      scale: [0.97, 1],
      duration: 180,
      ease: "outCubic",
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    pulseButton(submitBtnRef.current);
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
    <div
      ref={cardRef}
      className="glass-panel w-full max-w-md rounded-2xl p-6 shadow-2xl sm:p-8"
      style={{ opacity: 0 }}
    >
      <div
        data-login-stagger
        className="mb-6 flex flex-col items-center text-center"
      >
        <BrandLogo size="md" showSubtitle tone="dark" />
        <p className="mt-2.5 text-xs text-zinc-300">
          Masuk ke Portal SiagaGIS dengan akun Admin atau Petugas PK3D DKI Jakarta
        </p>
      </div>

      {/* Mode Switcher dengan Sliding Pill (translateX) */}
      <div
        data-login-stagger
        className="relative mb-5 grid grid-cols-2 rounded-xl border border-white/15 bg-black/40 p-1"
      >
        <span
          ref={pillRef}
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-lg bg-white/15 shadow-sm"
        />
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setErrorMsg(null);
          }}
          className={`relative z-10 cursor-pointer rounded-lg py-2 text-xs font-semibold transition-colors ${
            mode === "login"
              ? "text-white"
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
          className={`relative z-10 cursor-pointer rounded-lg py-2 text-xs font-semibold transition-colors ${
            mode === "register"
              ? "text-white"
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
          <div ref={registerGroupRef} className="space-y-3.5">
            <div data-reg-field>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Nama Lengkap / Call Sign
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  required
                  value={namaLengkap}
                  onChange={(e) => setNamaLengkap(e.target.value)}
                  placeholder="Contoh: Ambulans 01 - Budi"
                  className="login-field w-full rounded-xl border border-slate-300/90 bg-white/95 py-2.5 pl-9 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25"
                />
              </div>
            </div>

            <div data-reg-field>
              <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                Unit Tim
              </label>
              <select
                value={unitTim}
                onChange={(e) =>
                  setUnitTim(e.target.value as "TRC" | "Ambulans" | "TRC Ranger")
                }
                className="w-full rounded-xl border border-slate-300/90 bg-white/95 px-3 py-2.5 text-xs font-semibold text-slate-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25"
              >
                <option value="TRC" className="bg-white text-slate-900">
                  TRC (Tim Reaksi Cepat)
                </option>
                <option value="TRC Ranger" className="bg-white text-slate-900">
                  TRC Ranger (Motor Reaksi Cepat)
                </option>
                <option value="Ambulans" className="bg-white text-slate-900">
                  Ambulans PK3D
                </option>
              </select>
            </div>
          </div>
        )}

        <div data-login-stagger>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
            Email Operasional
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@pk3d-jakarta.go.id"
              className="login-field w-full rounded-xl border border-slate-300/90 bg-white/95 py-2.5 pl-9 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25"
            />
          </div>
        </div>

        <div data-login-stagger>
          <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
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
              className="login-field w-full rounded-xl border border-slate-300/90 bg-white/95 py-2.5 pl-9 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/25"
            />
          </div>
        </div>

        <button
          ref={submitBtnRef}
          data-login-stagger
          type="submit"
          disabled={loading}
          className="mt-2 flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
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
