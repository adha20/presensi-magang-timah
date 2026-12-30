"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest, mapAuditActionLabel } from "@/lib/web-api-adapter";
import { APP_CONFIG } from "@/lib/config";
import { formatHariTanggal } from "@/lib/utils";
import { DotPillBadge } from "@/components/shared/status-badge";
import { DataPagination } from "@/components/shared/data-pagination";
import type { AuditLog } from "@/types/domain";

interface ApiAuditRow {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string;
  created_at: string;
  actor?: { full_name?: string; role?: "intern" | "mentor" | "admin" } | null;
}

interface AuditPageResponse {
  items: ApiAuditRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

function toWibTimeDisplay(isoUtc: string): { date: string; timeWib: string } {
  const dt = new Date(isoUtc);
  if (Number.isNaN(dt.getTime())) {
    return { date: APP_CONFIG.SIMULATION_TODAY_WIB, timeWib: "-" };
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(dt);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "12";
  const d = parts.find((p) => p.type === "day")?.value ?? "29";
  const timeWib = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(dt)
    .replace(":", ".");
  return { date: `${y}-${m}-${d}`, timeWib };
}

function mapApiAuditRow(row: ApiAuditRow): AuditLog {
  const dt = toWibTimeDisplay(row.created_at);
  return {
    id: row.id,
    timeWib: dt.timeWib,
    date: dt.date,
    actorName: row.actor?.full_name ?? "Sistem",
    actorRole: row.actor?.role ?? "admin",
    action: mapAuditActionLabel(row.action),
    target: `${row.target_type} · ${row.target_id.slice(0, 8)}`,
    result: "berhasil",
  };
}

function AuditSkeletonRows({ rows }: { rows: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, idx) => (
        <tr key={`audit-skel-${idx}`} className="animate-pulse">
          <td className="px-6 py-3.5">
            <div className="h-3.5 w-12 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-3.5 w-28 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-3.5 w-32 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-3.5 w-36 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-6 w-20 rounded-full bg-surface-subtle" />
          </td>
        </tr>
      ))}
    </>
  );
}

export default function AdminAuditLogsPage() {
  const pageSize = 10;
  const [page, setPage] = useState(1);
  const [pageData, setPageData] = useState<AuditPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cacheRef = useRef<Map<number, AuditPageResponse>>(new Map());
  const reqIdRef = useRef(0);

  const loadPage = useCallback(
    async (targetPage: number) => {
      const cached = cacheRef.current.get(targetPage);
      if (cached) {
        setPageData(cached);
        setErrorMsg(null);
        setLoading(false);
        return;
      }

      const reqId = ++reqIdRef.current;
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await apiRequest<AuditPageResponse>(
          `/api/v1/admin/audit-logs?page=${targetPage}&pageSize=${pageSize}`
        );
        if (reqId !== reqIdRef.current) return;
        cacheRef.current.set(targetPage, res);
        setPageData(res);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        setErrorMsg((err as Error).message || "Gagal memuat log audit.");
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [pageSize]
  );

  useEffect(() => {
    void loadPage(page);
  }, [page, loadPage]);

  const logs = (pageData?.items ?? []).map(mapApiAuditRow);
  const totalItems = pageData?.pagination.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Log audit
        </h1>
        <p className="mt-1 text-[14px] text-text-secondary">
          Riwayat perubahan dan akses data di unit yang kamu kelola.
        </p>
      </div>

      <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 border-b border-border-default">
          <h2 className="text-[17px] font-bold text-brand-navy">
            Aktivitas terbaru
          </h2>
          <span className="text-[13px] font-medium text-text-secondary">
            {formatHariTanggal(APP_CONFIG.SIMULATION_TODAY_WIB)}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-default text-[12px] font-medium text-text-secondary">
                <th className="px-6 py-3 font-medium">Waktu (WIB)</th>
                <th className="px-4 py-3 font-medium">Pengguna</th>
                <th className="px-4 py-3 font-medium">Tindakan</th>
                <th className="px-4 py-3 font-medium">Objek</th>
                <th className="px-4 py-3 font-medium">Hasil</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default text-[14px]">
              {loading ? (
                <AuditSkeletonRows rows={pageSize} />
              ) : errorMsg ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-12 text-center text-[14px] text-[#c93b2f]"
                  >
                    {errorMsg}
                  </td>
                </tr>
              ) : logs.length > 0 ? (
                logs.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-surface-subtle transition-colors"
                  >
                    <td className="px-6 py-3.5 text-text-secondary tabular-nums whitespace-nowrap">
                      {log.timeWib}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-brand-navy">
                      {log.actorName}
                    </td>
                    <td className="px-4 py-3.5 text-text-primary">{log.action}</td>
                    <td className="px-4 py-3.5 text-text-secondary">
                      {log.target}
                    </td>
                    <td className="px-4 py-3.5">
                      {log.result === "berhasil" ? (
                        <DotPillBadge
                          label="Berhasil"
                          bg="#E1F5EB"
                          text="#11735F"
                          dot="#169672"
                        />
                      ) : (
                        <DotPillBadge
                          label="Ditolak"
                          bg="#FFEEEF"
                          text="#C93B2F"
                          dot="#E96657"
                        />
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={5}
                    className="px-6 py-12 text-center text-[14px] text-text-muted"
                  >
                    Belum ada aktivitas tercatat.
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
          itemLabel="aktivitas"
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}
