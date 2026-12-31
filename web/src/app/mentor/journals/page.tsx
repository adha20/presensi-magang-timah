"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye } from "lucide-react";
import { apiRequest } from "@/lib/web-api-adapter";
import { APP_CONFIG } from "@/lib/config";
import {
  formatHariTanggal,
  formatTanggalPendek,
  getCurrentDateIsoWib,
} from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { DotPillBadge } from "@/components/shared/status-badge";
import { DataPagination } from "@/components/shared/data-pagination";

interface ApiJournalAttendanceRow {
  id: string;
  work_date_wib: string;
  daily_logs: {
    id: string;
    progress_summary: string;
    created_at?: string;
    updated_at?: string;
  } | null;
  placement?: {
    intern_id?: string;
    intern?: {
      id: string;
      full_name: string;
      intern_code?: string | null;
    } | null;
  } | null;
}

interface JournalsPageResponse {
  items: ApiJournalAttendanceRow[];
  journalSubmittedCount: number;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

function toWibTimeDisplay(isoUtc?: string): string {
  if (!isoUtc) return "-";
  const dt = new Date(isoUtc);
  if (Number.isNaN(dt.getTime())) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(dt)
    .replace(":", ".");
}

function getJournalTitle(summary: string, workDateWib: string): string {
  const firstLine = summary.split(/[.!\n]/)[0]?.trim() ?? "";
  if (firstLine.length > 0) {
    return firstLine.length > 56 ? `${firstLine.slice(0, 56)}…` : firstLine;
  }
  return `Jurnal ${formatTanggalPendek(workDateWib)}`;
}

function JournalSkeletonRows({ rows }: { rows: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, idx) => (
        <tr key={`journal-skel-${idx}`} className="animate-pulse">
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
            <div className="h-3.5 w-52 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-6 w-20 rounded-full bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5" />
        </tr>
      ))}
    </>
  );
}

export default function MentorJournalsPage() {
  const router = useRouter();
  const pageSize = 10;
  const [liveDateIso, setLiveDateIso] = useState<string>(
    APP_CONFIG.SIMULATION_TODAY_WIB
  );
  const [page, setPage] = useState(1);
  const [pageData, setPageData] = useState<JournalsPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cacheRef = useRef<Map<string, JournalsPageResponse>>(new Map());
  const reqIdRef = useRef(0);

  useEffect(() => {
    setLiveDateIso(getCurrentDateIsoWib());
  }, []);

  const loadPage = useCallback(
    async (targetDate: string, targetPage: number) => {
      const cacheKey = `${targetDate}:${targetPage}`;
      const cached = cacheRef.current.get(cacheKey);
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
        const res = await apiRequest<JournalsPageResponse>(
          `/api/v1/attendance?mode=paged&dateFrom=${targetDate}&dateTo=${targetDate}&page=${targetPage}&pageSize=${pageSize}&includeJournalCount=1`
        );
        if (reqId !== reqIdRef.current) return;
        cacheRef.current.set(cacheKey, res);
        setPageData(res);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        setErrorMsg((err as Error).message || "Gagal memuat jurnal harian.");
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
        }
      }
    },
    [pageSize]
  );

  useEffect(() => {
    void loadPage(liveDateIso, page);
  }, [liveDateIso, page, loadPage]);

  const rows = pageData?.items ?? [];
  const totalItems = pageData?.pagination.total ?? 0;
  const submittedCount = pageData?.journalSubmittedCount ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Jurnal harian
        </h1>
        <p className="mt-1 text-[14px] text-text-secondary">
          {formatHariTanggal(liveDateIso)} &nbsp;/&nbsp; {submittedCount} dari{" "}
          {totalItems} peserta sudah mengirim jurnal.
        </p>
      </div>

      <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
        <div className="px-6 py-4 border-b border-border-default">
          <h2 className="text-[17px] font-bold text-brand-navy">
            Progres peserta
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-default text-[12px] font-medium text-text-secondary">
                <th className="px-6 py-3 font-medium">Peserta</th>
                <th className="px-4 py-3 font-medium">Kegiatan</th>
                <th className="px-4 py-3 font-medium">Dikirim</th>
                <th className="w-10 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default text-[14px]">
              {loading ? (
                <JournalSkeletonRows rows={pageSize} />
              ) : errorMsg ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-6 py-12 text-center text-[14px] text-[#c93b2f]"
                  >
                    {errorMsg}
                  </td>
                </tr>
              ) : rows.length > 0 ? (
                rows.map((r) => {
                  const intern = r.placement?.intern;
                  const journal = r.daily_logs;
                  const internName = intern?.full_name ?? "-";
                  return (
                    <tr
                      key={r.id}
                      onClick={() => {
                        if (journal) router.push(`/mentor/journals/${journal.id}`);
                      }}
                      className={`hover:bg-surface-subtle transition-colors ${
                        journal ? "cursor-pointer" : ""
                      }`}
                    >
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-3">
                          <UserAvatar
                            name={internName}
                            seed={intern?.id ?? r.placement?.intern_id}
                          />
                          <div>
                            <p className="font-semibold text-text-primary leading-[19px]">
                              {internName}
                            </p>
                            <p className="text-[12px] text-text-muted">
                              {intern?.intern_code ?? "-"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        {journal ? (
                          <Link
                            href={`/mentor/journals/${journal.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-medium text-text-primary hover:text-action-blue"
                          >
                            {getJournalTitle(
                              journal.progress_summary,
                              r.work_date_wib
                            )}
                          </Link>
                        ) : (
                          <span className="text-text-muted">
                            Jurnal belum tersedia
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {journal ? (
                          <span className="text-text-secondary tabular-nums text-[13px]">
                            {toWibTimeDisplay(
                              journal.updated_at ?? journal.created_at
                            )}{" "}
                            WIB
                          </span>
                        ) : (
                          <DotPillBadge
                            label="Belum diisi"
                            bg="#E9EDF3"
                            text="#566680"
                            dot="#8090A7"
                          />
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right text-text-subtle">
                        {journal ? (
                          <Link
                            href={`/mentor/journals/${journal.id}`}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Baca jurnal ${internName}`}
                          >
                            <Eye className="h-4 w-4 inline-block" />
                          </Link>
                        ) : (
                          <Eye className="h-4 w-4 inline-block opacity-35" />
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={4}
                    className="px-6 py-12 text-center text-[14px] text-text-muted"
                  >
                    Belum ada peserta terjadwal hari ini.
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
    </div>
  );
}
