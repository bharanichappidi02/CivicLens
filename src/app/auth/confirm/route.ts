import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token_hash");
  const code = searchParams.get("code");
  const supabase = token || code ? await getSupabaseServerClient() : null;
  let destination = "/login?confirmation=failed";

  if (supabase && token) {
    const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: token });
    if (!error) destination = "/dashboard";
  } else if (supabase && code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) destination = "/dashboard";
  }

  return new Response(null, {
    status: 303,
    headers: { Location: destination, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
