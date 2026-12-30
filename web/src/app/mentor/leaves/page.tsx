"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Lock } from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import { APP_CONFIG } from "@/lib/config";
import { formatHariTanggal, getCurrentDateIsoWib } from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { RequestStatusBadge } from "@/components/shared/status-badge";

export default function MentorLeavesPage() {
  const router = useRouter();
  const { db, session } = useAppStore();
  const [liveDateIso, setLiveDateIso] = useState<string>(
    APP_CONFIG.SIMULATION_TODAY_WIB
  );

  useEffect(() => {
    setLiveDateIso(getCurrentDateIsoWib());
  }, []);
  const mentorId =
    session?.user.role === "mentor" ? session.user.id : "usr-mentor-arif";
  const userMap = useMemo(
    () => new Map(db.users.map((u) => [u.id, u])),
    [db.users]
  );

  const leaves = db.leaveRequests.filter((l) => l.mentorId === mentorId);
  const pendingCount = leaves.filter((l) => l.status === "pending").length;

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
              {leaves.map((lv) => {
                const intern = userMap.get(lv.internId);
                return (
                  <tr
                    key={lv.id}
                    onClick={() => router.push(`/mentor/leaves/${lv.id}`)}
                    className="hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          name={intern?.fullName ?? "-"}
                          seed={intern?.id}
                        />
                        <div>
                          <p className="font-semibold text-text-primary leading-[19px]">
                            {intern?.fullName ?? "-"}
                          </p>
                          <p className="text-[12px] text-text-muted">
                            {intern?.internCode ?? "-"}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-text-primary">
                      {lv.leaveTypeLabel}
                    </td>
                    <td className="px-4 py-3.5 text-text-primary">
                      Kantor Pusat
                    </td>
                    <td className="px-4 py-3.5 text-text-secondary tabular-nums">
                      {lv.submittedAtWib} WIB
                    </td>
                    <td className="px-4 py-3.5">
                      <RequestStatusBadge status={lv.status} />
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <Link
                        href={`/mentor/leaves/${lv.id}`}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={lv.status === "pending" ? "Tinjau pengajuan" : "Lihat detail pengajuan"}
                        className="inline-flex items-center justify-center p-1.5 text-action-blue hover:opacity-80"
                      >
                        <Eye className="h-4 w-4 text-action-blue" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="px-6 pb-6 pt-4">
          <div className="flex items-center gap-2.5 rounded-[10px] bg-surface-subtle px-4 py-3 text-[13px] text-text-secondary">
            <Lock className="h-4 w-4 text-text-muted shrink-0" />
            <span>Lampiran pribadi hanya dapat dilihat saat meninjau pengajuan.</span>
          </div>
        </div>
      </div>
    </div>
  );
}

