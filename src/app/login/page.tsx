import { redirect } from "next/navigation";
import AdminPortalGate from "@/components/auth/AdminPortalGate";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const { isConfigured } = getSupabaseEnv();

  if (isConfigured) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle();

      redirect(profile?.role === "admin" ? "/admin" : "/petugas");
    }
  }

  return <AdminPortalGate isSupabaseConfigured={isConfigured} />;
}
