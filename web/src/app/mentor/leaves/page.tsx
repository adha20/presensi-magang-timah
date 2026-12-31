"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Lock } from "lucide-react";
import { apiRequest } from "@/lib/web-api-adapter";
import { APP_CONFIG } from "@/lib/config";
import { formatHariTanggal, getCurrentDateIsoWib } from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { RequestStatusBadge } from "@/components/shared/status-badge";
import { DataPagination } from "@/components/shared/data-pagination";
import type { RequestStatus } from "@/types/domain";

interface ApiLeaveRow {
  id: string;
  leave_type: "izin" | "sakit";
  status: RequestStatus;
  created_at: string;
  internship?: {
    intern_id?: string;
    intern?: {
      id: string;
      full_name: string;
      intern_code?: string | null;
    } | null;
  } | null;
}

interface LeavesPageResponse {
  items: ApiLeaveRow[];
  pendingCount: number;
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

function toWibTimeDisplay(isoUtc: string): string {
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

function LeaveSkeletonRows({ rows }: { rows: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, idx) => (
        <tr key={`leave-skel-${idx}`} className="animate-pulse">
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
            <div className="h-3.5 w-16 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-3.5 w-28 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-3.5 w-16 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-6 w-20 rounded-full bg-surface-subtle" />
          </td>
          <td className="px-6 py-3.5" />
        </tr>
      ))}
    </>
  );
}

export default function MentorLeavesPage() {
  const router = useRouter();
  const pageSize = 10;
  const [liveDateIso, setLiveDateIso] = useState<string>(
    APP_CONFIG.SIMULATION_TODAY_WIB
  );
  const [page, setPage] = useState(1);
  const [pageData, setPageData] = useState<LeavesPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cacheRef = useRef<Map<number, LeavesPageResponse>>(new Map());
  const reqIdRef = useRef(0);

  useEffect(() => {
    setLiveDateIso(getCurrentDateIsoWib());
  }, []);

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
        const res = await apiRequest<LeavesPageResponse>(
          `/api/v1/reviews?type=leave&status=all&page=${targetPage}&pageSize=${pageSize}`
        );
        if (reqId !== reqIdRef.current) return;
        cacheRef.current.set(targetPage, res);
        setPageData(res);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        setErrorMsg((err as Error).message || "Gagal memuat pengajuan izin/sakit.");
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

  const leaves = pageData?.items ?? [];
  const pendingCount = pageData?.pendingCount ?? 0;
  const totalItems = pageData?.pagination.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Izin & sakit
        </h1>
        <p className="mt-1 text-[14px] text-text-secondary">
          Peserta bimbingan &nbsp;/&nbsp; {formatHariTanggal(liveDateIso)}
        </p>
      </div>

      <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border-default">
          <h2 className="text-[17px] font-bold text-brand-navy">
            Daftar pengajuan
          </h2>
          <span className="text-[13px] font-medium text-text-secondary tabular-nums">
            {pendingCount} menunggu tinjauan
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border-default text-[12px] font-medium text-text-secondary">
                <th className="px-6 py-3 font-medium">Peserta</th>
                <th className="px-4 py-3 font-medium">Jenis pengajuan</th>
                <th className="px-4 py-3 font-medium">Lokasi tugas</th>
                <th className="px-4 py-3 font-medium">Diajukan</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="w-14 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default text-[14px]">
              {loading ? (
                <LeaveSkeletonRows rows={pageSize} />
              ) : errorMsg ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-12 text-center text-[14px] text-[#c93b2f]"
                  >
                    {errorMsg}
                  </td>
                </tr>
              ) : leaves.length > 0 ? (
                leaves.map((lv) => {
                  const intern = lv.internship?.intern;
                  return (
                    <tr
                      key={lv.id}
                      onClick={() => router.push(`/mentor/leaves/${lv.id}`)}
                      className="hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-3">
                          <UserAvatar
                            name={intern?.full_name ?? "-"}
                            seed={intern?.id ?? lv.internship?.intern_id}
                          />
                          <div>
                            <p className="font-semibold text-text-primary leading-[19px]">
                              {intern?.full_name ?? "-"}
                            </p>
                            <p className="text-[12px] text-text-muted">
                              {intern?.intern_code ?? "-"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-text-primary">
                        {lv.leave_type === "sakit" ? "Sakit" : "Izin"}
                      </td>
                      <td className="px-4 py-3.5 text-text-primary">
                        Kantor Pusat
                      </td>
                      <td className="px-4 py-3.5 text-text-secondary tabular-nums whitespace-nowrap">
                        {toWibTimeDisplay(lv.created_at)} WIB
                      </td>
                      <td className="px-4 py-3.5">
                        <RequestStatusBadge status={lv.status} />
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <Link
                          href={`/mentor/leaves/${lv.id}`}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={
                            lv.status === "pending"
                              ? "Tinjau pengajuan"
                              : "Lihat detail pengajuan"
                          }
                          className="inline-flex items-center justify-center p-1.5 text-action-blue hover:opacity-80"
                        >
                          <Eye className="h-4 w-4 text-action-blue" />
                        </Link>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-12 text-center text-[14px] text-text-muted"
                  >
                    Belum ada pengajuan izin atau sakit.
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
          itemLabel="pengajuan"
          onPageChange={setPage}
        />

        <div className="px-6 pb-6 pt-2">
          <div className="flex items-center gap-2.5 rounded-[10px] bg-surface-subtle px-4 py-3 text-[13px] text-text-secondary">
            <Lock className="h-4 w-4 text-text-muted shrink-0" />
            <span>Lampiran pribadi hanya dapat dilihat saat meninjau pengajuan.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
