"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { supabaseFetch } from "@/lib/supabase/network";

type AuthMode = "login" | "register";

export type AuthState = {
  error?: string;
  notice?: string;
  fields?: { email?: string; password?: string };
};

async function getConfirmationUrl() {
  const origin = URL.parse((await headers()).get("origin") ?? "");
  if (origin && ["http:", "https:"].includes(origin.protocol)) {
    return new URL("/auth/confirm", origin).href;
  }
}

export async function authenticate(
  mode: AuthMode,
  _previous: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const emailInput = formData.get("email");
  const password = formData.get("password");
  const email = typeof emailInput === "string" ? emailInput.trim() : "";
  const fields: NonNullable<AuthState["fields"]> = {};

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fields.email = "Enter a valid email address.";
  }
  if (typeof password !== "string" || !password) {
    fields.password = "Enter your password.";
  } else if (mode === "register" && (password.length < 8 || new TextEncoder().encode(password).length > 72)) {
    fields.password = "Use at least 8 characters and no more than 72 bytes.";
  }
  if (fields.email || fields.password || typeof password !== "string") return { fields };

  const supabase = await getSupabaseServerClient();
  if (!supabase) return { error: "Account access is unavailable. Please try again later." };

  if (mode === "register") {
    const emailRedirectTo = await getConfirmationUrl();
    const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo } });
    if (error) {
      if (error.code === "weak_password") return { fields: { password: "Choose a stronger password." } };
      if (error.code === "email_address_not_authorized") {
        return { error: "This development project can send confirmation emails to project team members only." };
      }
      if (error.code === "over_email_send_rate_limit") {
        return { error: "The confirmation email limit has been reached. Check your inbox for an earlier link or try again later." };
      }
      if (error.code === "user_already_exists") {
        return { notice: "If you can register with this address, you’ll receive a confirmation link. If you already have an account, sign in." };
      }
      return { error: "We couldn’t create your account. Please try again shortly." };
    }
    if (!data.session) return { notice: "Check your email for a confirmation link. If you already have an account, sign in." };
  } else {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      if (error.code === "email_not_confirmed") return { error: "Confirm your email address before signing in." };
      if (error.code === "invalid_credentials") return { error: "The email or password is incorrect." };
      return { error: "We couldn’t sign you in. Please try again shortly." };
    }
  }

  redirect("/dashboard");
}

export async function signInWithGoogle() {
  const config = getSupabaseConfig();
  const supabase = await getSupabaseServerClient();
  const redirectTo = await getConfirmationUrl();
  if (!config || !supabase || !redirectTo) redirect("/login?google=failed");

  let enabled: boolean | undefined;
  try {
    const response = await (supabaseFetch ?? fetch)(new URL("/auth/v1/settings", config.url), {
      headers: { apikey: config.key },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (response.ok) {
      const settings: { external?: { google?: boolean } } = await response.json();
      enabled = settings.external?.google;
    }
  } catch {
    // The settings endpoint may be unavailable even when authorization works.
  }
  if (enabled === false) redirect("/login?google=unavailable");

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data.url) redirect("/login?google=failed");

  redirect(data.url);
}

export async function signOut() {
  const supabase = await getSupabaseServerClient();
  if (supabase) {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) redirect("/dashboard?signout=failed");
  }
  redirect("/login");
}
