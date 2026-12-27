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
    <main className="tactical-grid relative flex min-h-screen items-center justify-center bg-[#090b0f] px-4 py-10">
      <div className="relative z-10 flex w-full justify-center">
        <LoginForm isSupabaseConfigured={isConfigured} />
      </div>
    </main>
  );
}
