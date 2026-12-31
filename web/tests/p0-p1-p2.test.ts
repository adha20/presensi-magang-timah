import ExcelJS from "exceljs";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateAttendancePdfBuffer } from "@/lib/domain/pdf-export";
import { computeAttendanceSummary } from "@/lib/domain/status-machine";
import { generateAttendanceXlsxBuffer } from "@/lib/domain/xlsx-export";
import {
  enrollFaceWithProvider,
  getFaceServiceCapabilities,
  isFaceVerificationEnabled,
  verifyFaceWithProvider
} from "@/lib/server/face-service";
import {
  enforceRateLimit,
  evaluateSlidingWindow,
  resetRateLimitStore
} from "@/lib/server/rate-limit";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  getInternPlacementContext: vi.fn(),
  getSupabaseAdmin: vi.fn(),
  writeAuditLog: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("@/lib/server/auth-guard", () => ({
  requireActor: mocks.requireActor,
  getInternPlacementContext: mocks.getInternPlacementContext
}));

vi.mock("@/lib/server/supabase-admin", () => ({
  getSupabaseAdmin: mocks.getSupabaseAdmin,
  getEvidenceBucketName: () => "attendance-evidence",
  getSignedUrlTtlSeconds: () => 60,
  getEvidenceRetentionDays: () => 90
}));

vi.mock("@/lib/server/audit", () => ({
  writeAuditLog: mocks.writeAuditLog
}));

describe("P0 Hardening: Sliding-Window Rate Limiter & Export Progres", () => {
  beforeEach(() => {
    resetRateLimitStore();
    vi.clearAllMocks();
  });

  it("evaluateSlidingWindow mengizinkan dalam batas lalu menolak HTTP 429 dan pulih setelah window berlalu", async () => {
    const start = 1_700_000_000_000;
    const r1 = evaluateSlidingWindow({ key: "k1", maxRequests: 2, windowMs: 60_000, nowMs: start });
    const r2 = evaluateSlidingWindow({ key: "k1", maxRequests: 2, windowMs: 60_000, nowMs: start + 100 });
    const r3 = evaluateSlidingWindow({ key: "k1", maxRequests: 2, windowMs: 60_000, nowMs: start + 200 });
    const rAfter = evaluateSlidingWindow({
      key: "k1",
      maxRequests: 2,
      windowMs: 60_000,
      nowMs: start + 61_000
    });

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    expect(r3.remaining).toBe(0);
    expect(r3.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(rAfter.allowed).toBe(true);

    const req = new NextRequest("http://localhost:3000/api/v1/test", {
      headers: { "x-forwarded-for": "10.10.1.5" }
    });
    expect(
      await enforceRateLimit({ request: req, scope: "unit:test", actorId: "actor-1", maxRequests: 1 })
    ).toBeNull();

    const blocked = await enforceRateLimit({
      request: req,
      scope: "unit:test",
      actorId: "actor-1",
      maxRequests: 1
    });
    expect(blocked).not.toBeNull();
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get("Retry-After")).toBeTruthy();
    const json = await blocked?.json();
    expect(json.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(mocks.writeAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "rate_limit_exceeded", targetId: "unit:test" })
    );
  });

  it("generateAttendanceXlsxBuffer menyertakan kolom Progres (%) dan mempertahankan sanitasi rumus", async () => {
    const buffer = await generateAttendanceXlsxBuffer([
      {
        workDateWib: "2026-12-28",
        internCode: "PKL-2026-001",
        internName: "=HYPERLINK(\"https://bad.local\",\"Nara\")",
        unitName: "Divisi ICT Non-ERP",
        mentorName: "Pak Ridha",
        locationName: "Kantor Pusat",
        effectiveInWib: "08:05",
        effectiveOutWib: "17:00",
        dailyStatus: "lengkap",
        lateMinutes: 0,
        isCorrected: false,
        hasDailyLog: true,
        progressPercent: 85,
        leaveStatusLabel: "-"
      }
    ]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0]);
    const sheet = wb.getWorksheet("Rekap Presensi");
    expect(sheet?.getCell("C2").value).toBe("'=HYPERLINK(\"https://bad.local\",\"Nara\")");
    expect(sheet?.getCell("M1").value).toBe("Progres (%)");
    expect(sheet?.getCell("M2").value).toBe("85%");
    expect(sheet?.getCell("J2").value).toBe(0);
    expect(sheet?.getCell("M2").numFmt).toBe("@");
  });
});

describe("P1 L-04: Ekspor PDF Rekap Presensi", () => {
  it("generateAttendancePdfBuffer menghasilkan PDF multi-halaman valid (%PDF-) untuk banyak baris", async () => {
    const sampleRows = Array.from({ length: 24 }, (_, idx) => ({
      workDateWib: `2026-12-${String((idx % 28) + 1).padStart(2, "0")}`,
      internCode: `PKL-${String(idx + 1).padStart(3, "0")}`,
      internName: `Peserta Simulasi – ${idx + 1}`,
      unitName: "Divisi ICT Non-ERP",
      mentorName: "Pak Ridha",
      locationName: "Kantor Pusat Pangkalpinang",
      effectiveInWib: "07:55",
      effectiveOutWib: "17:02",
      dailyStatus: "lengkap" as const,
      lateMinutes: idx % 3,
      isCorrected: false,
      hasDailyLog: true,
      progressPercent: 80,
      leaveStatusLabel: null
    }));

    const summary = computeAttendanceSummary(
      sampleRows.map((row) => ({
        workDateWib: row.workDateWib,
        todayWib: "2026-12-29",
        dailyStatus: row.dailyStatus,
        lateMinutes: row.lateMinutes
      }))
    );

    const pdf = await generateAttendancePdfBuffer({
      rows: sampleRows,
      summary,
      generatedAtWib: "2026-12-29 10:00 WIB",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31"
    });

    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1500);
  });
});

describe("P2 11.2: Bridge Verifikasi Wajah & Fallback Aman Face++ / FastAPI", () => {
  const envBackup = { ...process.env };

  afterEach(() => {
    process.env = { ...envBackup };
    vi.unstubAllGlobals();
  });

  it("default verifikasi wajah nonaktif sampai diaktifkan lewat env", () => {
    delete process.env.FACE_VERIFICATION_ENABLED;
    expect(isFaceVerificationEnabled()).toBe(false);
    process.env.FACE_VERIFICATION_ENABLED = "true";
    expect(isFaceVerificationEnabled()).toBe(true);
    expect(getFaceServiceCapabilities().enabled).toBe(true);
  });

  it("mode simulasi mengembalikan token sim_ dan keputusan skipped_non_biometric tanpa memblokir presensi", async () => {
    delete process.env.FACE_FASTAPI_URL;
    delete process.env.FACEPP_API_KEY;
    delete process.env.FACEPP_API_SECRET;

    const enrolled = await enrollFaceWithProvider({
      internId: "intern-demo-1",
      photoBuffer: null
    });
    expect(enrolled.provider).toBe("simulation");
    expect(enrolled.faceToken.startsWith("sim_")).toBe(true);

    const verified = await verifyFaceWithProvider({
      photoBuffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
      enrolledFaceToken: enrolled.faceToken
    });
    expect(verified.provider).toBe("simulation");
    expect(verified.decision).toBe("skipped_non_biometric");
  });

  it("Face++ REST direct mengembalikan passed atau pending_review sesuai ambang confidence", async () => {
    delete process.env.FACE_FASTAPI_URL;
    process.env.FACEPP_API_KEY = "demo-key";
    process.env.FACEPP_API_SECRET = "demo-secret";
    process.env.FACE_MATCH_THRESHOLD = "80";

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ confidence: 88.42 })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ confidence: 62.1 })
      });
    vi.stubGlobal("fetch", fetchMock);

    const passRes = await verifyFaceWithProvider({
      photoBuffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
      enrolledFaceToken: "fpp_tok_123"
    });
    expect(passRes.provider).toBe("facepp");
    expect(passRes.decision).toBe("passed");
    expect(passRes.matchConfidence).toBe(88.42);

    const reviewRes = await verifyFaceWithProvider({
      photoBuffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]),
      enrolledFaceToken: "fpp_tok_123"
    });
    expect(reviewRes.decision).toBe("pending_review");
    expect(reviewRes.matchConfidence).toBe(62.1);
  });
});

describe("P1 & P2 API Route Contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("POST /api/v1/tasks menolak 422 jika judul tugas kosong", async () => {
    const { POST } = await import("@/app/api/v1/tasks/route");
    mocks.requireActor.mockResolvedValue({
      actor: { id: "mentor-1", role: "mentor", unitId: "u-1", isActive: true }
    });

    const req = new NextRequest("http://localhost:3000/api/v1/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        internshipId: "11111111-1111-4111-8111-111111111111",
        title: "   "
      })
    });
    const res = await POST(req);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
  });

  it("POST /api/v1/evaluations menolak 422 jika skor di luar 0..100", async () => {
    const { POST } = await import("@/app/api/v1/evaluations/route");
    mocks.requireActor.mockResolvedValue({
      actor: { id: "mentor-1", role: "mentor", unitId: "u-1", isActive: true }
    });

    const req = new NextRequest("http://localhost:3000/api/v1/evaluations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        internshipId: "11111111-1111-4111-8111-111111111111",
        disciplineScore: 105,
        workQualityScore: 90,
        initiativeScore: 85,
        collaborationScore: 88,
        summaryNotes: "Baik sekali"
      })
    });
    const res = await POST(req);
    expect(res.status).toBe(422);
  });

  it("POST /api/v1/admin/face-enrollment menolak 422 CONSENT_REQUIRED tanpa persetujuan privasi", async () => {
    const { POST } = await import("@/app/api/v1/admin/face-enrollment/route");
    mocks.requireActor.mockResolvedValue({
      actor: { id: "admin-1", role: "admin", unitId: "u-1", isActive: true }
    });

    const req = new NextRequest("http://localhost:3000/api/v1/admin/face-enrollment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        internId: "intern-1",
        consentRecorded: false
      })
    });
    const res = await POST(req);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe("CONSENT_REQUIRED");
  });

  it("GET /api/v1/notifications & POST /api/v1/admin/retention/purge meneruskan guard 403/ok", async () => {
    const { GET: getNotifs } = await import("@/app/api/v1/notifications/route");
    const { POST: postPurge } = await import("@/app/api/v1/admin/retention/purge/route");

    mocks.requireActor.mockResolvedValueOnce({
      response: NextResponse.json({ error: { code: "FORBIDDEN" } }, { status: 403 })
    });
    const purgeForbidden = await postPurge(
      new NextRequest("http://localhost:3000/api/v1/admin/retention/purge", { method: "POST" })
    );
    expect(purgeForbidden.status).toBe(403);

    mocks.requireActor.mockResolvedValueOnce({
      actor: { id: "user-1", role: "mentor", unitId: "u-1", isActive: true }
    });
    mocks.getSupabaseAdmin.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: async () => ({
                data: [{ id: "n-1", is_read: false }],
                error: null
              })
            })
          })
        })
      })
    });
    const notifRes = await getNotifs(new NextRequest("http://localhost:3000/api/v1/notifications"));
    expect(notifRes.status).toBe(200);
    const notifJson = await notifRes.json();
    expect(notifJson.unreadCount).toBe(1);
  });

  it("GET /api/v1/reports/map meneruskan guard & mengembalikan points kosong saat tidak ada penempatan", async () => {
    const { GET: getMap } = await import("@/app/api/v1/reports/map/route");
    mocks.requireActor.mockResolvedValue({
      actor: { id: "mentor-1", role: "mentor", unitId: "u-1", isActive: true }
    });
    mocks.getSupabaseAdmin.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: async () => ({ data: [], error: null })
        })
      })
    });

    const res = await getMap(new NextRequest("http://localhost:3000/api/v1/reports/map"));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.points).toEqual([]);
  });

  it("Admin lintas-unit pada GET /api/v1/reports/map & penolakan 409 DELETE /api/v1/admin/locations/{id} terpakai", async () => {
    const { GET: getMap } = await import("@/app/api/v1/reports/map/route");
    const { DELETE: deleteLoc } = await import("@/app/api/v1/admin/locations/[id]/route");

    const eqSpy = vi.fn();
    mocks.requireActor.mockResolvedValue({
      actor: { id: "admin-1", role: "admin", unitId: "unit-hc", isActive: true }
    });
    mocks.getSupabaseAdmin.mockReturnValue({
      from: () => ({
        select: () => ({
          eq: (...args: unknown[]) => {
            eqSpy(...args);
            return Promise.resolve({ data: [], error: null });
          },
          then: (resolve: (val: { data: unknown[]; error: null }) => void) =>
            resolve({ data: [], error: null })
        })
      })
    });

    const mapAllRes = await getMap(new NextRequest("http://localhost:3000/api/v1/reports/map"));
    expect(mapAllRes.status).toBe(200);
    expect(eqSpy).not.toHaveBeenCalled();

    mocks.getSupabaseAdmin.mockReturnValue({
      from: (table: string) => ({
        select: (_sel?: string, opts?: { count?: string; head?: boolean }) => {
          if (opts?.head) {
            return {
              eq: async () => ({ count: table === "internships" ? 2 : 0 })
            };
          }
          return {
            eq: () => ({
              maybeSingle: async () => ({ data: { id: "loc-1", name: "Kantor Pusat" } })
            })
          };
        }
      })
    });

    const delRes = await deleteLoc(
      new NextRequest("http://localhost:3000/api/v1/admin/locations/loc-1", { method: "DELETE" }),
      { params: Promise.resolve({ id: "loc-1" }) }
    );
    expect(delRes.status).toBe(409);
    const delJson = await delRes.json();
    expect(delJson.error.code).toBe("LOCATION_IN_USE");
  });

  it("GET /api/v1/leaves, /requests, dan /admin/audit-logs kompatibel dengan relasi FK migrasi 006", async () => {
    const { GET: getLeaves } = await import("@/app/api/v1/leaves/route");
    const { GET: getRequests } = await import("@/app/api/v1/requests/route");
    const { GET: getAuditLogs } = await import("@/app/api/v1/admin/audit-logs/route");

    const capturedSelects: Array<{ table: string; select: string }> = [];

    mocks.requireActor.mockResolvedValue({
      actor: { id: "intern-1", role: "intern", unitId: "u-1", isActive: true }
    });
    mocks.getInternPlacementContext.mockResolvedValue({
      ctx: {
        id: "ip-1",
        internId: "intern-1",
        mentorId: "mentor-1",
        unitId: "u-1",
        baseLocationId: "loc-1",
        startDate: "2026-12-01",
        endDate: "2026-12-31",
        accessMode: "active",
        graceUntilWib: "2027-01-01 23:59 WIB",
        schedules: [],
        holidayDates: new Set()
      }
    });
    mocks.getSupabaseAdmin.mockReturnValue({
      from: (table: string) => ({
        select: (sel: string) => {
          capturedSelects.push({ table, select: sel });
          if (table === "profiles") {
            return {
              in: async () => ({
                data: [{ id: "admin-1", full_name: "Admin TIMAH", role: "admin" }],
                error: null
              })
            };
          }
          return {
            eq: () => ({
              order: async () => ({ data: [], error: null })
            }),
            order: () => ({
              limit: async () => ({
                data: [
                  {
                    id: "aud-1",
                    actor_id: "admin-1",
                    action: "admin_location_updated",
                    target_type: "location",
                    target_id: "loc-1",
                    metadata_safe: {},
                    created_at: "2026-12-31T00:00:00Z"
                  },
                  {
                    id: "aud-2",
                    actor_id: "deleted-user-id",
                    action: "intern_check_in",
                    target_type: "attendance_day",
                    target_id: "day-1",
                    metadata_safe: {},
                    created_at: "2026-12-31T00:00:00Z"
                  }
                ],
                error: null
              })
            })
          };
        }
      })
    });

    const leavesRes = await getLeaves(new NextRequest("http://localhost:3000/api/v1/leaves"));
    expect(leavesRes.status).toBe(200);
    const reqsRes = await getRequests(new NextRequest("http://localhost:3000/api/v1/requests"));
    expect(reqsRes.status).toBe(200);

    mocks.requireActor.mockResolvedValueOnce({
      actor: { id: "admin-1", role: "admin", unitId: "u-1", isActive: true }
    });
    const auditRes = await getAuditLogs(
      new NextRequest("http://localhost:3000/api/v1/admin/audit-logs?limit=10")
    );
    expect(auditRes.status).toBe(200);
    const auditJson = await auditRes.json();
    expect(auditJson.items[0].actor).toEqual({ full_name: "Admin TIMAH", role: "admin" });
    expect(auditJson.items[1].actor).toBeNull();

    const leaveSel = capturedSelects.find((c) => c.table === "leave_requests")?.select ?? "";
    const reqSel = capturedSelects.find((c) => c.table === "review_requests")?.select ?? "";
    const auditSel = capturedSelects.find((c) => c.table === "audit_logs")?.select ?? "";

    expect(leaveSel).toContain("!reviewer_id");
    expect(leaveSel).not.toContain("leave_requests_reviewer_id_fkey");
    expect(reqSel).toContain("!reviewer_id");
    expect(reqSel).not.toContain("review_requests_reviewer_id_fkey");
    expect(auditSel).toBe("*");
  });
});
