import "server-only";

import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";
import type { Database } from "./database.types";
import { supabaseFetch } from "./network";

export function getTrustedSupabase() {
  const config = getSupabaseConfig();
  const url = process.env.CIVICLENS_TRUSTED_SUPABASE_URL;
  const key = process.env.CIVICLENS_SUPABASE_SECRET_KEY;
  if (!config || !url || url !== config.url || !key) return null;

  return createClient<Database>(url, key, {
    global: {
      fetch: (input, init) => {
        const timeout = AbortSignal.timeout(20_000);
        return (supabaseFetch ?? fetch)(input, {
          ...init, redirect: "error", signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
        });
      },
    },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
