"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  Clock,
  Download,
  Eye,
  FileText,
  Plus,
  UserCheck,
  Users,
} from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import {
  computeKpiSummary,
  queryAttendanceRows,
} from "@/services/attendance.service";
import { APP_CONFIG } from "@/lib/config";
import {
  formatHariTanggal,
  formatRentangPeriode,
  formatTanggalPanjang,
  getCurrentDateIsoWib,
} from "@/lib/utils";
import { KpiStrip } from "@/components/shared/kpi-strip";
import { UserAvatar } from "@/components/shared/user-avatar";
import { DailyStatusBadge } from "@/components/shared/status-badge";
import { ExportExcelModal } from "@/components/shared/export-excel-modal";
import {
  AttendanceTrendChart,
  TodayStatusDonut,
} from "@/components/admin/overview-charts";
import { AddInternModal } from "@/components/admin/add-intern-modal";
import { Button } from "@/components/ui/button";

export default function AdminOverviewPage() {
  const { db } = useAppStore();
  const today = APP_CONFIG.SIMULATION_TODAY_WIB;
  const [liveDateIso, setLiveDateIso] = useState<string>(today);
  const [exportOpen, setExportOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [trendRange, setTrendRange] = useState<"10" | "5">("10");

  useEffect(() => {
    setLiveDateIso(getCurrentDateIsoWib());
  }, []);

  const kpi = useMemo(
    () => computeKpiSummary(db, today, { role: "admin" }),
    [db, today]
  );

  const allTodayRows = useMemo(
    () => queryAttendanceRows(db, { date: today }, { role: "admin" }),
    [db, today]
  );

  // Tampilkan 3 baris sorotan seperti di F4 Figma (Nara Putri, Maya Nuraini, Galih Wijaya)
  const previewRows = useMemo(() => {
    const preferred = ["MG-026", "MG-020", "MG-019"];
    const picked = preferred
      .map((code) => allTodayRows.find((r) => r.intern.internCode === code))
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
    return picked.length >= 3 ? picked : allTodayRows.slice(0, 3);
  }, [allTodayRows]);

  const trendData = useMemo(() => {
    if (trendRange === "5") return db.trendPoints.slice(-5);
    return db.trendPoints;
  }, [db.trendPoints, trendRange]);

  const donutSegments = [
    { name: "Hadir", value: kpi.presentToday, color: "#1B52A4" },
    { name: "Izin / sakit", value: kpi.leaveOrSickCount, color: "#039AA7" },
    { name: "Ditinjau", value: kpi.reviewCount, color: "#E49B29" },
    { name: "Belum tercatat", value: kpi.unrecordedCount, color: "#DFE5EE" },
  ];

  // Sesuaikan segmen agar tidak double-count peserta yg sedang hadir & ditinjau
  const hadirSah = Math.max(0, kpi.presentToday - kpi.reviewCount);
  const adjustedSegments = [
    { name: "Hadir", value: hadirSah, color: "#1B52A4" },
    { name: "Izin / sakit", value: kpi.leaveOrSickCount, color: "#039AA7" },
    { name: "Ditinjau", value: kpi.reviewCount, color: "#E49B29" },
    { name: "Belum tercatat", value: kpi.unrecordedCount, color: "#DFE5EE" },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
            Ringkasan magang
          </h1>
          <p className="mt-1 text-[14px] text-text-secondary">
            {formatHariTanggal(liveDateIso)}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button variant="outline" onClick={() => setExportOpen(true)}>
            <Download className="h-4 w-4" />
            Unduh rekap
          </Button>
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4" />
            Tambah peserta
          </Button>
        </div>
      </div>

      {/* KPI Strip (klik kartu menyaring / menavigasi sesuai FR-21) */}
      <KpiStrip
        items={[
          {
            label: "Peserta aktif",
            value: kpi.totalScheduled,
            icon: <Users className="h-[22px] w-[22px]" strokeWidth={1.6} />,
            iconBg: "#F0F5FF",
            iconColor: "#1B52A4",
            href: "/admin/accounts",
          },
          {
            label: "Hadir hari ini",
            value: kpi.presentToday,
            icon: <UserCheck className="h-[22px] w-[22px]" strokeWidth={1.6} />,
            iconBg: "#EAF7F1",
            iconColor: "#11735F",
            href: "/admin/reports?status=hadir",
          },
          {
            label: "Izin / sakit",
            value: kpi.leaveOrSickCount,
            icon: <FileText className="h-[22px] w-[22px]" strokeWidth={1.6} />,
            iconBg: "#EAF7F9",
            iconColor: "#039AA7",
            href: "/admin/reports?status=izin_sakit",
          },
          {
            label: "Kasus terbuka",
            value: kpi.openCasesCount,
            icon: <Clock className="h-[22px] w-[22px]" strokeWidth={1.6} />,
            iconBg: "#FEF5E7",
            iconColor: "#B76E10",
            href: "/admin/reports/requests",
          },
        ]}
      />

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-8 rounded-[14px] border border-border-default bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
            <div>
              <h2 className="text-[17px] font-bold text-brand-navy">
                Tren kehadiran
              </h2>
              <p className="mt-0.5 text-[13px] text-text-secondary">
                Jumlah peserta hadir · Desember 2026
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTrendRange((r) => (r === "10" ? "5" : "10"))}
              className="inline-flex h-[36px] items-center gap-2 rounded-[8px] border border-border-control bg-white px-3 text-[13px] font-medium text-brand-navy hover:bg-surface-subtle cursor-pointer"
            >
              <Calendar className="h-4 w-4 text-text-muted" />
              <span>{trendRange === "10" ? "10 hari kerja" : "5 hari kerja"}</span>
              <ChevronDown className="h-4 w-4 text-text-muted" />
            </button>
          </div>
          <AttendanceTrendChart data={trendData} />
        </div>

        <div className="xl:col-span-4 rounded-[14px] border border-border-default bg-white p-6 flex flex-col">
          <div className="mb-4">
            <h2 className="text-[17px] font-bold text-brand-navy">
              Status hari ini
            </h2>
            <p className="mt-0.5 text-[13px] text-text-secondary">
              {formatTanggalPanjang(today)}
            </p>
          </div>
          <div className="flex-1 flex items-center">
            <TodayStatusDonut
              total={kpi.totalScheduled}
              segments={adjustedSegments.length ? adjustedSegments : donutSegments}
            />
          </div>
        </div>
      </div>

      {/* Tabel ringkas Peserta magang */}
      <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border-default">
          <h2 className="text-[17px] font-bold text-brand-navy">
            Peserta magang
          </h2>
          <Link
            href="/admin/accounts"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-navy hover:text-action-blue"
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
                <th className="px-4 py-3 font-medium">Unit kerja</th>
                <th className="px-4 py-3 font-medium">Mentor</th>
                <th className="px-4 py-3 font-medium">Periode magang</th>
                <th className="px-4 py-3 font-medium">Status hari ini</th>
                <th className="w-10 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default text-[14px]">
              {previewRows.map((row) => (
                <tr
                  key={row.day.id}
                  className="hover:bg-surface-subtle transition-colors"
                >
                  <td className="px-6 py-3.5">
                    <Link
                      href={`/admin/accounts?search=${encodeURIComponent(row.intern.fullName)}`}
                      className="flex items-center gap-3"
                    >
                      <UserAvatar name={row.intern.fullName} seed={row.intern.id} />
                      <span className="font-semibold text-text-primary">
                        {row.intern.fullName}
                      </span>
                    </Link>
                  </td>
                  <td className="px-4 py-3.5 text-text-primary">{row.unit.name}</td>
                  <td className="px-4 py-3.5 text-text-primary">
                    {row.mentor.fullName}
                  </td>
                  <td className="px-4 py-3.5 text-text-primary whitespace-nowrap">
                    {formatRentangPeriode(
                      row.internship.startDate,
                      row.internship.endDate
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <DailyStatusBadge
                      status={row.day.dailyStatus}
                      leaveStatus={row.day.leaveStatus}
                      leaveRequestStatus={row.day.leaveRequestStatus}
                      isCorrected={row.day.isCorrected}
                    />
                  </td>
                  <td className="px-4 py-3.5 text-right text-text-subtle">
                    <Link href="/admin/accounts" aria-label="Lihat detail">
                      <Eye className="h-4 w-4 inline-block" />
                    </Link>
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
        scopeLabel="Semua unit yang diizinkan"
        rows={allTodayRows}
        filenamePrefix="rekap-presensi-admin"
      />
      <AddInternModal open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}

