"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Calendar,
  ChevronDown,
  Download,
  ListFilter,
  X,
} from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import { apiRequest } from "@/lib/web-api-adapter";
import { APP_CONFIG } from "@/lib/config";
import {
  AVAILABLE_SIMULATION_DATES,
  STATUS_FILTER_OPTIONS,
} from "@/lib/constants";
import {
  formatJamTitik,
  formatTanggalPanjang,
  formatTanggalPendek,
} from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { DailyStatusBadge } from "@/components/shared/status-badge";
import { DataPagination } from "@/components/shared/data-pagination";
import { FilterAttendanceModal } from "@/components/shared/filter-attendance-modal";
import { ExportExcelModal } from "@/components/shared/export-excel-modal";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AttendanceFilter, DailyStatus } from "@/types/domain";

interface ApiPagedAttendanceRow {
  id: string;
  internship_id: string;
  work_date_wib: string;
  daily_status: DailyStatus;
  late_minutes: number | null;
  location_snapshot_id: string | null;
  location_snapshot_name: string | null;
  effective_in_event_id: string | null;
  effective_out_event_id: string | null;
  attendance_events: Array<{
    id: string;
    event_type: "in" | "out";
    server_time_utc: string;
    claimed_time_utc: string | null;
    source: "regular" | "correction";
    validation_status: "approved" | "pending_review" | "rejected";
  }>;
  daily_logs: {
    id: string;
  } | null;
  placement?: {
    intern_id?: string;
    unit_id?: string;
    base_location_id?: string;
    intern?: {
      id: string;
      full_name: string;
      intern_code?: string | null;
    } | null;
    unit?: {
      id: string;
      name: string;
    } | null;
    base_location?: {
      id: string;
      name: string;
    } | null;
  } | null;
  open_review?: {
    id: string;
    request_type: string;
  } | null;
  matching_leave?: {
    id: string;
    leave_type: "izin" | "sakit";
    status: "pending" | "approved" | "rejected";
  } | null;
}

interface AttendancePageResponse {
  items: ApiPagedAttendanceRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

interface DisplayAttendanceRow {
  id: string;
  date: string;
  internId: string;
  internName: string;
  internCode: string;
  unitName: string;
  locationLabel: string;
  effectiveInTime: string | null;
  effectiveOutTime: string | null;
  lateMinutes: number;
  dailyStatus: DailyStatus;
  hasJournal: boolean;
  journalId: string | null;
  leaveStatus: "izin" | "sakit" | null;
  leaveRequestStatus: "pending" | "approved" | "rejected" | null;
  openReviewId: string | null;
  openReviewLabel: string | null;
  openLeaveId: string | null;
  openLeaveLabel: string | null;
}

function toWibHHMM(isoUtc?: string | null): string | null {
  if (!isoUtc) return null;
  const dt = new Date(isoUtc);
  if (Number.isNaN(dt.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(dt);
}

function mapApiRowToDisplay(row: ApiPagedAttendanceRow): DisplayAttendanceRow {
  const events = row.attendance_events ?? [];
  const inEv =
    events.find((e) => e.id === row.effective_in_event_id) ??
    events.filter((e) => e.event_type === "in").slice(-1)[0];
  const outEv =
    events.find((e) => e.id === row.effective_out_event_id) ??
    events.filter((e) => e.event_type === "out").slice(-1)[0];

  const effectiveInTime =
    inEv && inEv.validation_status !== "rejected"
      ? toWibHHMM(
          inEv.source === "correction" && inEv.claimed_time_utc
            ? inEv.claimed_time_utc
            : inEv.server_time_utc
        )
      : null;
  const effectiveOutTime =
    outEv && outEv.validation_status !== "rejected"
      ? toWibHHMM(
          outEv.source === "correction" && outEv.claimed_time_utc
            ? outEv.claimed_time_utc
            : outEv.server_time_utc
        )
      : null;

  const locationName =
    row.location_snapshot_name ??
    row.placement?.base_location?.name ??
    "Kantor Pusat";
  const unitName = row.placement?.unit?.name ?? "Non-ERP";
  const leaveStatus: "izin" | "sakit" | null =
    row.daily_status === "izin_disetujui"
      ? "izin"
      : row.daily_status === "sakit_disetujui"
      ? "sakit"
      : row.matching_leave?.leave_type ?? null;
  const leaveRequestStatus =
    row.daily_status === "izin_disetujui" ||
    row.daily_status === "sakit_disetujui"
      ? "approved"
      : row.matching_leave?.status ?? null;

  const openLeave =
    row.matching_leave?.status === "pending" ? row.matching_leave : null;

  return {
    id: row.id,
    date: row.work_date_wib,
    internId: row.placement?.intern?.id ?? row.placement?.intern_id ?? "",
    internName: row.placement?.intern?.full_name ?? "-",
    internCode: row.placement?.intern?.intern_code ?? "-",
    unitName,
    locationLabel: locationName,
    effectiveInTime,
    effectiveOutTime,
    lateMinutes: row.late_minutes ?? 0,
    dailyStatus: row.daily_status,
    hasJournal: Boolean(row.daily_logs),
    journalId: row.daily_logs?.id ?? null,
    leaveStatus,
    leaveRequestStatus,
    openReviewId: row.open_review?.id ?? null,
    openReviewLabel: row.open_review
      ? row.open_review.request_type === "in"
        ? "Koreksi / GPS masuk"
        : "Koreksi / GPS pulang"
      : null,
    openLeaveId: openLeave?.id ?? null,
    openLeaveLabel: openLeave
      ? openLeave.leave_type === "sakit"
        ? "Sakit"
        : "Izin"
      : null,
  };
}

function AttendanceSkeletonRows({ rows }: { rows: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, idx) => (
        <tr key={`att-skel-${idx}`} className="animate-pulse">
          <td className="px-6 py-3.5">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-full bg-surface-subtle" />
              <div className="space-y-1.5">
                <div className="h-3.5 w-28 rounded bg-surface-subtle" />
                <div className="h-2.5 w-16 rounded bg-surface-subtle" />
              </div>
            </div>
          </td>
          <td className="px-4 py-3.5">
            <div className="h-3.5 w-32 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-3.5 w-12 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-3.5 w-12 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-3.5 w-16 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-6 w-24 rounded-full bg-surface-subtle" />
          </td>
        </tr>
      ))}
    </>
  );
}

function MentorAttendanceTable({ title }: { title: string }) {
  const searchParams = useSearchParams();
  const { db, session } = useAppStore();
  const pageSize = 10;
  const mentorId =
    session?.user.role === "mentor" ? session.user.id : "usr-mentor-arif";
  const mentor = db.users.find((u) => u.id === mentorId);
  const unit = db.units.find((u) => u.id === mentor?.unitId);

  const [filter, setFilter] = useState<AttendanceFilter>({
    date: APP_CONFIG.SIMULATION_TODAY_WIB,
    locationId: "all",
    status: searchParams.get("status") ?? "all",
  });
  const [page, setPage] = useState(1);
  const [pageData, setPageData] = useState<AttendancePageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cacheRef = useRef<Map<string, AttendancePageResponse>>(new Map());
  const reqIdRef = useRef(0);

  const [filterOpen, setFilterOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState<DisplayAttendanceRow | null>(
    null
  );

  const dateOptions = useMemo(() => {
    const exists = AVAILABLE_SIMULATION_DATES.some(
      (d) => d.value === APP_CONFIG.SIMULATION_TODAY_WIB
    );
    if (exists) return AVAILABLE_SIMULATION_DATES;
    return [
      {
        value: APP_CONFIG.SIMULATION_TODAY_WIB,
        label: formatTanggalPendek(APP_CONFIG.SIMULATION_TODAY_WIB),
      },
      ...AVAILABLE_SIMULATION_DATES,
    ];
  }, []);

  const loadPage = useCallback(
    async (activeFilter: AttendanceFilter, targetPage: number) => {
      const status = activeFilter.status ?? "all";
      const locationId = activeFilter.locationId ?? "all";
      const cacheKey = `${activeFilter.date}|${status}|${locationId}|${targetPage}`;
      const cached = cacheRef.current.get(cacheKey);
      if (cached) {
        setPageData(cached);
        setErrorMsg(null);
        setLoading(false);
        return;
      }

      const qs = new URLSearchParams({
        mode: "paged",
        dateFrom: activeFilter.date,
        dateTo: activeFilter.date,
        page: String(targetPage),
        pageSize: String(pageSize),
      });
      if (status !== "all") qs.set("status", status);
      if (locationId !== "all") qs.set("locationId", locationId);

      const reqId = ++reqIdRef.current;
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await apiRequest<AttendancePageResponse>(
          `/api/v1/attendance?${qs.toString()}`
        );
        if (reqId !== reqIdRef.current) return;
        cacheRef.current.set(cacheKey, res);
        setPageData(res);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        setErrorMsg((err as Error).message || "Gagal memuat data presensi.");
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [pageSize]
  );

  useEffect(() => {
    void loadPage(filter, page);
  }, [filter, page, loadPage]);

  const rows = useMemo(
    () => (pageData?.items ?? []).map(mapApiRowToDisplay),
    [pageData]
  );
  const totalItems = pageData?.pagination.total ?? 0;

  const updateFilter = (next: AttendanceFilter) => {
    setPage(1);
    setFilter(next);
  };

  const activeChips: Array<{ key: string; label: string; clear: () => void }> =
    [];
  if (filter.status && filter.status !== "all") {
    const label =
      STATUS_FILTER_OPTIONS.find((o) => o.value === filter.status)?.label ??
      filter.status;
    activeChips.push({
      key: "status",
      label,
      clear: () => updateFilter({ ...filter, status: "all" }),
    });
  }
  if (filter.locationId && filter.locationId !== "all") {
    const label =
      db.locations.find((l) => l.id === filter.locationId)?.name ?? "Lokasi";
    activeChips.push({
      key: "location",
      label,
      clear: () => updateFilter({ ...filter, locationId: "all" }),
    });
  }

  const resetFilter = () =>
    updateFilter({
      date: APP_CONFIG.SIMULATION_TODAY_WIB,
      locationId: "all",
      status: "all",
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
            {title}
          </h1>
          <p className="mt-1 text-[14px] text-text-secondary">
            {unit?.name ?? "Non-ERP"} &nbsp;/&nbsp;{" "}
            {mentor?.fullName ?? session?.user.fullName ?? "Mentor"}
          </p>
        </div>
        <Button
          disabled={totalItems === 0}
          onClick={() => setExportOpen(true)}
        >
          <Download className="h-4 w-4" />
          Unduh Excel
        </Button>
      </div>

      <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-border-default">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <select
                value={filter.date}
                onChange={(e) =>
                  updateFilter({ ...filter, date: e.target.value })
                }
                aria-label="Pilih tanggal"
                className="h-[38px] appearance-none rounded-[8px] border border-border-control bg-white pl-9 pr-8 text-[13px] font-medium text-brand-navy focus:outline-none focus:border-brand-teal cursor-pointer"
              >
                {dateOptions.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            </div>

            <Button
              variant="outline"
              size="sm"
              className="h-[38px]"
              onClick={() => setFilterOpen(true)}
            >
              <ListFilter className="h-4 w-4" />
              Filter
            </Button>

            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.clear}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-full bg-highlight px-3 text-[12px] font-semibold text-action-blue hover:bg-[#dceafe] cursor-pointer"
              >
                {chip.label}
                <X className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>

          <span className="text-[13px] font-medium text-text-secondary tabular-nums">
            {totalItems} peserta
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-default text-[12px] font-medium text-text-secondary">
                <th className="px-6 py-3 font-medium">Nama peserta</th>
                <th className="px-4 py-3 font-medium">Lokasi</th>
                <th className="px-4 py-3 font-medium">Masuk</th>
                <th className="px-4 py-3 font-medium">Pulang</th>
                <th className="px-4 py-3 font-medium">Jurnal</th>
                <th className="px-4 py-3 font-medium">Status harian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default text-[14px]">
              {loading ? (
                <AttendanceSkeletonRows rows={pageSize} />
              ) : errorMsg ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-12 text-center text-[14px] text-[#c93b2f]"
                  >
                    {errorMsg}
                  </td>
                </tr>
              ) : rows.length > 0 ? (
                rows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => setSelectedRow(r)}
                    className="hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <UserAvatar name={r.internName} seed={r.internId} />
                        <div>
                          <p className="font-semibold text-text-primary leading-[19px]">
                            {r.internName}
                          </p>
                          <p className="text-[12px] text-text-muted">
                            {r.internCode}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-text-primary">
                      {r.locationLabel}
                    </td>
                    <td
                      className={`px-4 py-3.5 tabular-nums ${
                        r.lateMinutes > 0
                          ? "text-status-warning font-semibold"
                          : "text-text-primary"
                      }`}
                      title={
                        r.lateMinutes > 0
                          ? `Terlambat ${r.lateMinutes} menit`
                          : undefined
                      }
                    >
                      {formatJamTitik(r.effectiveInTime)}
                    </td>
                    <td className="px-4 py-3.5 text-text-primary tabular-nums">
                      {formatJamTitik(r.effectiveOutTime)}
                    </td>
                    <td className="px-4 py-3.5 text-[13px]">
                      {r.hasJournal ? (
                        <span className="font-semibold text-status-success">
                          Terkirim
                        </span>
                      ) : (
                        <span className="text-text-muted">Belum diisi</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <DailyStatusBadge
                        status={r.dailyStatus}
                        leaveStatus={r.leaveStatus}
                        leaveRequestStatus={r.leaveRequestStatus}
                      />
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-6 py-14 text-center">
                    <p className="text-[14px] font-medium text-brand-navy">
                      Tidak ada peserta pada filter ini.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      onClick={resetFilter}
                    >
                      Reset filter
                    </Button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <DataPagination
          currentPage={page}
          pageSize={pageSize}
          totalItems={totalItems}
          itemLabel="peserta"
          onPageChange={setPage}
        />
      </div>

      {/* Pop-up Presensi Peserta */}
      <Dialog
        open={Boolean(selectedRow)}
        onOpenChange={(v) => !v && setSelectedRow(null)}
      >
        <DialogContent className="max-w-[500px]">
          {selectedRow && (
            <>
              <DialogHeader>
                <DialogTitle>Presensi peserta</DialogTitle>
              </DialogHeader>
              <div className="px-6 py-5 space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      name={selectedRow.internName}
                      seed={selectedRow.internId}
                      size="lg"
                    />
                    <div>
                      <p className="text-[16px] font-bold text-brand-navy">
                        {selectedRow.internName}
                      </p>
                      <p className="text-[13px] text-text-muted">
                        {selectedRow.internCode} / {selectedRow.unitName}
                      </p>
                    </div>
                  </div>
                  <DailyStatusBadge
                    status={selectedRow.dailyStatus}
                    leaveStatus={selectedRow.leaveStatus}
                    leaveRequestStatus={selectedRow.leaveRequestStatus}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4 rounded-[10px] border border-border-default bg-surface-subtle p-4 text-[13px]">
                  <div>
                    <p className="text-text-muted">Tanggal</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {formatTanggalPanjang(selectedRow.date)}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Lokasi</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {selectedRow.locationLabel}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Masuk</p>
                    <p className="mt-0.5 font-semibold text-brand-navy tabular-nums">
                      {formatJamTitik(selectedRow.effectiveInTime)}
                      {selectedRow.lateMinutes > 0 && (
                        <span className="ml-1.5 text-[11px] font-semibold text-status-warning">
                          (Terlambat {selectedRow.lateMinutes} mnt)
                        </span>
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Pulang</p>
                    <p className="mt-0.5 font-semibold text-brand-navy tabular-nums">
                      {formatJamTitik(selectedRow.effectiveOutTime)}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Jurnal</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {selectedRow.hasJournal ? "Sudah dikirim" : "Belum diisi"}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Pengajuan</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {selectedRow.openReviewLabel ??
                        selectedRow.openLeaveLabel ??
                        "Tidak ada"}
                    </p>
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelectedRow(null)}>
                  Kembali
                </Button>
                {selectedRow.openReviewId ? (
                  <Button asChild onClick={() => setSelectedRow(null)}>
                    <Link href={`/mentor/reviews/${selectedRow.openReviewId}`}>
                      Tinjau kasus
                    </Link>
                  </Button>
                ) : selectedRow.openLeaveId ? (
                  <Button asChild onClick={() => setSelectedRow(null)}>
                    <Link href={`/mentor/leaves/${selectedRow.openLeaveId}`}>
                      Tinjau pengajuan
                    </Link>
                  </Button>
                ) : selectedRow.journalId ? (
                  <Button asChild onClick={() => setSelectedRow(null)}>
                    <Link href={`/mentor/journals/${selectedRow.journalId}`}>
                      Lihat jurnal
                    </Link>
                  </Button>
                ) : null}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <FilterAttendanceModal
        open={filterOpen}
        onOpenChange={setFilterOpen}
        role="mentor"
        initialFilter={filter}
        units={db.units}
        mentors={[]}
        locations={db.locations}
        onApply={(next) => updateFilter(next)}
        onReset={resetFilter}
      />

      <ExportExcelModal
        open={exportOpen}
        onOpenChange={setExportOpen}
        date={filter.date}
        scopeLabel={`Bimbingan ${mentor?.fullName ?? "Mentor"} · ${formatTanggalPendek(filter.date)}`}
        rows={[]}
        totalCount={totalItems}
        filter={filter}
        filenamePrefix="rekap-presensi-mentor"
      />
    </div>
  );
}

export function MentorAttendanceView({ title }: { title: string }) {
  return (
    <Suspense
      fallback={
        <div className="text-[14px] text-text-muted">
          Memuat data bimbingan...
        </div>
      }
    >
      <MentorAttendanceTable title={title} />
    </Suspense>
  );
}
