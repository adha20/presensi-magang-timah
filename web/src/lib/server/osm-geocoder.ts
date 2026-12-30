import { getOrLoadWithCache } from "@/lib/server/server-cache";

const DEFAULT_NOMINATIM_BASE_URL = "https://nominatim.openstreetmap.org";
const DEFAULT_OSM_USER_AGENT = "PT-Timah-Presensi-Magang/1.0 (ICT Non-ERP; https://pttimah.co.id)";
const DEFAULT_UPSTREAM_MIN_INTERVAL_MS = 1050;
const UPSTREAM_TIMEOUT_MS = 8000;
const OSM_CACHE_TTL_MS = 60 * 60 * 1000; // 1 jam sesuai kebijakan caching OSM/Nominatim

export const OSM_TILE_CONFIG = {
  provider: "openstreetmap" as const,
  tileTemplate: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  subdomains: [] as string[],
  minZoom: 3,
  maxZoom: 19,
  attribution: "© OpenStreetMap contributors",
  attributionUrl: "https://www.openstreetmap.org/copyright",
  geocoderProvider: "nominatim_proxy" as const,
  cacheTtlSeconds: OSM_CACHE_TTL_MS / 1000,
  usageNote:
    "Gunakan endpoint backend /api/v1/locations/geocode untuk pencarian alamat atau reverse geocoding agar header User-Agent, throttling, dan cache 1 jam terpusat di server.",
};

export interface OsmAddressSummary {
  road: string | null;
  village: string | null;
  suburb: string | null;
  city: string | null;
  state: string | null;
  postcode: string | null;
  countryCode: string | null;
}

export interface OsmGeocodeCandidate {
  placeId: number | string;
  displayName: string;
  shortLabel: string;
  latitude: number;
  longitude: number;
  category: string | null;
  type: string | null;
  address: OsmAddressSummary;
  boundingBox: [number, number, number, number] | null;
}

export class OsmGeocodeError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "OsmGeocodeError";
    this.status = status;
    this.code = code;
  }
}

interface NominatimRawPlace {
  place_id?: number | string;
  display_name?: string;
  name?: string;
  lat?: string | number;
  lon?: string | number;
  category?: string;
  class?: string;
  type?: string;
  boundingbox?: [string | number, string | number, string | number, string | number];
  address?: Record<string, string | undefined>;
  error?: string;
}

let upstreamMinIntervalMs = DEFAULT_UPSTREAM_MIN_INTERVAL_MS;
let lastUpstreamRequestAt = 0;
let upstreamQueue: Promise<void> = Promise.resolve();

export function resetOsmGeocoderForTest(options?: { minIntervalMs?: number }) {
  lastUpstreamRequestAt = 0;
  upstreamQueue = Promise.resolve();
  upstreamMinIntervalMs =
    typeof options?.minIntervalMs === "number" && options.minIntervalMs >= 0
      ? options.minIntervalMs
      : DEFAULT_UPSTREAM_MIN_INTERVAL_MS;
}

function getNominatimBaseUrl() {
  return (process.env.OSM_NOMINATIM_BASE_URL ?? DEFAULT_NOMINATIM_BASE_URL).replace(/\/+$/, "");
}

function getOsmUserAgent() {
  const configured = process.env.OSM_USER_AGENT?.trim();
  return configured || DEFAULT_OSM_USER_AGENT;
}

function getOsmContactEmail() {
  return process.env.OSM_CONTACT_EMAIL?.trim() || "";
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function runWithUpstreamThrottle<T>(task: () => Promise<T>): Promise<T> {
  let releaseGate!: () => void;
  const previousGate = upstreamQueue;
  upstreamQueue = new Promise<void>((resolve) => {
    releaseGate = resolve;
  });

  await previousGate;
  try {
    if (upstreamMinIntervalMs > 0 && lastUpstreamRequestAt > 0) {
      const elapsed = Date.now() - lastUpstreamRequestAt;
      if (elapsed < upstreamMinIntervalMs) {
        await sleep(upstreamMinIntervalMs - elapsed);
      }
    }
    lastUpstreamRequestAt = Date.now();
    return await task();
  } finally {
    releaseGate();
  }
}

async function fetchNominatimJson<T>(pathname: string, params: URLSearchParams): Promise<T> {
  const contactEmail = getOsmContactEmail();
  if (contactEmail) {
    params.set("email", contactEmail);
  }

  const url = `${getNominatimBaseUrl()}${pathname}?${params.toString()}`;

  return runWithUpstreamThrottle(async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "Accept-Language": "id,en;q=0.8",
          "User-Agent": getOsmUserAgent(),
        },
        cache: "no-store",
        signal: controller.signal,
      });

      if (response.status === 429 || response.status === 503) {
        throw new OsmGeocodeError(
          503,
          "OSM_RATE_LIMITED",
          "Layanan peta OpenStreetMap sedang sibuk. Silakan coba beberapa saat lagi."
        );
      }

      if (!response.ok) {
        throw new OsmGeocodeError(
          503,
          "OSM_UPSTREAM_ERROR",
          `Gagal mengambil data lokasi OpenStreetMap (status ${response.status}).`
        );
      }

      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof OsmGeocodeError) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new OsmGeocodeError(
          503,
          "OSM_TIMEOUT",
          "Permintaan ke server OpenStreetMap melebihi batas waktu."
        );
      }
      throw new OsmGeocodeError(
        503,
        "OSM_UNAVAILABLE",
        "Server OpenStreetMap tidak dapat dijangkau saat ini."
      );
    } finally {
      clearTimeout(timer);
    }
  });
}

function buildShortLabel(raw: NominatimRawPlace, address: OsmAddressSummary): string {
  const primaryParts = [
    raw.name?.trim() || null,
    address.road,
    address.village ?? address.suburb,
    address.city ?? address.state,
  ].filter((part, index, list): part is string => Boolean(part) && list.indexOf(part) === index);

  if (primaryParts.length > 0) {
    return primaryParts.slice(0, 3).join(", ");
  }

  return raw.display_name?.trim() || "Lokasi OpenStreetMap";
}

function mapBoundingBox(
  rawBox: NominatimRawPlace["boundingbox"]
): [number, number, number, number] | null {
  if (!Array.isArray(rawBox) || rawBox.length !== 4) {
    return null;
  }
  const nums = rawBox.map((val) => Number(val));
  if (nums.some((val) => !Number.isFinite(val))) {
    return null;
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function mapNominatimPlace(raw: NominatimRawPlace): OsmGeocodeCandidate | null {
  if (!raw || raw.error) {
    return null;
  }

  const latitude = Number(raw.lat);
  const longitude = Number(raw.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  const rawAddress = raw.address ?? {};
  const address: OsmAddressSummary = {
    road: rawAddress.road ?? rawAddress.pedestrian ?? null,
    village: rawAddress.village ?? rawAddress.neighbourhood ?? rawAddress.hamlet ?? null,
    suburb: rawAddress.suburb ?? rawAddress.city_district ?? rawAddress.town ?? null,
    city: rawAddress.city ?? rawAddress.county ?? rawAddress.municipality ?? null,
    state: rawAddress.state ?? rawAddress.region ?? null,
    postcode: rawAddress.postcode ?? null,
    countryCode: rawAddress.country_code?.toLowerCase() ?? null,
  };

  return {
    placeId: raw.place_id ?? `${latitude.toFixed(5)},${longitude.toFixed(5)}`,
    displayName: raw.display_name?.trim() || buildShortLabel(raw, address),
    shortLabel: buildShortLabel(raw, address),
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
    category: raw.category ?? raw.class ?? null,
    type: raw.type ?? null,
    address,
    boundingBox: mapBoundingBox(raw.boundingbox),
  };
}

export async function searchOsmLocations(params: {
  query: string;
  limit?: number;
  countryCode?: string;
}): Promise<{
  query: string;
  countryCode: string;
  results: OsmGeocodeCandidate[];
}> {
  const normalizedQuery = params.query.trim().replace(/\s+/g, " ");
  if (normalizedQuery.length < 2) {
    throw new OsmGeocodeError(
      422,
      "INVALID_QUERY",
      "Kata kunci pencarian lokasi minimal 2 karakter."
    );
  }
  if (normalizedQuery.length > 160) {
    throw new OsmGeocodeError(
      422,
      "INVALID_QUERY",
      "Kata kunci pencarian lokasi maksimal 160 karakter."
    );
  }

  const limit = Math.min(Math.max(Math.trunc(params.limit ?? 5), 1), 10);
  const rawCountry = (params.countryCode ?? "id")
    .toLowerCase()
    .replace(/[^a-z,]/g, "");
  const countryCode = rawCountry || "id";

  const cacheKey = `osm:search:${countryCode}:${limit}:${normalizedQuery.toLowerCase()}`;

  const results = await getOrLoadWithCache({
    key: cacheKey,
    ttlMs: OSM_CACHE_TTL_MS,
    loader: async () => {
      const searchParams = new URLSearchParams({
        format: "jsonv2",
        addressdetails: "1",
        limit: String(limit),
        countrycodes: countryCode,
        q: normalizedQuery,
      });

      const payload = await fetchNominatimJson<NominatimRawPlace[]>("/search", searchParams);
      if (!Array.isArray(payload)) {
        return [];
      }

      return payload
        .map(mapNominatimPlace)
        .filter((item): item is OsmGeocodeCandidate => item !== null);
    },
  });

  return {
    query: normalizedQuery,
    countryCode,
    results,
  };
}

export async function reverseOsmLocation(params: {
  lat: number;
  lng: number;
}): Promise<{
  latitude: number;
  longitude: number;
  result: OsmGeocodeCandidate | null;
}> {
  const { lat, lng } = params;
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw new OsmGeocodeError(
      422,
      "INVALID_COORDINATES",
      "Koordinat lintang (-90..90) dan bujur (-180..180) harus valid."
    );
  }

  // Pembulatan 4 desimal (~11 m) menyatukan jitter GPS agar efisien pada cache 1 jam
  // sekaligus menjaga koordinat mentah perangkat tetap berada di jaringan internal backend.
  const roundedLat = Number(lat.toFixed(4));
  const roundedLng = Number(lng.toFixed(4));
  const cacheKey = `osm:reverse:${roundedLat.toFixed(4)},${roundedLng.toFixed(4)}`;

  const result = await getOrLoadWithCache({
    key: cacheKey,
    ttlMs: OSM_CACHE_TTL_MS,
    loader: async () => {
      const searchParams = new URLSearchParams({
        format: "jsonv2",
        addressdetails: "1",
        zoom: "18",
        lat: String(roundedLat),
        lon: String(roundedLng),
      });

      const payload = await fetchNominatimJson<NominatimRawPlace>("/reverse", searchParams);
      return mapNominatimPlace(payload);
    },
  });

  return {
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    result,
  };
}
