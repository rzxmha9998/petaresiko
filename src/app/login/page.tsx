import { redirect } from "next/navigation";
import LoginForm from "@/components/auth/LoginForm";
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

  return (
    <main className="tactical-grid flex min-h-dvh items-center justify-center bg-[#090b0f] px-4 py-8">
      <LoginForm isSupabaseConfigured={isConfigured} />
    </main>
  );
}
