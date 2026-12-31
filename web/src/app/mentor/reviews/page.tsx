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

interface ApiReviewRow {
  id: string;
  request_type: "in" | "out";
  status: RequestStatus;
  created_at: string;
  attendance_day?: {
    location_snapshot_name: string | null;
  } | null;
  attendance_event?: {
    source: "regular" | "correction";
    is_mock_gps: boolean;
  } | null;
  internship?: {
    intern_id?: string;
    base_location?: { name?: string | null } | null;
    intern?: {
      id: string;
      full_name: string;
      intern_code?: string | null;
    } | null;
  } | null;
}

interface ReviewsPageResponse {
  items: ApiReviewRow[];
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

function getReviewTypeLabel(row: ApiReviewRow): string {
  if (row.attendance_event?.is_mock_gps) return "Deteksi mock GPS";
  if (row.attendance_event?.source === "regular") {
    return `GPS ${row.request_type === "in" ? "masuk" : "pulang"} meragukan`;
  }
  return row.request_type === "in" ? "Koreksi jam masuk" : "Koreksi jam pulang";
}

function ReviewSkeletonRows({ rows }: { rows: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, idx) => (
        <tr key={`rev-skel-${idx}`} className="animate-pulse">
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
            <div className="h-3.5 w-36 rounded bg-surface-subtle" />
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

export default function MentorReviewsPage() {
  const router = useRouter();
  const pageSize = 10;
  const [liveDateIso, setLiveDateIso] = useState<string>(
    APP_CONFIG.SIMULATION_TODAY_WIB
  );
  const [page, setPage] = useState(1);
  const [pageData, setPageData] = useState<ReviewsPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const cacheRef = useRef<Map<number, ReviewsPageResponse>>(new Map());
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
        const res = await apiRequest<ReviewsPageResponse>(
          `/api/v1/reviews?type=review&status=all&page=${targetPage}&pageSize=${pageSize}`
        );
        if (reqId !== reqIdRef.current) return;
        cacheRef.current.set(targetPage, res);
        setPageData(res);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        setErrorMsg((err as Error).message || "Gagal memuat daftar pengajuan.");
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

  const requests = pageData?.items ?? [];
  const pendingCount = pageData?.pendingCount ?? 0;
  const totalItems = pageData?.pagination.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Koreksi & GPS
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
                <ReviewSkeletonRows rows={pageSize} />
              ) : errorMsg ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-6 py-12 text-center text-[14px] text-[#c93b2f]"
                  >
                    {errorMsg}
                  </td>
                </tr>
              ) : requests.length > 0 ? (
                requests.map((req) => {
                  const intern = req.internship?.intern;
                  const locationName =
                    req.attendance_day?.location_snapshot_name ??
                    req.internship?.base_location?.name ??
                    "Kantor Pusat";
                  return (
                    <tr
                      key={req.id}
                      onClick={() => router.push(`/mentor/reviews/${req.id}`)}
                      className="hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-3">
                          <UserAvatar
                            name={intern?.full_name ?? "-"}
                            seed={intern?.id ?? req.internship?.intern_id}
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
                        {getReviewTypeLabel(req)}
                      </td>
                      <td className="px-4 py-3.5 text-text-primary">
                        {locationName}
                      </td>
                      <td className="px-4 py-3.5 text-text-secondary tabular-nums whitespace-nowrap">
                        {toWibTimeDisplay(req.created_at)} WIB
                      </td>
                      <td className="px-4 py-3.5">
                        <RequestStatusBadge status={req.status} />
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <Link
                          href={`/mentor/reviews/${req.id}`}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={
                            req.status === "pending"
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
                    Belum ada pengajuan koreksi atau GPS meragukan.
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
            <span>Akses ke foto presensi dicatat pada log audit.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
