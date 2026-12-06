import "server-only";

import { redirect } from "next/navigation";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function getCitizen() {
  const supabase = await getSupabaseServerClient();
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims.sub) return null;

  return { supabase, userId: data.claims.sub, email: data.claims.email };
}

export async function requireCitizen() {
  const citizen = await getCitizen();
  if (!citizen) redirect("/login");
  return citizen;
}
