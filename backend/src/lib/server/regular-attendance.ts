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
import {
  isFaceVerificationEnabled,
  verifyFaceWithProvider,
  type FaceVerificationProviderResult
} from "./face-service";

/**
 * Handler bersama untuk POST /api/v1/attendance/in dan POST /api/v1/attendance/out
 * agar aturan foto JPEG (tanpa EXIF), GPS Haversine, Idempotency-Key, dan rollback seragam.
 */
export async function handleRegularAttendanceSubmission(
  request: NextRequest,
  eventType: "in" | "out"
) {
  const auth = await requireActor(request, {
    allowedRoles: ["intern"],
    rateLimit: { scope: `attendance:${eventType}`, maxRequests: 25 }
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
  let useNonBiometricFallback = false;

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
    useNonBiometricFallback =
      body.use_non_biometric === true ||
      String(body.use_non_biometric ?? "false").toLowerCase() === "true";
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
    useNonBiometricFallback =
      String(form.get("use_non_biometric") ?? "false").toLowerCase() === "true";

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

  // Jalankan pengecekan event hari ini, jurnal (jika pulang), dan lokasi efektif secara paralel
  const [{ data: existingEvents }, dailyLogRes, resolvedLoc] = await Promise.all([
    db
      .from("attendance_events")
      .select("id, event_type, validation_status")
      .eq("attendance_day_id", dayRow.id),
    eventType === "out"
      ? db.from("daily_logs").select("id").eq("attendance_day_id", dayRow.id).maybeSingle()
      : Promise.resolve({ data: null }),
    resolveLocationForDate(ctx, todayWib)
  ]);

  // Cek apakah sudah pernah tercatat (kecuali rejected) untuk hari & event yang sama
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

    if (!dailyLogRes.data) {
      return apiError(
        422,
        "DAILY_LOG_REQUIRED_BEFORE_CHECKOUT",
        "Isi dan unggah Jurnal Harian terlebih dahulu sebelum melakukan Presensi Pulang."
      );
    }
  }

  // Tentukan titik acuan lokasi: pulang mengikuti snapshot saat masuk (atau penempatan aktif)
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

  // Tahap Lanjutan P2: Verifikasi wajah wajib dijalankan bila FACE_VERIFICATION_ENABLED=true
  // (termasuk saat GPS borderline, supaya wajah yang berbeda tidak bisa lolos presensi)
  let finalOutcome = gpsResult.outcome;
  let finalReasonCode = gpsResult.reasonCode;
  let finalMessage = gpsResult.message;
  let faceVerifResult: FaceVerificationProviderResult | null = null;

  if (isFaceVerificationEnabled()) {
    const gpsAlreadyPendingReview = gpsResult.outcome === "pending_review";
    if (useNonBiometricFallback) {
      finalOutcome = "pending_review";
      finalReasonCode = gpsAlreadyPendingReview
        ? `${gpsResult.reasonCode}_AND_NON_BIOMETRIC`
        : "NON_BIOMETRIC_FALLBACK_REVIEW";
      finalMessage = gpsAlreadyPendingReview
        ? `${gpsResult.message} Selain itu: Peserta memilih jalur non-biometrik; diteruskan untuk tinjauan Mentor.`
        : "Peserta memilih jalur non-biometrik; diteruskan untuk tinjauan Mentor.";
    } else {
      const { data: enrollment } = await db
        .from("face_enrollments")
        .select("face_token, evidence_id, status")
        .eq("intern_id", actor.id)
        .eq("status", "active")
        .maybeSingle();

      if (!enrollment?.face_token) {
        return apiError(
          422,
          "FACE_ENROLLMENT_REQUIRED",
          "Wajah Anda belum didaftarkan untuk verifikasi biometrik. Hubungi Admin untuk mendaftarkan wajah terlebih dahulu."
        );
      }

      const loadEnrolledPhoto = async (): Promise<Buffer | null> => {
        if (!enrollment.evidence_id) return null;
        const { data: enrolledEv } = await db
          .from("evidence")
          .select("storage_bucket, storage_key")
          .eq("id", enrollment.evidence_id)
          .maybeSingle();
        if (!enrolledEv?.storage_bucket || !enrolledEv?.storage_key) return null;
        const { data: downloaded } = await db.storage
          .from(enrolledEv.storage_bucket)
          .download(enrolledEv.storage_key);
        return downloaded ? Buffer.from(await downloaded.arrayBuffer()) : null;
      };

      const isSimulationToken = enrollment.face_token.startsWith("sim_");
      if (isSimulationToken && !enrollment.evidence_id) {
        return apiError(
          422,
          "FACE_ENROLLMENT_REQUIRED",
          "Pendaftaran wajah Anda masih dalam mode simulasi tanpa foto asli. Minta Admin mendaftarkan ulang foto wajah Anda."
        );
      }

      const initialPhotoBuffer = isSimulationToken ? await loadEnrolledPhoto() : null;
      if (isSimulationToken && !initialPhotoBuffer) {
        return apiError(
          422,
          "FACE_ENROLLMENT_REQUIRED",
          "Foto pendaftaran wajah tidak ditemukan di penyimpanan. Minta Admin mendaftarkan ulang wajah Anda."
        );
      }

      faceVerifResult = await verifyFaceWithProvider({
        photoBuffer: cleanJpeg.buffer,
        enrolledFaceToken: enrollment.face_token,
        enrolledPhotoBuffer: initialPhotoBuffer
      });

      // Bila token Face++ kedaluwarsa (HTTP 400 INVALID_FACE_TOKEN) atau layanan token gagal, ulangi memakai foto pendaftaran tersimpan
      if (
        !isSimulationToken &&
        faceVerifResult.decision === "service_unavailable" &&
        enrollment.evidence_id
      ) {
        const enrolledPhotoBuffer = await loadEnrolledPhoto();
        if (enrolledPhotoBuffer) {
          faceVerifResult = await verifyFaceWithProvider({
            photoBuffer: cleanJpeg.buffer,
            enrolledFaceToken: enrollment.face_token,
            enrolledPhotoBuffer
          });
        }
      }

      // Bila wajah tidak cocok, mode simulasi belum terkonfigurasi, atau verifikasi wajah gagal dipastikan -> tolak keras HTTP 422
      if (
        faceVerifResult.decision === "pending_review" ||
        faceVerifResult.decision === "skipped_non_biometric" ||
        faceVerifResult.decision === "service_unavailable"
      ) {
        const rejectionCode =
          faceVerifResult.decision === "pending_review"
            ? "FACE_MISMATCH"
            : "FACE_VERIFICATION_UNAVAILABLE";
        const auditAction =
          faceVerifResult.decision === "pending_review"
            ? eventType === "in"
              ? "attendance_in_rejected_face_mismatch"
              : "attendance_out_rejected_face_mismatch"
            : eventType === "in"
              ? "attendance_in_rejected_face_unavailable"
              : "attendance_out_rejected_face_unavailable";

        await Promise.all([
          db.from("face_verification_logs").insert({
            attendance_event_id: null,
            intern_id: actor.id,
            provider: faceVerifResult.provider,
            match_confidence: faceVerifResult.matchConfidence,
            liveness_score: faceVerifResult.livenessScore,
            is_live: faceVerifResult.isLive,
            threshold_used: faceVerifResult.thresholdUsed,
            decision: faceVerifResult.decision,
            reason: faceVerifResult.reason
          }),
          writeAuditLog({
            actorId: actor.id,
            action: auditAction,
            targetType: "internship",
            targetId: ctx.id,
            metadataSafe: {
              workDateWib: todayWib,
              provider: faceVerifResult.provider,
              decision: faceVerifResult.decision,
              matchConfidence: faceVerifResult.matchConfidence,
              thresholdUsed: faceVerifResult.thresholdUsed
            }
          })
        ]);

        return apiError(422, rejectionCode, faceVerifResult.reason);
      }
    }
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
        validation_status: finalOutcome,
        validation_reason: finalMessage,
        evidence_id: stored.evidenceId
      })
      .select("id")
      .single();

    if (evErr || !evInserted) {
      throw new Error(evErr?.message ?? "Gagal menyimpan peristiwa presensi.");
    }

    const preRecalcTasks: Array<PromiseLike<unknown>> = [];
    if (faceVerifResult) {
      preRecalcTasks.push(
        db
          .from("face_verification_logs")
          .insert({
            attendance_event_id: evInserted.id,
            intern_id: actor.id,
            provider: faceVerifResult.provider,
            match_confidence: faceVerifResult.matchConfidence,
            liveness_score: faceVerifResult.livenessScore,
            is_live: faceVerifResult.isLive,
            threshold_used: faceVerifResult.thresholdUsed,
            decision: faceVerifResult.decision,
            reason: faceVerifResult.reason
          })
          .then(() => {})
      );
    }

    if (finalOutcome === "pending_review") {
      preRecalcTasks.push(
        db.from("review_requests").insert({
          attendance_day_id: dayRow.id,
          internship_id: ctx.id,
          attendance_event_id: evInserted.id,
          request_type: eventType,
          original_time_utc: nowUtc.toISOString(),
          proposed_time_utc: nowUtc.toISOString(),
          reason_category: isMockGps
            ? "mock_gps"
            : finalReasonCode.includes("FACE_") || finalReasonCode.includes("NON_BIOMETRIC")
            ? "face_verification"
            : "borderline_gps",
          reason_note: noteReason || finalMessage,
          status: "pending"
        })
      );
    }

    if (preRecalcTasks.length > 0) {
      await Promise.all(preRecalcTasks);
    }

    const recalc = await recalculateAttendanceDay(dayRow.id, ctx, nowUtc, dayRow);
    const responseBody = {
      attendanceDayId: dayRow.id,
      eventId: evInserted.id,
      eventType,
      validationStatus: finalOutcome,
      reasonCode: finalReasonCode,
      message: finalMessage,
      serverTimeUtc: nowUtc.toISOString(),
      timeWib: toWibTimeString(nowUtc),
      distanceMeters: gpsResult.distanceMeters,
      dailyStatus: recalc.dailyStatus,
      lateMinutes: recalc.lateMinutes,
      faceVerification: faceVerifResult
        ? {
            provider: faceVerifResult.provider,
            decision: faceVerifResult.decision,
            matchConfidence: faceVerifResult.matchConfidence
          }
        : null
    };

    const statusCode = 201;
    await Promise.all([
      writeAuditLog({
        actorId: actor.id,
        action: eventType === "in" ? "attendance_check_in" : "attendance_check_out",
        targetType: "attendance_event",
        targetId: evInserted.id,
        metadataSafe: {
          workDateWib: todayWib,
          validationStatus: finalOutcome,
          reasonCode: finalReasonCode,
          dailyStatus: recalc.dailyStatus
        }
      }),
      saveIdempotencyResponse({
        actorId: actor.id,
        operation,
        key: idem.key,
        requestHash: idem.requestHash,
        statusCode,
        responseBody
      })
    ]);

    return apiSuccess(responseBody, statusCode);
  } catch (err) {
    await rollbackEvidence(stored.evidenceId, stored.storageKey);
    return apiError(500, "ATTENDANCE_SAVE_FAILED", (err as Error).message);
  }
}
