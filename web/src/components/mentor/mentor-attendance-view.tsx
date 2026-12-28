"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  ListFilter,
  X,
} from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import { queryAttendanceRows } from "@/services/attendance.service";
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
import type { AttendanceFilter, AttendanceRowDTO } from "@/types/domain";

function MentorAttendanceTable({
  title,
}: {
  title: string;
}) {
  const searchParams = useSearchParams();
  const { db, session } = useAppStore();
  const mentorId =
    session?.user.role === "mentor" ? session.user.id : "usr-mentor-arif";
  const mentor = db.users.find((u) => u.id === mentorId);
  const unit = db.units.find((u) => u.id === mentor?.unitId);

  const [filter, setFilter] = useState<AttendanceFilter>({
    date: APP_CONFIG.SIMULATION_TODAY_WIB,
    locationId: "all",
    status: searchParams.get("status") ?? "all",
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState<AttendanceRowDTO | null>(null);

  const rows = useMemo(
    () =>
      queryAttendanceRows(db, filter, { role: "mentor", mentorId }),
    [db, filter, mentorId]
  );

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
  if (filter.locationId && filter.locationId !== "all") {
    const label =
      db.locations.find((l) => l.id === filter.locationId)?.name ?? "Lokasi";
    activeChips.push({
      key: "location",
      label,
      clear: () => setFilter((f) => ({ ...f, locationId: "all" })),
    });
  }

  const resetFilter = () =>
    setFilter({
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
            {unit?.name ?? "Non-ERP"} &nbsp;/&nbsp; {mentor?.fullName ?? "Arif Pratama"}
          </p>
        </div>
        <Button disabled={rows.length === 0} onClick={() => setExportOpen(true)}>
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
                  setFilter((f) => ({ ...f, date: e.target.value }))
                }
                aria-label="Pilih tanggal"
                className="h-[38px] appearance-none rounded-[8px] border border-border-control bg-white pl-9 pr-8 text-[13px] font-medium text-brand-navy focus:outline-none focus:border-brand-teal cursor-pointer"
              >
                {AVAILABLE_SIMULATION_DATES.map((d) => (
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
            {rows.length} peserta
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
                <th className="w-10 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default text-[14px]">
              {rows.map((r) => (
                <tr
                  key={r.day.id}
                  onClick={() => setSelectedRow(r)}
                  className="hover:bg-surface-subtle transition-colors cursor-pointer"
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
                    className={`px-4 py-3.5 tabular-nums ${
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
                    {r.day.hasJournal ? (
                      <span className="font-semibold text-status-success">
                        Terkirim
                      </span>
                    ) : (
                      <span className="text-text-muted">Belum diisi</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <DailyStatusBadge
                      status={r.day.dailyStatus}
                      leaveStatus={r.day.leaveStatus}
                      leaveRequestStatus={r.day.leaveRequestStatus}
                      isCorrected={r.day.isCorrected}
                    />
                  </td>
                  <td className="px-4 py-3.5 text-right text-text-subtle">
                    <ChevronRight className="h-4 w-4 inline-block" />
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-14 text-center">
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
          currentPage={1}
          pageSize={20}
          totalItems={rows.length}
          itemLabel="peserta"
          onPageChange={() => {}}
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
                      name={selectedRow.intern.fullName}
                      seed={selectedRow.intern.id}
                      size="lg"
                    />
                    <div>
                      <p className="text-[16px] font-bold text-brand-navy">
                        {selectedRow.intern.fullName}
                      </p>
                      <p className="text-[13px] text-text-muted">
                        {selectedRow.intern.internCode} / {selectedRow.unit.name}
                      </p>
                    </div>
                  </div>
                  <DailyStatusBadge
                    status={selectedRow.day.dailyStatus}
                    leaveStatus={selectedRow.day.leaveStatus}
                    leaveRequestStatus={selectedRow.day.leaveRequestStatus}
                    isCorrected={selectedRow.day.isCorrected}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4 rounded-[10px] border border-border-default bg-surface-subtle p-4 text-[13px]">
                  <div>
                    <p className="text-text-muted">Tanggal</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {formatTanggalPanjang(selectedRow.day.date)}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Lokasi</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {selectedRow.location.name}, {selectedRow.location.region}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Masuk</p>
                    <p className="mt-0.5 font-semibold text-brand-navy tabular-nums">
                      {formatJamTitik(selectedRow.day.effectiveInTime)}
                      {selectedRow.day.lateMinutes > 0 && (
                        <span className="ml-1.5 text-[11px] font-semibold text-status-warning">
                          (Terlambat {selectedRow.day.lateMinutes} mnt)
                        </span>
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Pulang</p>
                    <p className="mt-0.5 font-semibold text-brand-navy tabular-nums">
                      {formatJamTitik(selectedRow.day.effectiveOutTime)}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Jurnal</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {selectedRow.day.hasJournal ? "Sudah dikirim" : "Belum diisi"}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Pengajuan</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {selectedRow.openReview?.typeLabel ??
                        selectedRow.openLeave?.leaveTypeLabel ??
                        "Tidak ada"}
                    </p>
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelectedRow(null)}>
                  Kembali
                </Button>
                {selectedRow.openReview ? (
                  <Button asChild onClick={() => setSelectedRow(null)}>
                    <Link href={`/mentor/reviews/${selectedRow.openReview.id}`}>
                      Tinjau kasus
                    </Link>
                  </Button>
                ) : selectedRow.openLeave ? (
                  <Button asChild onClick={() => setSelectedRow(null)}>
                    <Link href={`/mentor/leaves/${selectedRow.openLeave.id}`}>
                      Tinjau pengajuan
                    </Link>
                  </Button>
                ) : selectedRow.journal ? (
                  <Button asChild onClick={() => setSelectedRow(null)}>
                    <Link href={`/mentor/journals/${selectedRow.journal.id}`}>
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
        onApply={(next) => setFilter(next)}
        onReset={resetFilter}
      />

      <ExportExcelModal
        open={exportOpen}
        onOpenChange={setExportOpen}
        date={filter.date}
        scopeLabel={`Bimbingan ${mentor?.fullName ?? "Mentor"} · ${formatTanggalPendek(filter.date)}`}
        rows={rows}
        filenamePrefix="rekap-presensi-mentor"
      />
    </div>
  );
}

export function MentorAttendanceView({ title }: { title: string }) {
  return (
    <Suspense fallback={<div className="text-[14px] text-text-muted">Memuat data bimbingan...</div>}>
      <MentorAttendanceTable title={title} />
    </Suspense>
  );
}

