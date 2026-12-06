import { isDemoDeployment } from "@/lib/demo/config";

export function getSupabaseConfig() {
  if (isDemoDeployment()) return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  return url && key ? { url, key } : null;
}
