import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  getInternPlacementContext: vi.fn(),
  getSupabaseAdmin: vi.fn(),
  writeAuditLog: vi.fn().mockResolvedValue(undefined),
  checkIdempotencyKey: vi.fn(),
  saveIdempotencyResponse: vi.fn().mockResolvedValue(undefined),
  ensureAttendanceDay: vi.fn(),
  resolveLocationForDate: vi.fn(),
  resolveScheduleForDate: vi.fn(),
  storeEvidenceFile: vi.fn(),
  rollbackEvidence: vi.fn().mockResolvedValue(undefined),
  recalculateAttendanceDay: vi.fn()
}));

vi.mock("@/lib/server/auth-guard", () => ({
  requireActor: mocks.requireActor,
  getInternPlacementContext: mocks.getInternPlacementContext
}));

vi.mock("@/lib/server/supabase-admin", () => ({
  getSupabaseAdmin: mocks.getSupabaseAdmin
}));

vi.mock("@/lib/server/audit", () => ({
  writeAuditLog: mocks.writeAuditLog
}));

vi.mock("@/lib/server/idempotency", () => ({
  hashRequestPayload: () => "hash-mock",
  checkIdempotencyKey: mocks.checkIdempotencyKey,
  saveIdempotencyResponse: mocks.saveIdempotencyResponse
}));

vi.mock("@/lib/server/attendance-service", () => ({
  ensureAttendanceDay: mocks.ensureAttendanceDay,
  resolveLocationForDate: mocks.resolveLocationForDate,
  resolveScheduleForDate: mocks.resolveScheduleForDate,
  storeEvidenceFile: mocks.storeEvidenceFile,
  rollbackEvidence: mocks.rollbackEvidence,
  recalculateAttendanceDay: mocks.recalculateAttendanceDay
}));

import { handleRegularAttendanceSubmission } from "@/lib/server/regular-attendance";

/** Membuat JPEG sintetis valid berukuran 320x320 minimal tanpa EXIF */
function createMinimalValidJpegBase64(): string {
  const bytes = Buffer.from([
    0xff, 0xd8, // SOI
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x01, 0x40, 0x01, 0x40, 0x01, 0x01, 0x11, 0x00, // SOF0 320x320
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, // SOS
    0x00,
    0xff, 0xd9 // EOI
  ]);
  return bytes.toString("base64");
}

describe("P2 Face Verification saat GPS Valid & Borderline", () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FACE_VERIFICATION_ENABLED = "true";
    process.env.FACEPP_API_KEY = "test-key";
    process.env.FACEPP_API_SECRET = "test-secret";
    process.env.FACE_MATCH_THRESHOLD = "75";
    delete process.env.FACE_FASTAPI_URL;
  });

  afterEach(() => {
    process.env = { ...envBackup };
    vi.unstubAllGlobals();
  });

  function setupCommonMocks(options?: { failInsertList?: Record<string, unknown>[]; faceLogs?: Record<string, unknown>[] }) {
    const faceLogs = options?.faceLogs ?? [];
    const eventInserts = options?.failInsertList ?? [];

    mocks.requireActor.mockResolvedValue({
      actor: {
        id: "intern-1",
        email: "adha@magang.timah.ac.id",
        fullName: "Adha",
        role: "intern",
        unitId: "unit-1",
        internCode: "MG-099",
        isActive: true
      }
    });

    mocks.getInternPlacementContext.mockResolvedValue({
      ctx: {
        id: "ship-1",
        internId: "intern-1",
        mentorId: "mentor-1",
        unitId: "unit-1",
        baseLocationId: "loc-1",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        accessMode: "active",
        graceUntilWib: "2027-01-01 23:59 WIB",
        schedules: [],
        holidayDates: new Set()
      }
    });

    mocks.resolveScheduleForDate.mockReturnValue({
      isWorkingDay: true,
      isHoliday: false
    });

    mocks.checkIdempotencyKey.mockResolvedValue({
      key: "idem-face-test",
      requestHash: "hash-mock"
    });

    mocks.ensureAttendanceDay.mockResolvedValue({
      id: "day-1",
      location_snapshot_lat: null,
      location_snapshot_lng: null,
      location_snapshot_radius: null
    });

    mocks.resolveLocationForDate.mockResolvedValue({
      id: "loc-1",
      name: "Kantor Pusat",
      latitude: -2.11452,
      longitude: 106.10941,
      radiusMeters: 100,
      maxAccuracyMeters: 50,
      isActive: true
    });

    mocks.storeEvidenceFile.mockResolvedValue({
      evidenceId: "evd-1",
      storageKey: "intern-1/2026-12-30/in.jpg"
    });

    mocks.recalculateAttendanceDay.mockResolvedValue({
      dailyStatus: "menunggu_tinjauan",
      lateMinutes: 0
    });

    mocks.getSupabaseAdmin.mockReturnValue({
      from: (table: string) => {
        if (table === "attendance_events") {
          return {
            select: () => ({
              eq: async () => ({ data: [] })
            }),
            insert: (payload: Record<string, unknown>) => {
              eventInserts.push(payload);
              return {
                select: () => ({
                  single: async () => ({ data: { id: "evt-1" }, error: null })
                })
              };
            }
          };
        }
        if (table === "face_enrollments") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { face_token: "enrolled_tok_1", status: "active" }
                  })
                })
              })
            })
          };
        }
        if (table === "face_verification_logs") {
          return {
            insert: async (payload: Record<string, unknown>) => {
              faceLogs.push(payload);
              return { error: null };
            }
          };
        }
        if (table === "review_requests") {
          return {
            insert: async () => ({ error: null })
          };
        }
        throw new Error(`Unexpected table: ${table}`);
      }
    });
  }

  it("menolak HTTP 422 FACE_MISMATCH (tidak keabsen) ketika wajah tidak cocok walaupun GPS borderline", async () => {
    const faceLogInserts: Record<string, unknown>[] = [];
    const eventInserts: Record<string, unknown>[] = [];
    setupCommonMocks({ failInsertList: eventInserts, faceLogs: faceLogInserts });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ confidence: 41.2 }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    // ~109 m utara dari (-2.11452, 106.10941), akurasi 12 m => borderline_gps
    const req = new NextRequest("http://localhost:3000/api/v1/attendance/in", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "idem-face-test"
      },
      body: JSON.stringify({
        photoBase64: createMinimalValidJpegBase64(),
        lat: -2.11354,
        lng: 106.10941,
        accuracy: 12,
        sampled_at: new Date().toISOString(),
        is_mock: false
      })
    });

    const res = await handleRegularAttendanceSubmission(req, "in");
    expect(res.status).toBe(422);
    const body = await res.json();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(body.error.code).toBe("FACE_MISMATCH");
    expect(body.error.message).toContain("41.2");

    // Tidak boleh mencatat event presensi atau upload evidence
    expect(eventInserts).toHaveLength(0);
    expect(mocks.storeEvidenceFile).not.toHaveBeenCalled();

    // Tetap mencatat log penolakan wajah untuk audit
    expect(faceLogInserts).toHaveLength(1);
    expect(faceLogInserts[0]).toMatchObject({
      attendance_event_id: null,
      decision: "pending_review",
      match_confidence: 41.2
    });
    expect(mocks.writeAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "attendance_in_rejected_face_mismatch" })
    );
  });

  it("tetap mencatat pending_review (201) bila GPS borderline tetapi wajah lulus (confidence >= 75)", async () => {
    const faceLogInserts: Record<string, unknown>[] = [];
    const eventInserts: Record<string, unknown>[] = [];
    setupCommonMocks({ failInsertList: eventInserts, faceLogs: faceLogInserts });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ confidence: 91.5 }), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost:3000/api/v1/attendance/in", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "idem-face-test"
      },
      body: JSON.stringify({
        photoBase64: createMinimalValidJpegBase64(),
        lat: -2.11354,
        lng: 106.10941,
        accuracy: 12,
        sampled_at: new Date().toISOString(),
        is_mock: false
      })
    });

    const res = await handleRegularAttendanceSubmission(req, "in");
    expect(res.status).toBe(201);
    const body = await res.json();

    expect(eventInserts).toHaveLength(1);
    expect(body.validationStatus).toBe("pending_review");
    expect(body.faceVerification).toMatchObject({
      provider: "facepp",
      decision: "passed",
      matchConfidence: 91.5
    });
  });

  it("menolak HTTP 422 bila thresholds['1e-5'] Face++ lebih tinggi dari confidence walau skor > 75", async () => {
    const faceLogInserts: Record<string, unknown>[] = [];
    const eventInserts: Record<string, unknown>[] = [];
    setupCommonMocks({ failInsertList: eventInserts, faceLogs: faceLogInserts });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          confidence: 76.2,
          thresholds: { "1e-3": 62.3, "1e-4": 69.1, "1e-5": 78.4 }
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost:3000/api/v1/attendance/in", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "idem-face-strict-1e5"
      },
      body: JSON.stringify({
        photoBase64: createMinimalValidJpegBase64(),
        lat: -2.11452,
        lng: 106.10941,
        accuracy: 10,
        sampled_at: new Date().toISOString(),
        is_mock: false
      })
    });

    const res = await handleRegularAttendanceSubmission(req, "in");
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe("FACE_MISMATCH");
    expect(eventInserts).toHaveLength(0);
    expect(faceLogInserts[0]).toMatchObject({
      decision: "pending_review",
      threshold_used: 78.4
    });
  });

  it("menolak HTTP 422 FACE_VERIFICATION_UNAVAILABLE bila Face++ gagal memverifikasi (tidak mencatat absen)", async () => {
    const faceLogInserts: Record<string, unknown>[] = [];
    const eventInserts: Record<string, unknown>[] = [];
    setupCommonMocks({ failInsertList: eventInserts, faceLogs: faceLogInserts });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error_message: "CONCURRENCY_LIMIT_EXCEEDED" }), { status: 403 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost:3000/api/v1/attendance/in", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "idem-face-unavailable"
      },
      body: JSON.stringify({
        photoBase64: createMinimalValidJpegBase64(),
        lat: -2.11452,
        lng: 106.10941,
        accuracy: 10,
        sampled_at: new Date().toISOString(),
        is_mock: false
      })
    });

    const res = await handleRegularAttendanceSubmission(req, "in");
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe("FACE_VERIFICATION_UNAVAILABLE");
    expect(body.error.message).not.toContain("dialihkan ke tinjauan Mentor");
    expect(eventInserts).toHaveLength(0);
    expect(faceLogInserts[0]).toMatchObject({ decision: "service_unavailable" });
  });

  it("menolak HTTP 422 FACE_MISMATCH dengan pesan foto jelas jika Face++ mengembalikan INVALID_IMAGE_SIZE", async () => {
    const faceLogInserts: Record<string, unknown>[] = [];
    const eventInserts: Record<string, unknown>[] = [];
    setupCommonMocks({ failInsertList: eventInserts, faceLogs: faceLogInserts });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error_message: "INVALID_IMAGE_SIZE: image_file2" }), { status: 400 })
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost:3000/api/v1/attendance/in", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "idem-face-invalid-img-size"
      },
      body: JSON.stringify({
        photoBase64: createMinimalValidJpegBase64(),
        lat: -2.11452,
        lng: 106.10941,
        accuracy: 10,
        sampled_at: new Date().toISOString(),
        is_mock: false
      })
    });

    const res = await handleRegularAttendanceSubmission(req, "in");
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.code).toBe("FACE_MISMATCH");
    expect(body.error.message).toContain("4096x4096");
    expect(body.error.message).not.toContain("dialihkan ke tinjauan Mentor");
    expect(eventInserts).toHaveLength(0);
  });
});
