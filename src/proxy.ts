import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { supabaseFetch } from "@/lib/supabase/network";
import { isDemoDeployment } from "@/lib/demo/config";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (isDemoDeployment()) {
    if (path === "/") return NextResponse.redirect(new URL("/demo", request.url));
    if (path !== "/demo") return new NextResponse(null, { status: 404 });
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  if (!/^\/(?:dashboard|admin|api\/admin)(?:\/|$)/.test(path) && path !== "/login" && path !== "/register") {
    return NextResponse.next();
  }
  const config = getSupabaseConfig();
  let response = NextResponse.next({ request });
  if (!config) return response;

  const supabase = createServerClient(config.url, config.key, {
    global: { fetch: supabaseFetch },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }

        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, { ...options, httpOnly: true });
        }
        for (const [name, value] of Object.entries(headers ?? {})) {
          response.headers.set(name, value);
        }
      },
    },
  });

  await supabase.auth.getClaims();
  return response;
}

export const config = {
  matcher: ["/((?!_next/static/|_next/image(?:/|$)|favicon\\.ico$).*)"],
};
