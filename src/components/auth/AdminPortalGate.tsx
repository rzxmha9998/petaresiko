"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { animate } from "animejs";
import { CheckCircle2 } from "lucide-react";
import AuroraSkyCanvas from "@/components/auth/AuroraSkyCanvas";
import AdminLoginForm from "@/components/auth/AdminLoginForm";

interface AdminPortalGateProps {
  isSupabaseConfigured: boolean;
}

export default function AdminPortalGate({
  isSupabaseConfigured,
}: AdminPortalGateProps) {
  const router = useRouter();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const gateCardRef = useRef<HTMLDivElement | null>(null);
  const [enteringRole, setEnteringRole] = useState<"admin" | "petugas" | null>(
    null
  );

  useEffect(() => {
    if (!enteringRole) return;
    if (wrapperRef.current) {
      animate(wrapperRef.current, {
        opacity: [1, 0],
        scale: [1, 0.96],
        duration: 260,
        ease: "outCubic",
      });
    }
    if (gateCardRef.current) {
      animate(gateCardRef.current, {
        opacity: [0, 1],
        scale: [0.94, 1],
        translateY: [10, 0],
        duration: 300,
        ease: "outCubic",
      });
    }
  }, [enteringRole]);

  const handleAuthenticated = (role: "admin" | "petugas") => {
    setEnteringRole(role);
    setTimeout(() => {
      router.replace(role === "admin" ? "/admin" : "/petugas");
      router.refresh();
    }, 420);
  };

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(2rem+env(safe-area-inset-top))]">
      <AuroraSkyCanvas />

      {enteringRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/88 backdrop-blur-md">
          <div
            ref={gateCardRef}
            className="glass-panel flex flex-col items-center gap-4 rounded-2xl px-8 py-7 text-center shadow-2xl"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
              <CheckCircle2 className="h-6 w-6 animate-pulse" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide text-zinc-100">
                Akses Terverifikasi
              </div>
              <div className="mt-1 text-xs text-zinc-400">
                {enteringRole === "admin"
                  ? "Membuka Dashboard Operasional SiagaGIS..."
                  : "Mengaktifkan Pelacakan GPS Petugas SiagaGIS..."}
              </div>
            </div>
          </div>
        </div>
      )}

      <div ref={wrapperRef} className="relative z-10 flex w-full justify-center">
        <AdminLoginForm
          isSupabaseConfigured={isSupabaseConfigured}
          onAuthenticated={handleAuthenticated}
        />
      </div>
    </main>
  );
}
