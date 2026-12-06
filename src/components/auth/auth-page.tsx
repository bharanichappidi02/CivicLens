import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { Card } from "@/components/ui/card";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { CredentialsForm } from "./credentials-form";
import { GoogleSignIn } from "./google-sign-in";

export function AuthPage({
  mode, confirmationFailed, googleError,
}: {
  mode: "login" | "register";
  confirmationFailed?: boolean;
  googleError?: string;
}) {
  const registering = mode === "register";

  return (
    <>
      <SiteHeader variant="account" />
      <main id="main" tabIndex={-1} className="mx-auto max-w-lg px-5 py-12 sm:py-20">
        <Card className="p-6 sm:p-9">
          <h1 className="font-serif text-4xl tracking-tight">{registering ? "Create your account" : "Sign in to CivicLens"}</h1>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            {registering ? "Submit reports and follow their status in your dashboard." : "Access your reports and check their status."}
          </p>
          {confirmationFailed && (
            <p role="alert" className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-800">
              We couldn’t complete sign-in. If you opened an email link, try it in the browser where you registered.
            </p>
          )}
          {googleError && <p role="alert" className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-800">{googleError}</p>}
          {getSupabaseConfig() ? (
            <>
              <GoogleSignIn />
              <p className="mt-6 text-center text-sm text-muted-foreground">or continue with email</p>
              <CredentialsForm mode={mode} />
            </>
          ) : (
            <p role="status" className="mt-6 rounded-lg bg-muted p-3 text-sm text-primary">
              Account access is unavailable. Please try again later.
            </p>
          )}
          <p className="mt-6 text-sm text-muted-foreground">
            {registering ? "Already have an account?" : "New to CivicLens?"}{" "}
            <Link href={registering ? "/login" : "/register"} className="rounded font-semibold text-primary underline underline-offset-4">
              {registering ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </Card>
      </main>
    </>
  );
}
