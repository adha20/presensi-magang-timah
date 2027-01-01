"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Calendar,
  ChevronDown,
  Eye,
  Download,
  ListFilter,
  X,
} from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import { queryAttendanceRows } from "@/services/attendance.service";
import { APP_CONFIG } from "@/lib/config";
import { STATUS_FILTER_OPTIONS } from "@/lib/constants";
import {
  buildAvailableAttendanceDates,
  formatJamTitik,
  formatTanggalPendek,
} from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { DailyStatusBadge } from "@/components/shared/status-badge";
import { DataPagination } from "@/components/shared/data-pagination";
import { FilterAttendanceModal } from "@/components/shared/filter-attendance-modal";
import { ExportExcelModal } from "@/components/shared/export-excel-modal";
import { Button } from "@/components/ui/button";
import type { AttendanceFilter } from "@/types/domain";

function AdminReportsInner() {
  const searchParams = useSearchParams();
  const { db } = useAppStore();
  const todayWib = db.todayWib || APP_CONFIG.SIMULATION_TODAY_WIB;
  const dateOptions = useMemo(
    () => buildAvailableAttendanceDates(db.attendanceDays, todayWib),
    [db.attendanceDays, todayWib]
  );

  const [filter, setFilter] = useState<AttendanceFilter>({
    date: todayWib,
    unitId: "all",
    mentorId: "all",
    locationId: "all",
    status: searchParams.get("status") ?? "all",
  });
  const [page, setPage] = useState(1);
  const pageSize = 8;
  const [filterOpen, setFilterOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const mentors = useMemo(
    () => db.users.filter((u) => u.role === "mentor"),
    [db.users]
  );

  const rows = useMemo(
    () => queryAttendanceRows(db, filter, { role: "admin" }),
    [db, filter]
  );

  const pagedRows = rows.slice((page - 1) * pageSize, page * pageSize);

  const activeChips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (filter.status && filter.status !== "all") {
    const label =
      STATUS_FILTER_OPTIONS.find((o) => o.value === filter.status)?.label ??
      filter.status;
    activeChips.push({
      key: "status",
      label,
      clear: () => setFilter((f) => ({ ...f, status: "all" })),
    });
  }
  if (filter.unitId && filter.unitId !== "all") {
    const label = db.units.find((u) => u.id === filter.unitId)?.name ?? "Unit";
    activeChips.push({
      key: "unit",
      label,
      clear: () => setFilter((f) => ({ ...f, unitId: "all" })),
    });
  }
  if (filter.mentorId && filter.mentorId !== "all") {
    const label =
      mentors.find((m) => m.id === filter.mentorId)?.fullName ?? "Mentor";
    activeChips.push({
      key: "mentor",
      label,
      clear: () => setFilter((f) => ({ ...f, mentorId: "all" })),
    });
  }
  if (filter.locationId && filter.locationId !== "all") {
    const label =
      db.locations.find((l) => l.id === filter.locationId)?.name ?? "Lokasi";
    activeChips.push({
      key: "location",
      label,
      clear: () => setFilter((f) => ({ ...f, locationId: "all" })),
    });
  }

  const resetFilters = () => {
    setFilter({
      date: todayWib,
      unitId: "all",
      mentorId: "all",
      locationId: "all",
      status: "all",
    });
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
            Rekap presensi
          </h1>
          <p className="mt-1 text-[14px] text-text-secondary">
            Seluruh unit dalam cakupan admin
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button asChild>
            <Link href="/admin/reports/requests">
              <Eye className="h-4 w-4" />
              Lihat Pengajuan
            </Link>
          </Button>
          <Button disabled={rows.length === 0} onClick={() => setExportOpen(true)}>
            <Download className="h-4 w-4" />
            Unduh Excel
          </Button>
        </div>
      </div>

      <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-border-default">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <select
                value={filter.date}
                onChange={(e) => {
                  setFilter((f) => ({ ...f, date: e.target.value }));
                  setPage(1);
                }}
                aria-label="Pilih tanggal rekap"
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
                onClick={() => {
                  chip.clear();
                  setPage(1);
                }}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-full bg-highlight px-3 text-[12px] font-semibold text-action-blue hover:bg-[#dceafe] cursor-pointer"
              >
                {chip.label}
                <X className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>

          <span className="text-[13px] font-medium text-text-secondary tabular-nums">
            {rows.length} peserta
          </span>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-default text-[12px] font-medium text-text-secondary">
                <th className="w-[26%] pl-6 pr-4 py-3 font-medium">Nama peserta</th>
                <th className="w-[20%] px-4 py-3 font-medium">Lokasi</th>
                <th className="w-[12%] px-4 py-3 font-medium">Masuk</th>
                <th className="w-[12%] px-4 py-3 font-medium">Pulang</th>
                <th className="w-[14%] px-4 py-3 font-medium">Jurnal</th>
                <th className="w-[16%] pl-4 pr-6 py-3 font-medium text-left">Status harian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default text-[14px]">
              {pagedRows.map((r) => (
                <tr
                  key={r.day.id}
                  className="hover:bg-surface-subtle transition-colors"
                >
                  <td className="px-6 py-3.5">
                    <div className="flex items-center gap-3">
                      <UserAvatar name={r.intern.fullName} seed={r.intern.id} />
                      <div>
                        <p className="font-semibold text-text-primary leading-[19px]">
                          {r.intern.fullName}
                        </p>
                        <p className="text-[12px] text-text-muted">
                          {r.intern.internCode}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-text-primary">
                    {r.location.id === "loc-kantor-pusat"
                      ? r.location.name
                      : `${r.location.name}, ${r.location.region}`}
                  </td>
                  <td
                    className={`px-4 py-3.5 font-medium tabular-nums ${
                      r.day.lateMinutes > 0
                        ? "text-status-warning font-semibold"
                        : "text-text-primary"
                    }`}
                    title={
                      r.day.lateMinutes > 0
                        ? `Terlambat ${r.day.lateMinutes} menit`
                        : undefined
                    }
                  >
                    {formatJamTitik(r.day.effectiveInTime)}
                  </td>
                  <td className="px-4 py-3.5 text-text-primary tabular-nums">
                    {formatJamTitik(r.day.effectiveOutTime)}
                  </td>
                  <td className="px-4 py-3.5 text-[13px]">
                    {r.day.leaveStatus && r.day.leaveRequestStatus === "approved" ? (
                      <span className="text-text-muted">—</span>
                    ) : r.day.hasJournal ? (
                      <span className="font-semibold text-status-success">
                        Terkirim
                      </span>
                    ) : (
                      <span className="text-text-muted">Belum diisi</span>
                    )}
                  </td>
                  <td className="pl-4 pr-6 py-3.5 text-left">
                    <DailyStatusBadge
                      status={r.day.dailyStatus}
                      leaveStatus={r.day.leaveStatus}
                      leaveRequestStatus={r.day.leaveRequestStatus}
                    />
                  </td>
                </tr>
              ))}
              {pagedRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-14 text-center">
                    <p className="text-[14px] font-medium text-brand-navy">
                      Tidak ada data presensi pada filter yang dipilih.
                    </p>
                    <p className="mt-1 text-[13px] text-text-muted">
                      Coba ubah tanggal atau reset filter untuk melihat seluruh peserta.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-4"
                      onClick={resetFilters}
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
          totalItems={rows.length}
          itemLabel="peserta"
          onPageChange={setPage}
        />
      </div>

      <FilterAttendanceModal
        open={filterOpen}
        onOpenChange={setFilterOpen}
        role="admin"
        initialFilter={filter}
        units={db.units}
        mentors={mentors}
        locations={db.locations}
        onApply={(next) => {
          setFilter(next);
          setPage(1);
        }}
        onReset={resetFilters}
      />

      <ExportExcelModal
        open={exportOpen}
        onOpenChange={setExportOpen}
        date={filter.date}
        scopeLabel={`Filter aktif · ${formatTanggalPendek(filter.date)}`}
        rows={rows}
        filenamePrefix="rekap-presensi-admin"
        filter={filter}
      />
    </div>
  );
}

export default function AdminReportsPage() {
  return (
    <Suspense fallback={<div className="text-[14px] text-text-muted">Memuat rekap presensi...</div>}>
      <AdminReportsInner />
    </Suspense>
  );
}

