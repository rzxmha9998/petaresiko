export function getSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  const isConfigured =
    Boolean(url && anonKey) &&
    !url?.includes("your-project-id") &&
    !anonKey?.includes("your-supabase-anon-key");

  return {
    url: url ?? "",
    anonKey: anonKey ?? "",
    isConfigured,
  };
}
