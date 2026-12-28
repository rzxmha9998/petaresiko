import { Suspense } from "react";
import AdminLiveMapView from "@/components/admin/AdminLiveMapView";

export default function AdminPetaPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-full w-full items-center justify-center bg-[#090b0f] text-sm text-zinc-400">
          Memuat Peta Live...
        </div>
      }
    >
      <AdminLiveMapView />
    </Suspense>
  );
}
