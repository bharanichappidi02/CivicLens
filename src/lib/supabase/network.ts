import { ipv4Fetch } from "@/lib/network/ipv4-fetch";

// Scope the IPv4 fallback to Supabase calls on networks with broken IPv6 routing.
export const supabaseFetch = process.env.SUPABASE_FORCE_IPV4 === "true" ? ipv4Fetch : undefined;
