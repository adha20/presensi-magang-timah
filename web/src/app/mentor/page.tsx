"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  Clock,
  Download,
  Eye,
  RefreshCw,
  UserCheck,
  UsersRound,
} from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import {
  computeKpiSummary,
  queryAttendanceRows,
} from "@/services/attendance.service";
import { APP_CONFIG } from "@/lib/config";
import {
  formatHariTanggal,
  formatJamTitik,
  getCurrentDateIsoWib,
} from "@/lib/utils";
import { KpiStrip } from "@/components/shared/kpi-strip";
import { UserAvatar } from "@/components/shared/user-avatar";
import { DailyStatusBadge } from "@/components/shared/status-badge";
import { ExportExcelModal } from "@/components/shared/export-excel-modal";
import { Button } from "@/components/ui/button";

export default function MentorOverviewPage() {
  const { db, session, loadingData, refreshData } = useAppStore();
  const today = db.todayWib || APP_CONFIG.SIMULATION_TODAY_WIB;
  const mentorId = session?.user.role === "mentor" ? session.user.id : "usr-mentor-arif";
  const mentorUser = db.users.find((u) => u.id === mentorId);
  const unit = db.units.find((u) => u.id === mentorUser?.unitId);

  const [liveDateIso, setLiveDateIso] = useState<string>(today);
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    setLiveDateIso(getCurrentDateIsoWib());
  }, []);

  const kpi = useMemo(
    () => computeKpiSummary(db, today, { role: "mentor", mentorId }),
    [db, today, mentorId]
  );

  const rows = useMemo(
    () => queryAttendanceRows(db, { date: today }, { role: "mentor", mentorId }),
    [db, today, mentorId]
  );

  const userMap = useMemo(
    () => new Map(db.users.map((u) => [u.id, u])),
    [db.users]
  );

  const activeMenteesCount = useMemo(() => {
    const ids = new Set<string>();
    for (const ip of db.internships) {
      if (ip.mentorId !== mentorId || !ip.isActive) continue;
      const u = userMap.get(ip.internId);
      if (u && u.role === "intern" && u.isActive) {
        ids.add(u.id);
      }
    }
    return ids.size;
  }, [db.internships, mentorId, userMap]);

  // Gabungkan kasus terbuka (Koreksi/GPS + Izin/Sakit) untuk "Perlu ditinjau"
  const pendingItems = useMemo(() => {
    const rev = db.reviewRequests
      .filter((r) => r.status === "pending" && r.mentorId === mentorId)
      .map((r) => ({
        id: r.id,
        intern: userMap.get(r.internId),
        subtitle:
          r.type === "gps_meragukan"
            ? "GPS pulang meragukan"
            : r.type === "koreksi_masuk"
            ? "Koreksi jam masuk"
            : r.typeLabel,
        time: `${r.submittedAtWib} WIB`,
        href: `/mentor/reviews/${r.id}`,
      }));

    const lvs = APP_CONFIG.ENABLE_FR27_LEAVES
      ? db.leaveRequests
          .filter((l) => l.status === "pending" && l.mentorId === mentorId)
          .map((l) => ({
            id: l.id,
            intern: userMap.get(l.internId),
            subtitle:
              l.leaveType === "sakit" ? "Pengajuan sakit" : "Pengajuan izin",
            time: `${l.submittedAtWib} WIB`,
            href: `/mentor/leaves/${l.id}`,
          }))
      : [];

    return [...rev, ...lvs];
  }, [db.reviewRequests, db.leaveRequests, mentorId, userMap]);

  const missingJournalNames = rows
    .filter((r) => !r.day.hasJournal)
    .map((r) => r.intern.fullName);

  const segmentTotal = Math.max(1, kpi.totalScheduled);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
            Ringkasan bimbingan
          </h1>
          <p className="mt-1 text-[14px] text-text-secondary">
            {formatHariTanggal(liveDateIso)} &nbsp;/&nbsp; {unit?.name ?? "Non-ERP"}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            disabled={loadingData}
            onClick={() => void refreshData()}
          >
            <RefreshCw className={`h-4 w-4 ${loadingData ? "animate-spin" : ""}`} />
            Muat ulang
          </Button>
          <Button onClick={() => setExportOpen(true)}>
            <Download className="h-4 w-4" />
            Unduh rekap
          </Button>
        </div>
      </div>

      {/* KPI Strip Mentor */}
      <KpiStrip
        items={[
          {
            label: "Peserta bimbingan",
            value: activeMenteesCount,
            icon: <UsersRound className="h-5 w-5" />,
            iconBg: "#EDF4FE",
            iconColor: "#1654AC",
            href: "/mentor/interns",
          },
          {
            label: "Hadir hari ini",
            value: kpi.presentToday,
            icon: <UserCheck className="h-5 w-5" />,
            iconBg: "#E1F5EB",
            iconColor: "#11735F",
            href: "/mentor/interns?status=hadir",
          },
          {
            label: "Terlambat",
            value: kpi.lateCount,
            icon: <Clock className="h-5 w-5" />,
            iconBg: "#FFF3DB",
            iconColor: "#915609",
            href: "/mentor/interns?status=terlambat",
          },
          {
            label: "Kasus terbuka",
            value: kpi.openCasesCount,
            icon: <ClipboardList className="h-5 w-5" />,
            iconBg: "#FFEEEF",
            iconColor: "#E96657",
            href: "/mentor/reviews",
          },
        ]}
      />

      {/* Row: Perlu ditinjau + Jurnal hari ini */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 rounded-[14px] border border-border-default bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-border-default">
            <h2 className="text-[17px] font-bold text-brand-navy">
              Perlu ditinjau
            </h2>
          </div>

          {pendingItems.length === 0 ? (
            <div className="px-6 py-12 text-center text-[14px] text-text-muted">
              Semua pengajuan sudah selesai ditinjau.
            </div>
          ) : (
            <div className="divide-y divide-border-default">
              {pendingItems.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-surface-subtle transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <UserAvatar
                      name={item.intern?.fullName ?? "-"}
                      seed={item.intern?.id}
                    />
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-brand-navy truncate">
                        {item.intern?.fullName ?? "-"}
                      </p>
                      <p className="text-[13px] text-text-secondary truncate">
                        {item.subtitle}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-6 shrink-0">
                    <span className="hidden sm:inline text-[13px] text-text-muted tabular-nums">
                      {item.time}
                    </span>
                    <Eye className="h-4 w-4 text-action-blue" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Jurnal hari ini */}
        <div className="xl:col-span-4 rounded-[14px] border border-border-default bg-white p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-[17px] font-bold text-brand-navy">
              Jurnal hari ini
            </h2>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="text-[36px] font-bold leading-none text-brand-navy tabular-nums">
                {kpi.journalSubmittedCount}
              </span>
              <span className="text-[14px] text-text-secondary">
                dari {kpi.totalScheduled} sudah dikirim
              </span>
            </div>

            {/* Segmented progress bar seperti TW 94 */}
            <div className="mt-5 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${segmentTotal}, minmax(0, 1fr))` }}>
              {Array.from({ length: segmentTotal }).map((_, idx) => (
                <span
                  key={idx}
                  className={`h-[8px] rounded-full ${
                    idx < kpi.journalSubmittedCount
                      ? "bg-brand-teal"
                      : "bg-[#dfe5ee]"
                  }`}
                />
              ))}
            </div>

            <div className="mt-5 text-[13px]">
              <p className="text-text-muted">Belum mengirim</p>
              <p className="mt-0.5 font-semibold text-brand-navy">
                {missingJournalNames.length > 0
                  ? missingJournalNames.join(", ")
                  : "Semua peserta sudah mengirim"}
              </p>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-border-default">
            <Link
              href="/mentor/journals"
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-action-blue hover:text-brand-navy hover:underline"
            >
              Buka jurnal harian
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* Presensi hari ini */}
      <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border-default">
          <h2 className="text-[17px] font-bold text-brand-navy">
            Presensi hari ini
          </h2>
          <Link
            href="/mentor/interns"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-action-blue hover:text-brand-navy hover:underline"
          >
            Lihat semua
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-default text-[12px] font-medium text-text-secondary">
                <th className="px-6 py-3 font-medium">Nama peserta</th>
                <th className="px-4 py-3 font-medium">Lokasi</th>
                <th className="px-4 py-3 font-medium">Masuk</th>
                <th className="px-4 py-3 font-medium">Pulang</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default text-[14px]">
              {rows.map((r) => (
                <tr
                  key={r.day.id}
                  className="hover:bg-surface-subtle transition-colors"
                >
                  <td className="px-6 py-3.5">
                    <Link
                      href="/mentor/interns"
                      className="flex items-center gap-3"
                    >
                      <UserAvatar name={r.intern.fullName} seed={r.intern.id} />
                      <span className="font-semibold text-text-primary">
                        {r.intern.fullName}
                      </span>
                    </Link>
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
                  >
                    {formatJamTitik(r.day.effectiveInTime)}
                  </td>
                  <td className="px-4 py-3.5 text-text-primary tabular-nums">
                    {formatJamTitik(r.day.effectiveOutTime)}
                  </td>
                  <td className="px-4 py-3.5">
                    <DailyStatusBadge
                      status={r.day.dailyStatus}
                      leaveStatus={r.day.leaveStatus}
                      leaveRequestStatus={r.day.leaveRequestStatus}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ExportExcelModal
        open={exportOpen}
        onOpenChange={setExportOpen}
        date={today}
        scopeLabel={`Bimbingan ${mentorUser?.fullName ?? "Mentor"} · ${unit?.name ?? ""}`}
        rows={rows}
        filenamePrefix="rekap-presensi-mentor"
      />
    </div>
  );
}

