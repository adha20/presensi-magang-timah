import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAllServerCaches,
  getOrLoadWithCache,
  invalidateCacheByPrefix,
  setServerCacheEnabledInTest
} from "@/lib/server/server-cache";
import {
  evaluateSlidingWindow,
  getRateLimitBucketCount,
  resetRateLimitStore
} from "@/lib/server/rate-limit";
import { hashRequestPayload } from "@/lib/server/idempotency";

const authMocks = vi.hoisted(() => ({
  getUserBearer: vi.fn(),
  profileLookup: vi.fn(),
  internshipsLookup: vi.fn(),
  unitScopeLookup: vi.fn(),
  attendanceDaySelectSpy: vi.fn()
}));

vi.mock("@/lib/server/supabase-admin", () => ({
  getSupabaseAnonClient: () => ({
    auth: {
      getUser: authMocks.getUserBearer
    }
  }),
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      if (table === "profiles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: authMocks.profileLookup
            })
          })
        };
      }
      if (table === "internships") {
        return {
          select: (cols: string) => ({
            eq: () =>
              cols === "unit_id"
                ? authMocks.unitScopeLookup()
                : {
                    order: () => ({
                      limit: authMocks.internshipsLookup
                    })
                  }
          })
        };
      }
      if (table === "schedules") {
        return {
          select: () => ({
            eq: async () => ({
              data: [
                {
                  day_of_week: 1,
                  is_working_day: true,
                  check_in_time: "08:00:00",
                  check_out_time: "17:00:00",
                  late_tolerance_minutes: 10
                }
              ],
              error: null
            })
          })
        };
      }
      if (table === "holidays") {
        return {
          select: () => ({
            eq: async () => ({ data: [], error: null })
          })
        };
      }
      if (table === "attendance_days") {
        return {
          select: () => ({
            eq: () => ({
              single: authMocks.attendanceDaySelectSpy
            })
          }),
          update: () => ({
            eq: async () => ({ error: null })
          })
        };
      }
      if (table === "attendance_events") {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({ data: [], error: null })
            }),
            in: (_col: string, ids: string[]) => ({
              order: async () => ({
                data: ids.map((id) => ({
                  id: `evt-${id}`,
                  attendance_day_id: id,
                  event_type: "in",
                  server_time_utc: "2026-12-28T01:00:00.000Z",
                  claimed_time_utc: null,
                  source: "regular",
                  accuracy_m: 10,
                  distance_m: 20,
                  is_mock_gps: false,
                  validation_status: "approved",
                  validation_reason: "OK",
                  evidence_id: null
                })),
                error: null
              })
            })
          })
        };
      }
      if (table === "daily_logs") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null })
            })
          })
        };
      }
      if (table === "review_requests") {
        return {
          select: () => ({
            eq: async () => ({ data: [], error: null })
          })
        };
      }
      if (table === "leave_requests") {
        return {
          select: () => ({
            eq: () => ({
              lte: () => ({
                gte: async () => ({ data: [], error: null })
              })
            })
          })
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null })
          })
        })
      };
    },
    getEvidenceBucketName: () => "attendance-evidence"
  }),
  getEvidenceBucketName: () => "attendance-evidence",
  getEvidenceRetentionDays: () => 90,
  getSignedUrlTtlSeconds: () => 60
}));

describe("Backend Optimization: ServerCache, Singleflight, RateLimiter & Chunking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimitStore();
    clearAllServerCaches();
    setServerCacheEnabledInTest(true);
  });

  afterEach(() => {
    setServerCacheEnabledInTest(false);
    clearAllServerCaches();
  });

  it("singleflight menggabungkan 10 permintaan paralel ke 1 pemanggilan loader saja", async () => {
    let callCount = 0;
    const loader = async () => {
      callCount += 1;
      await new Promise((r) => setTimeout(r, 20));
      return { value: "fresh" };
    };

    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        getOrLoadWithCache({ key: "test:sf", ttlMs: 10_000, loader })
      )
    );

    expect(callCount).toBe(1);
    expect(results.every((r) => r.value === "fresh")).toBe(true);

    // Permintaan ke-11 harus mengenai cache tanpa memanggil loader
    const hit = await getOrLoadWithCache({ key: "test:sf", ttlMs: 10_000, loader });
    expect(callCount).toBe(1);
    expect(hit.value).toBe("fresh");

    // Invalidate prefix menghapus cache dan memuat ulang di pemanggilan berikutnya
    invalidateCacheByPrefix("test:");
    await getOrLoadWithCache({ key: "test:sf", ttlMs: 10_000, loader });
    expect(callCount).toBe(2);
  });

  it("requireActor melakukan singleflight & cache, lalu gugur seketika saat invalidateActorCache dipanggil", async () => {
    const { requireActor, invalidateActorCache } = await import("@/lib/server/auth-guard");

    authMocks.getUserBearer.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 15));
      return { data: { user: { id: "user-admin-1" } }, error: null };
    });
    authMocks.profileLookup.mockResolvedValue({
      data: {
        id: "user-admin-1",
        email: "admin@timah.example",
        full_name: "Dina Lestari",
        role: "admin",
        unit_id: "unit-hc",
        intern_code: null,
        is_active: true
      },
      error: null
    });

    const mkReq = () =>
      new NextRequest("http://localhost:3000/api/v1/admin/units", {
        headers: { authorization: "Bearer test.jwt.token" }
      });

    // 5 permintaan serentak cukup 1 kali call ke Supabase Auth + Profiles
    const parallel = await Promise.all(
      Array.from({ length: 5 }, () => requireActor(mkReq(), { allowedRoles: ["admin"] }))
    );
    expect(authMocks.getUserBearer).toHaveBeenCalledTimes(1);
    expect(authMocks.profileLookup).toHaveBeenCalledTimes(1);
    expect(parallel.every((r) => "actor" in r && r.actor.id === "user-admin-1")).toBe(true);

    // Permintaan lanjutan mengenai cache
    const cachedRes = await requireActor(mkReq(), { allowedRoles: ["admin"] });
    expect("actor" in cachedRes).toBe(true);
    expect(authMocks.getUserBearer).toHaveBeenCalledTimes(1);

    // Setelah dinonaktifkan oleh Admin dan di-invalidate, langsung ditolak 403 tanpa menunggu TTL
    invalidateActorCache("user-admin-1");
    authMocks.profileLookup.mockResolvedValueOnce({
      data: {
        id: "user-admin-1",
        email: "admin@timah.example",
        full_name: "Dina Lestari",
        role: "admin",
        unit_id: "unit-hc",
        intern_code: null,
        is_active: false
      },
      error: null
    });

    const afterRevoke = await requireActor(mkReq(), { allowedRoles: ["admin"] });
    expect("response" in afterRevoke).toBe(true);
    if ("response" in afterRevoke) {
      expect(afterRevoke.response.status).toBe(403);
    }
    expect(authMocks.getUserBearer).toHaveBeenCalledTimes(2);
  });

  it("fetchEventsGroupedByDay memecah query .in() besar menjadi batch <= 80 ID agar bebas HTTP 414", async () => {
    const { fetchEventsGroupedByDay } = await import("@/lib/server/attendance-service");
    const dayIds = Array.from({ length: 185 }, (_, i) => `day-${i + 1}`);
    const grouped = await fetchEventsGroupedByDay(dayIds);

    expect(grouped.size).toBe(185);
    expect(grouped.get("day-1")?.[0]?.id).toBe("evt-day-1");
    expect(grouped.get("day-185")?.[0]?.id).toBe("evt-day-185");
  });

  it("evaluateSlidingWindow menjaga batas ukuran bucket RAM & hashRequestPayload kanonis pada objek bersarang", () => {
    const baseMs = 1_700_000_000_000;
    for (let i = 0; i < 120; i += 1) {
      evaluateSlidingWindow({
        key: `k:${i}`,
        maxRequests: 5,
        windowMs: 60_000,
        nowMs: baseMs + i
      });
    }
    expect(getRateLimitBucketCount()).toBe(120);

    const h1 = hashRequestPayload({
      a: 1,
      nested: { z: true, a: "ok" }
    });
    const h2 = hashRequestPayload({
      nested: { a: "ok", z: true },
      a: 1
    });
    const h3 = hashRequestPayload({
      nested: { a: "berbeda", z: true },
      a: 1
    });
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it("getInternPlacementContext & resolveActorUnitScope memakai singleflight cache serta gugur saat invalidasi", async () => {
    const { getInternPlacementContext, invalidateActorCache } = await import(
      "@/lib/server/auth-guard"
    );
    const { resolveActorUnitScope, invalidateUnitScopeReferenceCaches } = await import(
      "@/lib/server/unit-scope"
    );

    authMocks.internshipsLookup.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 15));
      return {
        data: [
          {
            id: "ip-1",
            intern_id: "intern-opt-1",
            mentor_id: "mentor-1",
            unit_id: "unit-1",
            base_location_id: "loc-1",
            start_date: "2026-12-01",
            end_date: "2027-01-31"
          }
        ]
      };
    });
    authMocks.unitScopeLookup.mockResolvedValue({
      data: [{ unit_id: "unit-2" }],
      error: null
    });

    const now = new Date("2026-12-31T04:00:00.000Z");
    const parallelCtx = await Promise.all(
      Array.from({ length: 5 }, () => getInternPlacementContext("intern-opt-1", now))
    );
    expect(authMocks.internshipsLookup).toHaveBeenCalledTimes(1);
    expect(parallelCtx.every((res) => res.ctx?.id === "ip-1")).toBe(true);

    invalidateActorCache("intern-opt-1");
    await getInternPlacementContext("intern-opt-1", now);
    expect(authMocks.internshipsLookup).toHaveBeenCalledTimes(2);

    const scope1 = await resolveActorUnitScope({
      id: "mentor-opt-1",
      email: "mentor@timah.example",
      fullName: "Mentor Opt",
      role: "mentor",
      unitId: "unit-1",
      internCode: null,
      isActive: true
    });
    const scope2 = await resolveActorUnitScope({
      id: "mentor-opt-1",
      email: "mentor@timah.example",
      fullName: "Mentor Opt",
      role: "mentor",
      unitId: "unit-1",
      internCode: null,
      isActive: true
    });
    expect(scope1).toEqual(["unit-1", "unit-2"]);
    expect(scope2).toEqual(["unit-1", "unit-2"]);
    expect(authMocks.unitScopeLookup).toHaveBeenCalledTimes(1);

    invalidateUnitScopeReferenceCaches();
    await resolveActorUnitScope({
      id: "mentor-opt-1",
      email: "mentor@timah.example",
      fullName: "Mentor Opt",
      role: "mentor",
      unitId: "unit-1",
      internCode: null,
      isActive: true
    });
    expect(authMocks.unitScopeLookup).toHaveBeenCalledTimes(2);
  });

  it("recalculateAttendanceDay melewati query attendance_days tambahan saat prefetchedDayRow dikirim", async () => {
    const { recalculateAttendanceDay } = await import("@/lib/server/attendance-service");
    const ctx = {
      id: "ip-1",
      internId: "intern-1",
      mentorId: "mentor-1",
      unitId: "unit-1",
      baseLocationId: "loc-1",
      startDate: "2026-12-01",
      endDate: "2027-01-31",
      accessMode: "active" as const,
      graceUntilWib: "2027-02-01 23:59 WIB",
      schedules: [
        {
          day_of_week: 4,
          is_working_day: true,
          check_in_time: "08:00:00",
          check_out_time: "17:00:00",
          late_tolerance_minutes: 10
        }
      ],
      holidayDates: new Set<string>()
    };

    const res = await recalculateAttendanceDay(
      "day-prefetched-1",
      ctx,
      new Date("2026-12-31T04:00:00.000Z"),
      {
        work_date_wib: "2026-12-31",
        effective_in_event_id: null,
        effective_out_event_id: null,
        schedule_snapshot_in: "08:00:00",
        schedule_snapshot_tolerance: 10,
        is_corrected: false
      }
    );

    expect(authMocks.attendanceDaySelectSpy).not.toHaveBeenCalled();
    expect(res.dailyStatus).toBe("belum_tercatat");
  });
});
