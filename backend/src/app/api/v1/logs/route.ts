import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor, getInternPlacementContext } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import {
  checkIdempotencyKey,
  hashRequestPayload,
  saveIdempotencyResponse
} from "@/lib/server/idempotency";
import { recalculateAttendanceDay } from "@/lib/server/attendance-service";
import { writeAuditLog } from "@/lib/server/audit";
import { toWibDateString } from "@/lib/domain/time-wib";

const LogSchema = z.object({
  attendanceDayId: z.string().uuid().optional(),
  workDateWib: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  progressSummary: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length > 0, {
      message: "Progres Kegiatan wajib diisi dan tidak boleh hanya berisi spasi."
    }),
  progressPercent: z
    .number()
    .int("Persentase progres harus bilangan bulat 0-100.")
    .min(0, "Persentase progres minimal 0%.")
    .max(100, "Persentase progres maksimal 100%.")
    .optional()
    .default(100),
  obstacles: z.string().optional().nullable(),
  nextPlan: z.string().optional().nullable()
});

export async function POST(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["intern"],
    rateLimit: { scope: "intern:logs", maxRequests: 30 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const nowUtc = new Date();
  const todayWib = toWibDateString(nowUtc);

  const { ctx } = await getInternPlacementContext(actor.id, nowUtc);
  if (!ctx) {
    return apiError(422, "PLACEMENT_NOT_FOUND", "Penempatan magang tidak ditemukan.");
  }
  if (ctx.accessMode === "frozen_view_only") {
    return apiError(
      403,
      "ACCOUNT_FROZEN_VIEW_ONLY",
      "Akun dalam mode hanya baca (View-Only) dan tidak dapat mengisi jurnal."
    );
  }

  let bodyRaw: unknown;
  try {
    bodyRaw = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = LogSchema.safeParse(bodyRaw);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Isian jurnal tidak valid.");
  }
  const input = parsed.data;

  // Header Idempotency-Key mencegah duplikasi jurnal saat pengiriman ulang (FR-26, U-09)
  const rawKey = request.headers.get("Idempotency-Key");
  let idem: Awaited<ReturnType<typeof checkIdempotencyKey>> | null = null;
  if (rawKey) {
    const reqHash = hashRequestPayload({
      attendanceDayId: input.attendanceDayId ?? null,
      workDateWib: input.workDateWib ?? todayWib,
      progressSummary: input.progressSummary,
      progressPercent: input.progressPercent,
      obstacles: input.obstacles ?? null,
      nextPlan: input.nextPlan ?? null
    });
    const checked = await checkIdempotencyKey({
      actorId: actor.id,
      operation: "logs:upsert",
      rawKey,
      requestHash: reqHash
    });
    if ("errorResponse" in checked) {
      return checked.errorResponse;
    }
    if (checked.cachedResponse) {
      return checked.cachedResponse;
    }
    idem = checked;
  }

  const db = getSupabaseAdmin();
  const targetDateWib = input.workDateWib ?? todayWib;

  const dayQuery = input.attendanceDayId
    ? db
        .from("attendance_days")
        .select("*")
        .eq("id", input.attendanceDayId)
        .eq("internship_id", ctx.id)
        .maybeSingle()
    : db
        .from("attendance_days")
        .select("*")
        .eq("internship_id", ctx.id)
        .eq("work_date_wib", targetDateWib)
        .maybeSingle();

  const { data: dayRow } = await dayQuery;
  if (!dayRow) {
    return apiError(
      422,
      "ATTENDANCE_DAY_NOT_FOUND",
      "Jurnal baru dapat diisi setelah presensi masuk tercatat pada tanggal kerja tersebut."
    );
  }

  // Cek ada presensi masuk yang tidak ditolak (termasuk pending_review sesuai FR-20) atau koreksi masuk
  const [{ data: events }, { data: pendingReqs }] = await Promise.all([
    db
      .from("attendance_events")
      .select("id")
      .eq("attendance_day_id", dayRow.id)
      .eq("event_type", "in")
      .neq("validation_status", "rejected"),
    db
      .from("review_requests")
      .select("id")
      .eq("attendance_day_id", dayRow.id)
      .eq("request_type", "in")
      .eq("status", "pending")
  ]);

  // Izinkan isi jurnal bila hari ini sudah masuk/pending masuk, ATAU hari lampau untuk persiapan koreksi pulang
  const isPastDayForCorrection = dayRow.work_date_wib < todayWib;
  if (!isPastDayForCorrection && (events?.length ?? 0) === 0 && (pendingReqs?.length ?? 0) === 0) {
    return apiError(
      422,
      "CHECKIN_REQUIRED_FIRST",
      "Silakan lakukan Presensi Masuk terlebih dahulu sebelum mengisi Jurnal Harian."
    );
  }

  let { data: logRow, error: upsertErr } = await db
    .from("daily_logs")
    .upsert(
      {
        attendance_day_id: dayRow.id,
        progress_summary: input.progressSummary,
        progress_percent: input.progressPercent,
        obstacles: input.obstacles?.trim() || null,
        next_plan: input.nextPlan?.trim() || null,
        updated_at: nowUtc.toISOString()
      },
      { onConflict: "attendance_day_id" }
    )
    .select("*")
    .single();

  if (upsertErr && upsertErr.code === "42703") {
    const fallbackRes = await db
      .from("daily_logs")
      .upsert(
        {
          attendance_day_id: dayRow.id,
          progress_summary: input.progressSummary,
          obstacles: input.obstacles?.trim() || null,
          next_plan: input.nextPlan?.trim() || null,
          updated_at: nowUtc.toISOString()
        },
        { onConflict: "attendance_day_id" }
      )
      .select("*")
      .single();
    logRow = fallbackRes.data;
    upsertErr = fallbackRes.error;
  }

  if (upsertErr || !logRow) {
    return apiError(500, "LOG_SAVE_FAILED", upsertErr?.message ?? "Gagal menyimpan jurnal harian.");
  }

  const recalc = await recalculateAttendanceDay(dayRow.id, ctx, nowUtc, dayRow);
  const responseBody = {
    dailyLogId: logRow.id,
    attendanceDayId: dayRow.id,
    workDateWib: dayRow.work_date_wib,
    progressPercent: (logRow as { progress_percent?: number }).progress_percent ?? input.progressPercent,
    dailyStatus: recalc.dailyStatus,
    checkoutUnlocked: true
  };

  await Promise.all([
    writeAuditLog({
      actorId: actor.id,
      action: "daily_log_saved",
      targetType: "daily_log",
      targetId: logRow.id,
      metadataSafe: {
        attendanceDayId: dayRow.id,
        workDateWib: dayRow.work_date_wib,
        progressPercent: input.progressPercent
      }
    }),
    idem
      ? saveIdempotencyResponse({
          actorId: actor.id,
          operation: "logs:upsert",
          key: idem.key,
          requestHash: idem.requestHash,
          statusCode: 200,
          responseBody
        })
      : Promise.resolve()
  ]);

  return apiSuccess(responseBody, 200);
}
