import crypto from "node:crypto";
import { getEvidenceRetentionDays, getSupabaseAdmin, getEvidenceBucketName } from "./supabase-admin";
import type { ActiveInternshipContext } from "./auth-guard";
import { getOrLoadWithCache } from "./server-cache";
import {
  calculateLatenessMinutes,
  getIsoDayOfWeek,
  isUnitWorkingDay,
  toWibDateString
} from "../domain/time-wib";
import { evaluateDailyStatus, type DailyStatus } from "../domain/status-machine";

export interface ResolvedLocationSnapshot {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  maxAccuracyMeters: number;
  isActive: boolean;
  isFieldAssignment: boolean;
}

async function loadCachedLocationById(locationId: string) {
  const db = getSupabaseAdmin();
  return getOrLoadWithCache({
    key: `admin:locations:by-id:${locationId}`,
    ttlMs: 45_000,
    shouldCache: (val) => val !== null,
    loader: async () => {
      const { data } = await db
        .from("locations")
        .select("id, name, latitude, longitude, radius_meters, max_gps_accuracy_meters, is_active")
        .eq("id", locationId)
        .maybeSingle();
      return data ?? null;
    }
  });
}

export async function resolveLocationForDate(
  ctx: ActiveInternshipContext,
  workDateWib: string
): Promise<ResolvedLocationSnapshot | null> {
  const db = getSupabaseAdmin();
  const [{ data: assignment }, baseLoc] = await Promise.all([
    db
      .from("location_assignments")
      .select("location_id")
      .eq("internship_id", ctx.id)
      .lte("start_date", workDateWib)
      .gte("end_date", workDateWib)
      .maybeSingle(),
    loadCachedLocationById(ctx.baseLocationId)
  ]);

  const targetLocId = assignment?.location_id ?? ctx.baseLocationId;
  const loc =
    targetLocId === ctx.baseLocationId ? baseLoc : await loadCachedLocationById(targetLocId);

  if (!loc) {
    return null;
  }

  return {
    id: loc.id,
    name: loc.name,
    latitude: loc.latitude,
    longitude: loc.longitude,
    radiusMeters: loc.radius_meters,
    maxAccuracyMeters: loc.max_gps_accuracy_meters ?? 50,
    isActive: loc.is_active,
    isFieldAssignment: Boolean(assignment)
  };
}

export function resolveScheduleForDate(
  ctx: ActiveInternshipContext,
  workDateWib: string
) {
  const isHoliday = ctx.holidayDates.has(workDateWib);
  const dow = getIsoDayOfWeek(workDateWib);
  const matched = ctx.schedules.find((s) => s.day_of_week === dow);
  const isWorking = isUnitWorkingDay(workDateWib, ctx.schedules, ctx.holidayDates);

  return {
    isHoliday,
    isWorkingDay: isWorking,
    checkInTime: matched?.check_in_time ?? "08:00:00",
    checkOutTime: matched?.check_out_time ?? "17:00:00",
    lateToleranceMinutes: matched?.late_tolerance_minutes ?? 10
  };
}

/** Mengambil atau membuat baris attendance_days beserta snapshot jadwal/lokasi hari tersebut. */
export async function ensureAttendanceDay(
  ctx: ActiveInternshipContext,
  workDateWib: string
) {
  const db = getSupabaseAdmin();
  const { data: existing } = await db
    .from("attendance_days")
    .select("*")
    .eq("internship_id", ctx.id)
    .eq("work_date_wib", workDateWib)
    .maybeSingle();

  if (existing) {
    return existing;
  }

  const sched = resolveScheduleForDate(ctx, workDateWib);
  const loc = await resolveLocationForDate(ctx, workDateWib);

  const { data: inserted, error } = await db
    .from("attendance_days")
    .upsert(
      {
        internship_id: ctx.id,
        work_date_wib: workDateWib,
        schedule_snapshot_in: sched.checkInTime,
        schedule_snapshot_out: sched.checkOutTime,
        schedule_snapshot_tolerance: sched.lateToleranceMinutes,
        location_snapshot_id: loc?.id ?? null,
        location_snapshot_name: loc?.name ?? null,
        location_snapshot_lat: loc?.latitude ?? null,
        location_snapshot_lng: loc?.longitude ?? null,
        location_snapshot_radius: loc?.radiusMeters ?? null,
        daily_status: "belum_tercatat"
      },
      { onConflict: "internship_id,work_date_wib" }
    )
    .select("*")
    .single();

  if (error) {
    throw new Error(`Gagal menyiapkan catatan hari kerja: ${error.message}`);
  }
  return inserted;
}

export interface RecalculateDaySnapshot {
  work_date_wib: string;
  effective_in_event_id: string | null;
  effective_out_event_id: string | null;
  schedule_snapshot_in: string | null;
  schedule_snapshot_tolerance: number | null;
  is_corrected: boolean | null;
}

export async function recalculateAttendanceDay(
  attendanceDayId: string,
  ctx: ActiveInternshipContext,
  nowUtc = new Date(),
  prefetchedDayRow?: RecalculateDaySnapshot
): Promise<{
  dailyStatus: DailyStatus;
  lateMinutes: number;
  effectiveInEventId: string | null;
  effectiveOutEventId: string | null;
}> {
  const db = getSupabaseAdmin();
  const dayRow =
    prefetchedDayRow ??
    (
      await db
        .from("attendance_days")
        .select(
          "work_date_wib, effective_in_event_id, effective_out_event_id, schedule_snapshot_in, schedule_snapshot_tolerance, is_corrected"
        )
        .eq("id", attendanceDayId)
        .single()
    ).data;

  if (!dayRow) {
    throw new Error(`Baris attendance_days tidak ditemukan (${attendanceDayId}).`);
  }

  const workDateWib = dayRow.work_date_wib;
  const todayWib = toWibDateString(nowUtc);

  const [{ data: events }, { data: dailyLog }, { data: reviews }, { data: leaves }] =
    await Promise.all([
      db
        .from("attendance_events")
        .select("id, event_type, server_time_utc, claimed_time_utc, source, validation_status")
        .eq("attendance_day_id", attendanceDayId)
        .order("created_at", { ascending: false }),
      db
        .from("daily_logs")
        .select("id")
        .eq("attendance_day_id", attendanceDayId)
        .maybeSingle(),
      db
        .from("review_requests")
        .select("id, request_type, status")
        .eq("attendance_day_id", attendanceDayId),
      db
        .from("leave_requests")
        .select("id, leave_type, status")
        .eq("internship_id", ctx.id)
        .lte("start_date", workDateWib)
        .gte("end_date", workDateWib)
    ]);

  const evList = events ?? [];
  const revList = reviews ?? [];
  const leaveList = leaves ?? [];

  // Pilih event efektif in & out jika sudah ditetapkan atau cari yang berstatus approved
  const effectiveInEvent =
    evList.find((e) => e.id === dayRow.effective_in_event_id && e.validation_status === "approved") ??
    evList.find((e) => e.event_type === "in" && e.validation_status === "approved") ??
    null;

  const effectiveOutEvent =
    evList.find((e) => e.id === dayRow.effective_out_event_id && e.validation_status === "approved") ??
    evList.find((e) => e.event_type === "out" && e.validation_status === "approved") ??
    null;

  const hasPendingIn = evList.some((e) => e.event_type === "in" && e.validation_status === "pending_review");
  const hasPendingOut = evList.some((e) => e.event_type === "out" && e.validation_status === "pending_review");
  const hasPendingAttendanceEvent = hasPendingIn || hasPendingOut;
  const hasPendingReviewRequest = revList.some((r) => r.status === "pending");
  const hasPendingLeave = leaveList.some((l) => l.status === "pending");

  const approvedLeave = leaveList.find((l) => l.status === "approved") ?? null;
  const approvedLeaveType = (approvedLeave?.leave_type as "izin" | "sakit" | undefined) ?? null;

  const hasRejectedReviewWithoutReplacement =
    revList.some((r) => r.status === "rejected") &&
    !hasPendingReviewRequest &&
    !(effectiveInEvent && effectiveOutEvent);

  const hasRejectedLeaveWithoutReplacement =
    leaveList.some((l) => l.status === "rejected") &&
    !hasPendingLeave &&
    !approvedLeave &&
    !effectiveInEvent;

  const inTimestampStr =
    effectiveInEvent?.source === "correction" && effectiveInEvent?.claimed_time_utc
      ? effectiveInEvent.claimed_time_utc
      : effectiveInEvent?.server_time_utc;

  const outTimestampStr =
    effectiveOutEvent?.source === "correction" && effectiveOutEvent?.claimed_time_utc
      ? effectiveOutEvent.claimed_time_utc
      : effectiveOutEvent?.server_time_utc;

  const effectiveInTimeUtc = inTimestampStr ? new Date(inTimestampStr) : null;
  const effectiveOutTimeUtc = outTimestampStr ? new Date(outTimestampStr) : null;

  const dailyStatus = evaluateDailyStatus({
    workDateWib,
    todayWib,
    internshipStartDate: ctx.startDate,
    internshipEndDate: ctx.endDate,
    schedules: ctx.schedules,
    holidayDates: ctx.holidayDates,
    hasPendingAttendanceEvent,
    hasPendingReviewRequest,
    hasPendingLeave,
    approvedLeaveType,
    hasApprovedIn: Boolean(effectiveInEvent),
    hasApprovedOut: Boolean(effectiveOutEvent),
    effectiveInTimeUtc,
    effectiveOutTimeUtc,
    hasDailyLog: Boolean(dailyLog),
    hasRejectedMandatoryItemWithoutReplacement:
      hasRejectedReviewWithoutReplacement || hasRejectedLeaveWithoutReplacement
  });

  const lateMinutes =
    effectiveInTimeUtc && dayRow.schedule_snapshot_in
      ? calculateLatenessMinutes({
          checkInUtc: effectiveInTimeUtc,
          scheduleInTime: dayRow.schedule_snapshot_in,
          toleranceMinutes: dayRow.schedule_snapshot_tolerance ?? 10
        })
      : 0;

  const isCorrected =
    effectiveInEvent?.source === "correction" ||
    effectiveOutEvent?.source === "correction" ||
    Boolean(dayRow.is_corrected);

  await db
    .from("attendance_days")
    .update({
      daily_status: dailyStatus,
      effective_in_event_id: effectiveInEvent?.id ?? null,
      effective_out_event_id: effectiveOutEvent?.id ?? null,
      late_minutes: lateMinutes,
      is_corrected: isCorrected,
      updated_at: nowUtc.toISOString()
    })
    .eq("id", attendanceDayId);

  return {
    dailyStatus,
    lateMinutes,
    effectiveInEventId: effectiveInEvent?.id ?? null,
    effectiveOutEventId: effectiveOutEvent?.id ?? null
  };
}

export async function storeEvidenceFile(params: {
  ownerId: string;
  kind: "attendance_in" | "attendance_out" | "leave_attachment" | "face_enrollment";
  buffer: Buffer;
  mimeType: "image/jpeg" | "application/pdf";
  widthPx: number | null;
  heightPx: number | null;
  sha256: string;
  workDateWib: string;
}): Promise<{ evidenceId: string; storageKey: string }> {
  const db = getSupabaseAdmin();
  const bucket = getEvidenceBucketName();
  const ext = params.mimeType === "application/pdf" ? "pdf" : "jpg";
  const storageKey = `${params.ownerId}/${params.workDateWib}/${params.kind}-${crypto.randomUUID()}.${ext}`;

  const { error: uploadErr } = await db.storage
    .from(bucket)
    .upload(storageKey, params.buffer, {
      contentType: params.mimeType,
      upsert: false
    });

  if (uploadErr) {
    throw new Error(`Gagal mengunggah bukti ke penyimpanan privat: ${uploadErr.message}`);
  }

  const retentionDays = getEvidenceRetentionDays();
  const retentionExpiresAt = new Date(Date.now() + retentionDays * 86_400_000).toISOString();

  const { data: evRow, error: insertErr } = await db
    .from("evidence")
    .insert({
      owner_id: params.ownerId,
      kind: params.kind,
      storage_bucket: bucket,
      storage_key: storageKey,
      mime_type: params.mimeType,
      file_size_bytes: params.buffer.length,
      width_px: params.widthPx,
      height_px: params.heightPx,
      sha256: params.sha256,
      retention_expires_at: retentionExpiresAt
    })
    .select("id")
    .single();

  if (insertErr || !evRow) {
    await db.storage.from(bucket).remove([storageKey]);
    throw new Error(`Gagal menyimpan metadata bukti: ${insertErr?.message ?? "unknown"}`);
  }

  return { evidenceId: evRow.id, storageKey };
}

export async function rollbackEvidence(evidenceId: string, storageKey: string): Promise<void> {
  const db = getSupabaseAdmin();
  const bucket = getEvidenceBucketName();
  await db.from("evidence").delete().eq("id", evidenceId);
  await db.storage.from(bucket).remove([storageKey]);
}

export interface StoredAttendanceEventRow {
  id: string;
  attendance_day_id: string;
  event_type: "in" | "out";
  server_time_utc: string;
  claimed_time_utc: string | null;
  source: "regular" | "correction";
  accuracy_m: number | null;
  distance_m: number | null;
  is_mock_gps: boolean;
  validation_status: "approved" | "pending_review" | "rejected";
  validation_reason: string | null;
  evidence_id: string | null;
}

const EVENT_QUERY_CHUNK_SIZE = 80;
const EVENT_SELECT_COLUMNS =
  "id, attendance_day_id, event_type, server_time_utc, claimed_time_utc, source, accuracy_m, distance_m, is_mock_gps, validation_status, validation_reason, evidence_id";

/**
 * Mengambil attendance_events per attendance_day_id secara terpisah & ter-chunk (80 ID per batch)
 * untuk menghindari ambiguitas multi-FK PostgREST maupun HTTP 414 URI Too Long pada rekap skala besar.
 */
export async function fetchEventsGroupedByDay(
  dayIds: string[]
): Promise<Map<string, StoredAttendanceEventRow[]>> {
  const grouped = new Map<string, StoredAttendanceEventRow[]>();
  if (dayIds.length === 0) {
    return grouped;
  }

  const db = getSupabaseAdmin();
  const chunks: string[][] = [];
  for (let i = 0; i < dayIds.length; i += EVENT_QUERY_CHUNK_SIZE) {
    chunks.push(dayIds.slice(i, i + EVENT_QUERY_CHUNK_SIZE));
  }

  const chunkResults = await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await db
        .from("attendance_events")
        .select(EVENT_SELECT_COLUMNS)
        .in("attendance_day_id", chunk)
        .order("created_at", { ascending: true });

      if (error) {
        throw new Error(`Gagal memuat peristiwa presensi: ${error.message}`);
      }
      return (data ?? []) as StoredAttendanceEventRow[];
    })
  );

  for (const rows of chunkResults) {
    for (const row of rows) {
      const list = grouped.get(row.attendance_day_id) ?? [];
      list.push(row);
      grouped.set(row.attendance_day_id, list);
    }
  }
  return grouped;
}
