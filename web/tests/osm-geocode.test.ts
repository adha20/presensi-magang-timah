import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  OSM_TILE_CONFIG,
  OsmGeocodeError,
  resetOsmGeocoderForTest,
  reverseOsmLocation,
  searchOsmLocations,
} from "@/lib/server/osm-geocoder";
import {
  clearAllServerCaches,
  setServerCacheEnabledInTest,
} from "@/lib/server/server-cache";

const { requireActorMock } = vi.hoisted(() => ({
  requireActorMock: vi.fn(),
}));

vi.mock("@/lib/server/auth-guard", () => ({
  requireActor: requireActorMock,
}));

import { GET as geocodeGet } from "@/app/api/v1/locations/geocode/route";

describe("OpenStreetMap Nominatim backend geocoder & route", () => {
  beforeEach(() => {
    setServerCacheEnabledInTest(true);
    clearAllServerCaches();
    resetOsmGeocoderForTest({ minIntervalMs: 0 });
    requireActorMock.mockReset();
    requireActorMock.mockResolvedValue({
      actor: {
        id: "30000000-0000-0000-0000-000000000001",
        fullName: "Dina Lestari",
        email: "dina.lestari@timah.example",
        role: "admin",
        unitId: "10000000-0000-0000-0000-000000000004",
        internCode: null,
        isActive: true,
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    clearAllServerCaches();
    resetOsmGeocoderForTest();
  });

  it("exposes compliant OSM tile configuration and attribution", () => {
    expect(OSM_TILE_CONFIG.provider).toBe("openstreetmap");
    expect(OSM_TILE_CONFIG.tileTemplate).toBe(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    );
    expect(OSM_TILE_CONFIG.attribution).toBe("© OpenStreetMap contributors");
    expect(OSM_TILE_CONFIG.maxZoom).toBe(19);
  });

  it("searches Nominatim with User-Agent header, normalizes response, and caches 1h + singleflight", async () => {
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get("User-Agent")).toContain("PT-Timah-Presensi-Magang");
      expect(String(input)).toContain("/search?");
      expect(String(input)).toContain("countrycodes=id");

      return new Response(
        JSON.stringify([
          {
            place_id: 123456,
            name: "Kantor Pusat PT Timah Tbk",
            display_name: "Kantor Pusat PT Timah Tbk, Jalan Jenderal Sudirman, Pangkalpinang",
            lat: "-2.11452",
            lon: "106.10941",
            category: "office",
            type: "company",
            boundingbox: ["-2.115", "-2.114", "106.108", "106.110"],
            address: {
              road: "Jalan Jenderal Sudirman",
              suburb: "Taman Sari",
              city: "Pangkalpinang",
              state: "Kepulauan Bangka Belitung",
              postcode: "33121",
              country_code: "ID",
            },
          },
          {
            place_id: 999,
            display_name: "Invalid missing coords",
            lat: "not-a-number",
            lon: "106.1",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const [first, concurrent] = await Promise.all([
      searchOsmLocations({ query: "  Kantor   Pusat Timah " }),
      searchOsmLocations({ query: "Kantor Pusat Timah" }),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first.query).toBe("Kantor Pusat Timah");
    expect(first.results).toHaveLength(1);
    expect(first.results[0]).toMatchObject({
      placeId: 123456,
      shortLabel: "Kantor Pusat PT Timah Tbk, Jalan Jenderal Sudirman, Taman Sari",
      latitude: -2.11452,
      longitude: 106.10941,
      address: {
        road: "Jalan Jenderal Sudirman",
        city: "Pangkalpinang",
        countryCode: "id",
      },
      boundingBox: [-2.115, -2.114, 106.108, 106.11],
    });
    expect(concurrent.results).toEqual(first.results);

    const cachedAgain = await searchOsmLocations({ query: "kantor pusat timah" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cachedAgain.results).toHaveLength(1);
  });

  it("reverse geocodes with 4-decimal cache rounding and handles Unable to geocode cleanly", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            place_id: 777,
            display_name: "Sungailiat, Bangka",
            lat: "-1.87321",
            lon: "106.11284",
            address: {
              suburb: "Sungailiat",
              city: "Kabupaten Bangka",
              state: "Kepulauan Bangka Belitung",
              country_code: "id",
            },
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "Unable to geocode" }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);

    const res1 = await reverseOsmLocation({ lat: -1.873211, lng: 106.112841 });
    const res2 = await reverseOsmLocation({ lat: -1.873249, lng: 106.112819 });

    // Kedua koordinat dibulatkan ke -1.8732,106.1128 sehingga kena cache yang sama
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res1.result?.shortLabel).toBe("Sungailiat, Kabupaten Bangka");
    expect(res2.result?.shortLabel).toBe("Sungailiat, Kabupaten Bangka");

    const ocean = await reverseOsmLocation({ lat: -5.5, lng: 108.5 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(ocean.result).toBeNull();
  });

  it("enforces minimum upstream interval spacing between uncached Nominatim requests", async () => {
    resetOsmGeocoderForTest({ minIntervalMs: 60 });
    const timestamps: number[] = [];

    const fetchMock = vi.fn(async () => {
      timestamps.push(Date.now());
      return new Response(JSON.stringify([]), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await Promise.all([
      searchOsmLocations({ query: "Pangkalpinang" }),
      searchOsmLocations({ query: "Sungailiat" }),
    ]);

    expect(timestamps).toHaveLength(2);
    expect(timestamps[1] - timestamps[0]).toBeGreaterThanOrEqual(45);
  });

  it("throws 422 on invalid query/coords and 503 when upstream Nominatim rate-limits or fails", async () => {
    await expect(searchOsmLocations({ query: "a" })).rejects.toMatchObject({
      status: 422,
      code: "INVALID_QUERY",
    });

    await expect(reverseOsmLocation({ lat: -95, lng: 106 })).rejects.toMatchObject({
      status: 422,
      code: "INVALID_COORDINATES",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
    );

    await expect(searchOsmLocations({ query: "Muntok Bangka" })).rejects.toBeInstanceOf(
      OsmGeocodeError
    );

    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("network down")));
    await expect(searchOsmLocations({ query: "Belinyu" })).rejects.toMatchObject({
      status: 503,
      code: "OSM_UNAVAILABLE",
    });
  });

  it("GET /api/v1/locations/geocode validates auth, config, validation, search, and reverse", async () => {
    requireActorMock.mockResolvedValueOnce({
      response: NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Auth required" } },
        { status: 401 }
      ),
    });

    const unauthRes = await geocodeGet(
      new NextRequest("http://localhost:3000/api/v1/locations/geocode?mode=config")
    );
    expect(unauthRes.status).toBe(401);

    const cfgRes = await geocodeGet(
      new NextRequest("http://localhost:3000/api/v1/locations/geocode?mode=config")
    );
    expect(cfgRes.status).toBe(200);
    const cfgBody = await cfgRes.json();
    expect(cfgBody.mode).toBe("config");
    expect(cfgBody.tile.tileTemplate).toBe(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
    );

    const missingRes = await geocodeGet(
      new NextRequest("http://localhost:3000/api/v1/locations/geocode")
    );
    expect(missingRes.status).toBe(422);
    const missingBody = await missingRes.json();
    expect(missingBody.error.code).toBe("VALIDATION_ERROR");

    const badCoordRes = await geocodeGet(
      new NextRequest("http://localhost:3000/api/v1/locations/geocode?lat=120&lng=106")
    );
    expect(badCoordRes.status).toBe(422);
    const badCoordBody = await badCoordRes.json();
    expect(badCoordBody.error.code).toBe("INVALID_COORDINATES");

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              place_id: 101,
              name: "Gudang Logistik Timah",
              display_name: "Gudang Logistik Timah, Pangkalpinang",
              lat: "-2.12985",
              lon: "106.12512",
              address: {
                road: "Jl. Pelabuhan",
                city: "Pangkalpinang",
                country_code: "id",
              },
            },
          ]),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            place_id: 42,
            display_name: "Kantor Wilayah, Pangkalpinang",
            lat: "-2.12985",
            lon: "106.12512",
            address: {
              road: "Jl. Mentok",
              city: "Pangkalpinang",
              country_code: "id",
            },
          }),
          { status: 200 }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    const searchRes = await geocodeGet(
      new NextRequest("http://localhost:3000/api/v1/locations/geocode?q=Gudang%20Logistik")
    );
    expect(searchRes.status).toBe(200);
    const searchBody = await searchRes.json();
    expect(searchBody.mode).toBe("search");
    expect(searchBody.results).toHaveLength(1);
    expect(searchBody.results[0].shortLabel).toContain("Gudang Logistik Timah");

    const revRes = await geocodeGet(
      new NextRequest(
        "http://localhost:3000/api/v1/locations/geocode?lat=-2.12985&lon=106.12512"
      )
    );
    expect(revRes.status).toBe(200);
    const revBody = await revRes.json();
    expect(revBody.mode).toBe("reverse");
    expect(revBody.result.address.road).toBe("Jl. Mentok");
  });
});
