import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "./config";
import type { Database } from "./database.types";
import { supabaseFetch } from "./network";

export async function getSupabaseServerClient() {
  const config = getSupabaseConfig();
  if (!config) return null;

  const store = await cookies();
  return createServerClient<Database>(config.url, config.key, {
    global: { fetch: supabaseFetch },
    cookies: {
      getAll: () => store.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            store.set(name, value, { ...options, httpOnly: true });
          }
        } catch {
          // Server Components can't write cookies. Proxy handles refresh there.
        }
      },
    },
  });
}
