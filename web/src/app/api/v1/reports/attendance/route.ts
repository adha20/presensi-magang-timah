import { NextRequest, NextResponse } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { fetchEventsGroupedByDay } from "@/lib/server/attendance-service";
import { writeAuditLog } from "@/lib/server/audit";
import { toWibDateString, toWibTimeString } from "@/lib/domain/time-wib";
import {
  computeAttendanceSummary,
  type DailyStatus
} from "@/lib/domain/status-machine";
import {
  generateAttendanceXlsxBuffer,
  type AttendanceExportRow
} from "@/lib/domain/xlsx-export";
import { generateAttendancePdfBuffer } from "@/lib/domain/pdf-export";

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["mentor", "admin"],
    rateLimit: { scope: "reports:attendance", maxRequests: 40 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const db = getSupabaseAdmin();
  const url = new URL(request.url);

  const format = url.searchParams.get("format") || "json";
  const dateFrom = url.searchParams.get("dateFrom");
  const dateTo = url.searchParams.get("dateTo");
  const statusFilter = url.searchParams.get("status");
  const unitIdFilter = url.searchParams.get("unitId");
  const internIdFilter = url.searchParams.get("internId");
  const mentorIdFilter = url.searchParams.get("mentorId");
  const locationIdFilter = url.searchParams.get("locationId");

  let placementQuery = db
    .from("internships")
    .select(
      "id, intern_id, mentor_id, unit_id, intern:profiles!internships_intern_id_fkey(id, full_name, intern_code), mentor:profiles!internships_mentor_id_fkey(id, full_name), unit:units(id, name, count_approved_leave_in_denominator)"
    );

  if (actor.role === "mentor") {
    placementQuery = placementQuery.eq("mentor_id", actor.id);
  } else if (unitIdFilter && unitIdFilter !== "all") {
    placementQuery = placementQuery.eq("unit_id", unitIdFilter);
  }

  if (internIdFilter) {
    placementQuery = placementQuery.eq("intern_id", internIdFilter);
  }
  if (mentorIdFilter && actor.role === "admin") {
    placementQuery = placementQuery.eq("mentor_id", mentorIdFilter);
  }

  const { data: placements, error: pErr } = await placementQuery;
  if (pErr) {
    return apiError(500, "REPORT_QUERY_FAILED", pErr.message);
  }

  const placementIds = (placements ?? []).map((p: { id: string }) => p.id);
  if (placementIds.length === 0) {
    if (format === "xlsx" || format === "pdf") {
      return apiError(422, "EMPTY_EXPORT", "Tidak ada data sesuai filter untuk diekspor.");
    }
    return apiSuccess({ summary: computeAttendanceSummary([]), rows: [] });
  }

  const runDayQuery = (withProgressPercent: boolean) => {
    let q = db
      .from("attendance_days")
      .select(withProgressPercent ? "*, daily_logs(id, progress_percent)" : "*, daily_logs(id)")
      .in("internship_id", placementIds)
      .order("work_date_wib", { ascending: true });

    if (dateFrom) q = q.gte("work_date_wib", dateFrom);
    if (dateTo) q = q.lte("work_date_wib", dateTo);
    if (statusFilter) q = q.eq("daily_status", statusFilter);
    if (locationIdFilter) q = q.eq("location_snapshot_id", locationIdFilter);
    return q;
  };

  let { data: dayRows, error: dErr } = await runDayQuery(true);
  if (dErr?.code === "42703") {
    const fallback = await runDayQuery(false);
    dayRows = fallback.data;
    dErr = fallback.error;
  }
  if (dErr) {
    return apiError(500, "REPORT_DAYS_FAILED", dErr.message);
  }

  const rowsList = (dayRows ?? []) as Array<
    Record<string, unknown> & {
      id: string;
      internship_id: string;
      work_date_wib: string;
      daily_status: string;
      late_minutes: number | null;
      is_corrected: boolean | null;
      location_snapshot_name: string | null;
      effective_in_event_id: string | null;
      effective_out_event_id: string | null;
      daily_logs: { id: string; progress_percent?: number | null } | null;
    }
  >;
  const eventsByDay = await fetchEventsGroupedByDay(rowsList.map((r) => r.id));
  const todayWib = toWibDateString(new Date());
  const firstUnit = (placements?.[0] as unknown as { unit?: { count_approved_leave_in_denominator?: boolean } })?.unit;
  const countLeaveInDenom = Boolean(firstUnit?.count_approved_leave_in_denominator);

  const summary = computeAttendanceSummary(
    rowsList.map((r) => ({
      workDateWib: r.work_date_wib,
      todayWib,
      dailyStatus: r.daily_status as DailyStatus,
      lateMinutes: r.late_minutes ?? 0
    })),
    countLeaveInDenom
  );

  const placementMap = new Map(placements!.map((p: { id: string }) => [p.id, p]));

  const exportRows: AttendanceExportRow[] = rowsList.map((r) => {
    const p = placementMap.get(r.internship_id) as unknown as {
      intern?: { full_name?: string; intern_code?: string | null };
      mentor?: { full_name?: string };
      unit?: { name?: string };
    } | undefined;
    const events = eventsByDay.get(r.id) ?? [];

    const inEv = events.find((e) => e.id === r.effective_in_event_id);
    const outEv = events.find((e) => e.id === r.effective_out_event_id);

    const inTs = inEv
      ? new Date(inEv.source === "correction" && inEv.claimed_time_utc ? inEv.claimed_time_utc : inEv.server_time_utc)
      : null;
    const outTs = outEv
      ? new Date(outEv.source === "correction" && outEv.claimed_time_utc ? outEv.claimed_time_utc : outEv.server_time_utc)
      : null;

    let leaveLabel: string | null = null;
    if (r.daily_status === "izin_disetujui") {
      leaveLabel = "Izin Disetujui";
    } else if (r.daily_status === "sakit_disetujui") {
      leaveLabel = "Sakit Disetujui";
    }

    return {
      workDateWib: r.work_date_wib,
      internCode: p?.intern?.intern_code ?? "-",
      internName: p?.intern?.full_name ?? "-",
      unitName: p?.unit?.name ?? "-",
      mentorName: p?.mentor?.full_name ?? "-",
      locationName: r.location_snapshot_name ?? "-",
      effectiveInWib: inTs ? toWibTimeString(inTs) : null,
      effectiveOutWib: outTs ? toWibTimeString(outTs) : null,
      dailyStatus: r.daily_status as DailyStatus,
      lateMinutes: r.late_minutes ?? 0,
      isCorrected: Boolean(r.is_corrected),
      hasDailyLog: Boolean(r.daily_logs),
      progressPercent:
        r.daily_logs && typeof r.daily_logs.progress_percent === "number"
          ? r.daily_logs.progress_percent
          : r.daily_logs
          ? 100
          : null,
      leaveStatusLabel: leaveLabel
    };
  });

  if (format === "xlsx") {
    if (exportRows.length === 0) {
      return apiError(422, "EMPTY_EXPORT", "Tidak ada baris data sesuai filter untuk diunduh.");
    }

    const xlsxBuffer = await generateAttendanceXlsxBuffer(exportRows);
    await writeAuditLog({
      actorId: actor.id,
      action: "attendance_report_exported",
      targetType: "report_xlsx",
      targetId: `${dateFrom ?? "all"}_${dateTo ?? "all"}`,
      metadataSafe: {
        rowCount: exportRows.length,
        role: actor.role
      }
    });

    return new NextResponse(new Uint8Array(xlsxBuffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="rekap-presensi-${todayWib}.xlsx"`,
        "Cache-Control": "no-store"
      }
    });
  }

  if (format === "pdf") {
    if (exportRows.length === 0) {
      return apiError(422, "EMPTY_EXPORT", "Tidak ada baris data sesuai filter untuk diunduh.");
    }

    const pdfBuffer = await generateAttendancePdfBuffer({
      rows: exportRows,
      summary,
      generatedAtWib: `${todayWib} ${toWibTimeString(new Date())} WIB`,
      dateFrom,
      dateTo
    });

    await writeAuditLog({
      actorId: actor.id,
      action: "attendance_report_exported_pdf",
      targetType: "report_pdf",
      targetId: `${dateFrom ?? "all"}_${dateTo ?? "all"}`,
      metadataSafe: {
        rowCount: exportRows.length,
        role: actor.role
      }
    });

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="rekap-presensi-${todayWib}.pdf"`,
        "Cache-Control": "no-store"
      }
    });
  }

  return apiSuccess({ summary, rows: exportRows });
}
