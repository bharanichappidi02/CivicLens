import type { Metadata } from "next";
import { AuthPage } from "@/components/auth/auth-page";

export const metadata: Metadata = { title: "Sign in | CivicLens" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { confirmation, google } = await searchParams;
  const googleError = google === "unavailable"
    ? "Google sign-in hasn’t been enabled for this CivicLens project yet."
    : google === "failed" ? "We couldn’t start Google sign-in. Please try again." : undefined;
  return <AuthPage mode="login" confirmationFailed={confirmation === "failed"} googleError={googleError} />;
}
