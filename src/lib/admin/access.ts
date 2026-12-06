import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { getCitizen } from "@/lib/auth/session";

export const getAdminAccess = cache(async () => {
  const citizen = await getCitizen();
  if (!citizen) return { status: 401 } as const;

  const { data, error } = await citizen.supabase.rpc("is_civic_admin");
  if (error) return { status: 503 } as const;
  if (!data) return { status: 403 } as const;
  return { status: 200, ...citizen } as const;
});

export async function requireAdmin() {
  const access = await getAdminAccess();
  if (access.status === 401) redirect("/login");
  if (access.status === 403) redirect("/dashboard");
  if (access.status === 503) throw new Error("Administrator verification is unavailable.");
  return access.supabase;
}
