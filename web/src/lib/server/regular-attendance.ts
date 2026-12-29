import { NextRequest } from "next/server";
import { requireActor, getInternPlacementContext } from "./auth-guard";
import { apiError, apiSuccess } from "./http";
import { getSupabaseAdmin } from "./supabase-admin";
import {
  checkIdempotencyKey,
  hashRequestPayload,
  saveIdempotencyResponse
} from "./idempotency";
import { validateAndStripJpegExif } from "../domain/image-jpeg";
import { evaluateGpsCheck } from "../domain/haversine";
import { toWibDateString, toWibTimeString } from "../domain/time-wib";
import {
  ensureAttendanceDay,
  recalculateAttendanceDay,
  resolveLocationForDate,
  resolveScheduleForDate,
  rollbackEvidence,
  storeEvidenceFile
} from "./attendance-service";
import { writeAuditLog } from "./audit";

/**
 * Handler bersama untuk POST /api/v1/attendance/in dan POST /api/v1/attendance/out
 * agar aturan foto JPEG (tanpa EXIF), GPS Haversine, Idempotency-Key, dan rollback seragam.
 */
export async function handleRegularAttendanceSubmission(
  request: NextRequest,
  eventType: "in" | "out"
) {
  const auth = await requireActor(request, { allowedRoles: ["intern"] });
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

  // HTTP 403 untuk akun mode View-Only atau belum mulai sesuai konvensi SRS
  if (ctx.accessMode === "frozen_view_only") {
    return apiError(
      403,
      "ACCOUNT_FROZEN_VIEW_ONLY",
      "Akun dalam mode hanya baca (View-Only) dan tidak dapat mencatat presensi."
    );
  }
  if (ctx.accessMode !== "active") {
    return apiError(
      422,
      "INTERNSHIP_INACTIVE_PERIOD",
      "Presensi reguler hanya tersedia selama periode magang aktif."
    );
  }

  const sched = resolveScheduleForDate(ctx, todayWib);
  if (!sched.isWorkingDay) {
    return apiError(
      422,
      "NOT_A_WORKING_DAY",
      sched.isHoliday
        ? "Hari ini adalah hari libur unit."
        : "Hari ini bukan hari kerja terjadwal."
    );
  }

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  let rawPhotoBytes: Buffer | null = null;
  let lat = Number.NaN;
  let lng = Number.NaN;
  let accuracy = Number.NaN;
  let sampledAtRaw = "";
  let isMockGps = false;
  let noteReason = "";

  if (contentType.includes("application/json")) {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
    }
    const rawB64 = String(body.photoBase64 ?? "").replace(/^data:image\/jpeg;base64,/i, "").trim();
    if (!rawB64) {
      return apiError(422, "PHOTO_REQUIRED", "Foto kamera langsung wajib dilampirkan.");
    }
    rawPhotoBytes = Buffer.from(rawB64, "base64");
    lat = Number(body.lat);
    lng = Number(body.lng);
    accuracy = Number(body.accuracy);
    sampledAtRaw = String(body.sampled_at ?? "");
    isMockGps = body.is_mock === true || String(body.is_mock ?? "false").toLowerCase() === "true";
    noteReason = String(body.reason ?? "").trim();
  } else {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return apiError(422, "INVALID_FORM_DATA", "Permintaan harus menggunakan multipart/form-data.");
    }

    const photoFile = form.get("photo");
    lat = Number(form.get("lat"));
    lng = Number(form.get("lng"));
    accuracy = Number(form.get("accuracy"));
    sampledAtRaw = String(form.get("sampled_at") ?? "");
    isMockGps = String(form.get("is_mock") ?? "false").toLowerCase() === "true";
    noteReason = String(form.get("reason") ?? "").trim();

    if (!(photoFile instanceof File)) {
      return apiError(422, "PHOTO_REQUIRED", "Foto kamera langsung wajib dilampirkan.");
    }
    rawPhotoBytes = Buffer.from(await photoFile.arrayBuffer());
  }

  let cleanJpeg;
  try {
    cleanJpeg = validateAndStripJpegExif(rawPhotoBytes);
  } catch (err) {
    return apiError(422, "INVALID_PHOTO", (err as Error).message);
  }

  const operation = eventType === "in" ? "attendance:in" : "attendance:out";
  const requestHash = hashRequestPayload({
    workDateWib: todayWib,
    eventType,
    lat: Number.isFinite(lat) ? lat.toFixed(6) : "NaN",
    lng: Number.isFinite(lng) ? lng.toFixed(6) : "NaN",
    accuracy: Number.isFinite(accuracy) ? accuracy.toFixed(2) : "NaN",
    sampledAtRaw,
    isMockGps,
    photoSha256: cleanJpeg.sha256
  });

  const idem = await checkIdempotencyKey({
    actorId: actor.id,
    operation,
    rawKey: request.headers.get("Idempotency-Key"),
    requestHash
  });
  if ("errorResponse" in idem) {
    return idem.errorResponse;
  }
  if (idem.cachedResponse) {
    return idem.cachedResponse;
  }

  const db = getSupabaseAdmin();
  const dayRow = await ensureAttendanceDay(ctx, todayWib);

  // Cek apakah sudah pernah tercatat (kecuali rejected) untuk hari & event yang sama
  const { data: existingEvents } = await db
    .from("attendance_events")
    .select("id, event_type, validation_status")
    .eq("attendance_day_id", dayRow.id);

  const existingList = existingEvents ?? [];
  const hasNonRejectedSameType = existingList.some(
    (e) => e.event_type === eventType && e.validation_status !== "rejected"
  );
  if (hasNonRejectedSameType) {
    return apiError(
      409,
      "ALREADY_RECORDED",
      eventType === "in"
        ? "Presensi masuk hari ini sudah tercatat."
        : "Presensi pulang hari ini sudah tercatat."
    );
  }

  // Untuk Presensi Pulang: wajib sudah masuk (approved/pending_review) & wajib sudah isi Jurnal Harian
  if (eventType === "out") {
    const hasIn = existingList.some(
      (e) => e.event_type === "in" && e.validation_status !== "rejected"
    );
    if (!hasIn) {
      return apiError(
        422,
        "CHECKIN_REQUIRED_FIRST",
        "Presensi pulang ditolak karena belum ada catatan presensi masuk hari ini."
      );
    }

    const { data: dailyLog } = await db
      .from("daily_logs")
      .select("id")
      .eq("attendance_day_id", dayRow.id)
      .maybeSingle();

    if (!dailyLog) {
      return apiError(
        422,
        "DAILY_LOG_REQUIRED_BEFORE_CHECKOUT",
        "Isi dan unggah Jurnal Harian terlebih dahulu sebelum melakukan Presensi Pulang."
      );
    }
  }

  // Tentukan titik acuan lokasi: pulang mengikuti snapshot saat masuk (atau penempatan aktif)
  const resolvedLoc = await resolveLocationForDate(ctx, todayWib);
  const targetLat =
    eventType === "out" && dayRow.location_snapshot_lat !== null
      ? Number(dayRow.location_snapshot_lat)
      : resolvedLoc?.latitude;
  const targetLng =
    eventType === "out" && dayRow.location_snapshot_lng !== null
      ? Number(dayRow.location_snapshot_lng)
      : resolvedLoc?.longitude;
  const targetRadius =
    eventType === "out" && dayRow.location_snapshot_radius !== null
      ? Number(dayRow.location_snapshot_radius)
      : resolvedLoc?.radiusMeters;

  if (
    !resolvedLoc ||
    !resolvedLoc.isActive ||
    targetLat === undefined ||
    targetLng === undefined ||
    targetRadius === undefined
  ) {
    return apiError(422, "LOCATION_UNAVAILABLE", "Lokasi presensi tidak aktif atau belum diatur Admin.");
  }

  const gpsResult = evaluateGpsCheck({
    lat,
    lng,
    accuracy,
    sampledAtUtc: new Date(sampledAtRaw),
    serverNowUtc: nowUtc,
    isMockGps,
    targetLat,
    targetLng,
    radiusMeters: targetRadius,
    maxAccuracyMeters: resolvedLoc.maxAccuracyMeters
  });

  if (gpsResult.outcome === "rejected") {
    return apiError(gpsResult.httpStatus, gpsResult.reasonCode, gpsResult.message);
  }

  const stored = await storeEvidenceFile({
    ownerId: actor.id,
    kind: eventType === "in" ? "attendance_in" : "attendance_out",
    buffer: cleanJpeg.buffer,
    mimeType: "image/jpeg",
    widthPx: cleanJpeg.width,
    heightPx: cleanJpeg.height,
    sha256: cleanJpeg.sha256,
    workDateWib: todayWib
  });

  try {
    const { data: evInserted, error: evErr } = await db
      .from("attendance_events")
      .insert({
        attendance_day_id: dayRow.id,
        event_type: eventType,
        server_time_utc: nowUtc.toISOString(),
        source: "regular",
        sampled_at_utc: new Date(sampledAtRaw).toISOString(),
        accuracy_m: accuracy,
        distance_m: gpsResult.distanceMeters,
        is_mock_gps: isMockGps,
        validation_status: gpsResult.outcome,
        validation_reason: gpsResult.message,
        evidence_id: stored.evidenceId
      })
      .select("id")
      .single();

    if (evErr || !evInserted) {
      throw new Error(evErr?.message ?? "Gagal menyimpan peristiwa presensi.");
    }

    if (gpsResult.outcome === "pending_review") {
      await db.from("review_requests").insert({
        attendance_day_id: dayRow.id,
        internship_id: ctx.id,
        attendance_event_id: evInserted.id,
        request_type: eventType,
        original_time_utc: nowUtc.toISOString(),
        proposed_time_utc: nowUtc.toISOString(),
        reason_category: isMockGps ? "mock_gps" : "borderline_gps",
        reason_note: noteReason || gpsResult.message,
        status: "pending"
      });
    }

    const recalc = await recalculateAttendanceDay(dayRow.id, ctx, nowUtc);
    await writeAuditLog({
      actorId: actor.id,
      action: eventType === "in" ? "attendance_check_in" : "attendance_check_out",
      targetType: "attendance_event",
      targetId: evInserted.id,
      metadataSafe: {
        workDateWib: todayWib,
        validationStatus: gpsResult.outcome,
        reasonCode: gpsResult.reasonCode,
        dailyStatus: recalc.dailyStatus
      }
    });

    const responseBody = {
      attendanceDayId: dayRow.id,
      eventId: evInserted.id,
      eventType,
      validationStatus: gpsResult.outcome,
      reasonCode: gpsResult.reasonCode,
      message: gpsResult.message,
      serverTimeUtc: nowUtc.toISOString(),
      timeWib: toWibTimeString(nowUtc),
      distanceMeters: gpsResult.distanceMeters,
      dailyStatus: recalc.dailyStatus,
      lateMinutes: recalc.lateMinutes
    };

    const statusCode = 201;
    await saveIdempotencyResponse({
      actorId: actor.id,
      operation,
      key: idem.key,
      requestHash: idem.requestHash,
      statusCode,
      responseBody
    });

    return apiSuccess(responseBody, statusCode);
  } catch (err) {
    await rollbackEvidence(stored.evidenceId, stored.storageKey);
    return apiError(500, "ATTENDANCE_SAVE_FAILED", (err as Error).message);
  }
}
