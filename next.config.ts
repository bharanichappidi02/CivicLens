import type { NextConfig } from "next";

if (process.env.CIVICLENS_DEPLOYMENT_MODE === "demo" && [
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  process.env.CIVICLENS_TRUSTED_SUPABASE_URL,
  process.env.CIVICLENS_SUPABASE_SECRET_KEY,
  process.env.OPENAI_API_KEY,
  process.env.GEMINI_API_KEY,
  process.env.CIVICLENS_ANALYSIS_SIGNING_KEY,
  process.env.CIVICLENS_PUBLIC_WARDS === "true",
  process.env.CIVICLENS_ISSUE_TRIAGE === "true",
].some(Boolean)) throw new Error("Demo deployment requires an empty live service configuration.");

const config: NextConfig = {
  serverExternalPackages: ["undici"],
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default config;
