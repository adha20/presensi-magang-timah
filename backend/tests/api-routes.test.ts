import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as healthGet } from "@/app/api/v1/health/route";
import { GET as meGet } from "@/app/api/v1/me/route";
import { POST as logsPost } from "@/app/api/v1/logs/route";
import { POST as outPost } from "@/app/api/v1/attendance/out/route";
import { POST as decisionPost } from "@/app/api/v1/reviews/[id]/decision/route";
import { GET as todayGet } from "@/app/api/v1/me/today/route";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  getInternPlacementContext: vi.fn(),
  getSupabaseAdmin: vi.fn()
}));

vi.mock("@/lib/server/auth-guard", () => ({
  requireActor: mocks.requireActor,
  getInternPlacementContext: mocks.getInternPlacementContext
}));

vi.mock("@/lib/server/supabase-admin", () => ({
  getSupabaseAdmin: mocks.getSupabaseAdmin,
  getEvidenceBucketName: () => "attendance-evidence",
  getSignedUrlTtlSeconds: () => 60
}));

describe("API Route Handlers (/api/v1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/v1/health mengembalikan status ok dan waktu server WIB", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/health");
    const res = await healthGet(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.serverDateWib).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.serverTimeWib).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });

  it("GET /api/v1/me mengembalikan profil & unit untuk Mentor/Admin yang login", async () => {
    mocks.requireActor.mockResolvedValue({
      actor: {
        id: "mentor-1",
        email: "mentor@timah-demo.local",
        fullName: "Pak Ridha",
        role: "mentor",
        unitId: "unit-1",
        internCode: null,
        isActive: true
      }
    });
    mocks.getSupabaseAdmin.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: "unit-1", code: "ICT-NON-ERP", name: "Divisi ICT" }
            })
          })
        })
      })
    });

    const req = new NextRequest("http://localhost:3000/api/v1/me");
    const res = await meGet(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.actor.role).toBe("mentor");
    expect(body.unit.code).toBe("ICT-NON-ERP");
    expect(body.internship).toBeNull();
  });

  it("GET /api/v1/me/today mengembalikan 401 saat guard menolak autentikasi", async () => {
    const { NextResponse } = await import("next/server");
    mocks.requireActor.mockResolvedValue({
      response: NextResponse.json({ error: { code: "UNAUTHORIZED" } }, { status: 401 })
    });

    const req = new NextRequest("http://localhost:3000/api/v1/me/today");
    const res = await todayGet(req);
    expect(res.status).toBe(401);
  });

  it("POST /api/v1/attendance/out menolak 403 ketika akun peserta berstatus View-Only (beku)", async () => {
    mocks.requireActor.mockResolvedValue({
      actor: {
        id: "intern-1",
        email: "intern@timah-demo.local",
        fullName: "Nara Putri",
        role: "intern",
        unitId: "unit-1",
        internCode: "PKL-001",
        isActive: true
      }
    });
    mocks.getInternPlacementContext.mockResolvedValue({
      ctx: {
        id: "intern-ship-1",
        internId: "intern-1",
        mentorId: "mentor-1",
        unitId: "unit-1",
        baseLocationId: "loc-1",
        startDate: "2026-12-01",
        endDate: "2026-12-25",
        accessMode: "frozen_view_only",
        graceUntilWib: "2026-12-28 23:59 WIB",
        schedules: [],
        holidayDates: new Set()
      }
    });

    const req = new NextRequest("http://localhost:3000/api/v1/attendance/out", {
      method: "POST"
    });
    const res = await outPost(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error.code).toBe("ACCOUNT_FROZEN_VIEW_ONLY");
  });

  it("POST /api/v1/logs menolak 422 bila progressSummary hanya spasi", async () => {
    mocks.requireActor.mockResolvedValue({
      actor: {
        id: "intern-1",
        email: "intern@timah-demo.local",
        fullName: "Nara Putri",
        role: "intern",
        unitId: "unit-1",
        internCode: "PKL-001",
        isActive: true
      }
    });
    mocks.getInternPlacementContext.mockResolvedValue({
      ctx: {
        id: "intern-ship-1",
        internId: "intern-1",
        mentorId: "mentor-1",
        unitId: "unit-1",
        baseLocationId: "loc-1",
        startDate: "2026-12-01",
        endDate: "2027-01-15",
        accessMode: "active",
        graceUntilWib: "2027-01-18 23:59 WIB",
        schedules: [],
        holidayDates: new Set()
      }
    });

    const req = new NextRequest("http://localhost:3000/api/v1/logs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ progressSummary: "   " })
    });
    const res = await logsPost(req);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /api/v1/reviews/{id}/decision menolak alasan kosong (422) & konflik versi (409)", async () => {
    mocks.requireActor.mockResolvedValue({
      actor: {
        id: "mentor-1",
        email: "mentor@timah-demo.local",
        fullName: "Pak Ridha",
        role: "mentor",
        unitId: "unit-1",
        internCode: null,
        isActive: true
      }
    });

    // 1. Alasan kosong -> 422
    const reqEmpty = new NextRequest("http://localhost:3000/api/v1/reviews/rev-1/decision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "approved", version: 1, reason: "   " })
    });
    const resEmpty = await decisionPost(reqEmpty, { params: Promise.resolve({ id: "rev-1" }) });
    expect(resEmpty.status).toBe(422);

    // 2. Version mismatch -> 409
    mocks.getSupabaseAdmin.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                id: "rev-1",
                status: "pending",
                version: 2,
                internship: { intern_id: "intern-1", mentor_id: "mentor-1" }
              }
            })
          })
        })
      })
    });

    const reqConflict = new NextRequest("http://localhost:3000/api/v1/reviews/rev-1/decision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "approved", version: 1, reason: "Disetujui" })
    });
    const resConflict = await decisionPost(reqConflict, { params: Promise.resolve({ id: "rev-1" }) });
    expect(resConflict.status).toBe(409);
    const conflictBody = await resConflict.json();
    expect(conflictBody.error.code).toBe("VERSION_CONFLICT");
  });

  it("GET /api/v1/admin/units untuk Mentor mengembalikan unit profil Mentor sekaligus unit seluruh peserta bimbingannya", async () => {
    const { GET: unitsGet } = await import("@/app/api/v1/admin/units/route");
    mocks.requireActor.mockResolvedValue({
      actor: {
        id: "mentor-multi-unit",
        fullName: "Arif Pratama",
        email: "arif@timah.example",
        role: "mentor",
        unitId: "unit-mentor",
        internCode: null,
        isActive: true
      }
    });

    let capturedInIds: string[] = [];
    mocks.getSupabaseAdmin.mockReturnValue({
      from: (table: string) => {
        if (table === "internships") {
          return {
            select: () => ({
              eq: async () => ({
                data: [{ unit_id: "unit-ict" }, { unit_id: "unit-eks" }],
                error: null
              })
            })
          };
        }
        return {
          select: () => ({
            order: () => ({
              in: async (_col: string, ids: string[]) => {
                capturedInIds = ids;
                return {
                  data: [
                    { id: "unit-mentor", code: "NERP", name: "Non-ERP" },
                    { id: "unit-ict", code: "ICT", name: "Divisi ICT" },
                    { id: "unit-eks", code: "EKS", name: "Eksplorasi" }
                  ],
                  error: null
                };
              }
            })
          })
        };
      }
    });

    const req = new NextRequest("http://localhost:3000/api/v1/admin/units");
    const res = await unitsGet(req);
    expect(res.status).toBe(200);
    expect(capturedInIds).toEqual(["unit-mentor", "unit-ict", "unit-eks"]);
    const body = await res.json();
    expect(body.items).toHaveLength(3);
  });
});
