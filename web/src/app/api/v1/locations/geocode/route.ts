import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import {
  OSM_TILE_CONFIG,
  OsmGeocodeError,
  reverseOsmLocation,
  searchOsmLocations,
} from "@/lib/server/osm-geocoder";

const searchParamsSchema = z.object({
  q: z.string().trim().min(2, "Kata kunci minimal 2 karakter.").max(160),
  limit: z.coerce.number().int().min(1).max(10).optional(),
  country: z.string().trim().min(2).max(20).optional(),
});

const reverseParamsSchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, {
    rateLimit: {
      scope: "osm:geocode",
      maxRequests: 30,
      windowMs: 60_000,
    },
  });
  if ("response" in auth) {
    return auth.response;
  }

  const sp = request.nextUrl.searchParams;
  const mode = sp.get("mode")?.trim().toLowerCase();

  if (mode === "config") {
    return apiSuccess({
      mode: "config",
      tile: OSM_TILE_CONFIG,
    });
  }

  const qRaw = sp.get("q");
  const latRaw = sp.get("lat");
  const lngRaw = sp.get("lng") ?? sp.get("lon");

  if (qRaw !== null) {
    const parsed = searchParamsSchema.safeParse({
      q: qRaw,
      limit: sp.get("limit") ?? undefined,
      country: sp.get("country") ?? undefined,
    });

    if (!parsed.success) {
      return apiError(
        422,
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ?? "Parameter pencarian lokasi tidak valid."
      );
    }

    try {
      const data = await searchOsmLocations({
        query: parsed.data.q,
        limit: parsed.data.limit,
        countryCode: parsed.data.country,
      });

      return apiSuccess({
        mode: "search",
        tile: OSM_TILE_CONFIG,
        ...data,
      });
    } catch (error) {
      if (error instanceof OsmGeocodeError) {
        return apiError(error.status, error.code, error.message);
      }
      return apiError(503, "OSM_UNAVAILABLE", "Gagal memuat hasil pencarian OpenStreetMap.");
    }
  }

  if (latRaw !== null && latRaw.trim() !== "" && lngRaw !== null && lngRaw.trim() !== "") {
    const parsed = reverseParamsSchema.safeParse({
      lat: latRaw,
      lng: lngRaw,
    });

    if (!parsed.success) {
      return apiError(
        422,
        "INVALID_COORDINATES",
        parsed.error.issues[0]?.message ?? "Koordinat lintang dan bujur tidak valid."
      );
    }

    try {
      const data = await reverseOsmLocation(parsed.data);

      return apiSuccess({
        mode: "reverse",
        tile: OSM_TILE_CONFIG,
        ...data,
      });
    } catch (error) {
      if (error instanceof OsmGeocodeError) {
        return apiError(error.status, error.code, error.message);
      }
      return apiError(503, "OSM_UNAVAILABLE", "Gagal memuat detail alamat OpenStreetMap.");
    }
  }

  return apiError(
    422,
    "VALIDATION_ERROR",
    "Sertakan parameter mode=config, q (pencarian alamat), atau pasangan lat & lng."
  );
}
