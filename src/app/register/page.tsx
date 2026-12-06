import type { Metadata } from "next";
import { AuthPage } from "@/components/auth/auth-page";

export const metadata: Metadata = { title: "Create an account | CivicLens" };
export const dynamic = "force-dynamic";

export default function RegisterPage() {
  return <AuthPage mode="register" />;
}
