"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
  const [enteringRole, setEnteringRole] = useState<"admin" | "petugas" | null>(
    null
  );

  const handleAuthenticated = (role: "admin" | "petugas") => {
    setEnteringRole(role);
    setTimeout(() => {
      router.replace(role === "admin" ? "/admin" : "/petugas");
      router.refresh();
    }, 420);
  };

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-8">
      <AuroraSkyCanvas />

      {enteringRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#070a10]/85 backdrop-blur-md">
          <div className="modal-enter glass-panel flex flex-col items-center gap-4 rounded-2xl px-8 py-7 text-center shadow-2xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400">
              <CheckCircle2 className="h-6 w-6 animate-pulse" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide text-zinc-100">
                Akses Terverifikasi
              </div>
              <div className="mt-1 text-xs text-zinc-400">
                {enteringRole === "admin"
                  ? "Membuka Dashboard Operasional Peta Risiko..."
                  : "Mengaktifkan Pelacakan GPS Petugas..."}
              </div>
            </div>
          </div>
        </div>
      )}

      <div
        className={`relative z-10 flex w-full justify-center transition-all duration-300 ${
          enteringRole ? "scale-[0.98] opacity-0" : "scale-100 opacity-100"
        }`}
      >
        <AdminLoginForm
          isSupabaseConfigured={isSupabaseConfigured}
          onAuthenticated={handleAuthenticated}
        />
      </div>
    </main>
  );
}
