import { z } from "zod";
import { getCitizen } from "@/lib/auth/session";
import { ipv4Fetch } from "@/lib/network/ipv4-fetch";
import { parseCoordinates } from "@/lib/reports/coordinates";
import { civicRequestUnavailable, withCivicRequest } from "@/lib/security/civic-request";
import { readBoundedJson } from "@/lib/security/request-body.mjs";

const point = z.object({
  geometry: z.object({ type: z.literal("Point"), coordinates: z.array(z.number()).min(2) }),
  properties: z.object({
    name: z.string().optional(), street: z.string().optional(), housenumber: z.string().optional(),
    district: z.string().optional(), city: z.string().optional(), county: z.string().optional(),
    state: z.string().optional(), postcode: z.string().optional(), country: z.string().optional(),
  }),
});

async function requestLocations(url: URL, limit: number, signal: AbortSignal) {
  url.searchParams.set("limit", String(limit));
  const requestMap = process.env.PHOTON_FORCE_IPV4 === "true" ? ipv4Fetch : fetch;
  const response = await requestMap(url, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
  });
  if (!response.ok) throw new Error("Map search failed");
  const { features } = z.object({ features: z.array(z.unknown()) }).parse(await response.json());
  return features.slice(0, limit).flatMap((feature) => {
    const parsed = point.safeParse(feature);
    if (!parsed.success) return [];
    const { geometry, properties } = parsed.data;
    const [longitude, latitude] = geometry.coordinates;
    const coordinates = parseCoordinates(latitude, longitude);
    const { name, street, housenumber, district, city, county, state, postcode, country } = properties;
    const address = street ? [housenumber, street].filter(Boolean).join(" ") : undefined;
    const parts = [name, address, district, city || county, state, postcode, country].flatMap(value =>
      value?.trim() ? [value.trim()] : [],
    );
    const label = Array.from(new Map(parts.map(part => [part.toLowerCase(), part])).values()).join(", ").slice(0, 250);
    return coordinates && label.length >= 3 ? [{ label, ...coordinates }] : [];
  });
}

const noStore = { headers: { "Cache-Control": "no-store" } };

export async function GET(request: Request) {
  const citizen = await getCitizen();
  if (!citizen) return Response.json({ error: "Sign in to search for a location." }, { status: 401 });

  const query = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (query.length < 3 || query.length > 250) return Response.json({ suggestions: [] });

  return withCivicRequest(citizen.userId, "location-search", async () => {
    try {
      const url = new URL(process.env.PHOTON_SEARCH_URL || "https://photon.komoot.io/api/");
      url.searchParams.set("q", query);
      const suggestions = await requestLocations(url, 5, request.signal);
      return Response.json({ suggestions }, noStore);
    } catch {
      return civicRequestUnavailable(503, { error: "Map suggestions are unavailable. You can still enter the location manually." });
    }
  }, civicRequestUnavailable);
}

export async function POST(request: Request) {
  const citizen = await getCitizen();
  if (!citizen) return Response.json({ error: "Sign in to look up an address." }, { status: 401 });

  const body = await readBoundedJson(request);
  const coordinates = parseCoordinates(body?.latitude, body?.longitude);
  if (!coordinates) return Response.json({ error: "Enter valid coordinates." }, { status: 400 });

  return withCivicRequest(citizen.userId, "reverse-geocoding", async () => {
    try {
      const searchUrl = new URL(process.env.PHOTON_SEARCH_URL || "https://photon.komoot.io/api/");
      const url = new URL(process.env.PHOTON_REVERSE_URL || "/reverse", searchUrl);
      url.searchParams.set("lat", String(coordinates.latitude));
      url.searchParams.set("lon", String(coordinates.longitude));
      const [address] = await requestLocations(url, 1, request.signal);
      return Response.json({ label: address?.label ?? null }, noStore);
    } catch {
      return civicRequestUnavailable(503, { error: "Address lookup is unavailable." });
    }
  }, civicRequestUnavailable);
}
