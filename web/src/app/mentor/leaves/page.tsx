"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { ChevronRight, Lock } from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import { formatHariTanggal } from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { RequestStatusBadge } from "@/components/shared/status-badge";

export default function MentorLeavesPage() {
  const { db, session, todayWib } = useAppStore();
  const mentorId = session?.user.id ?? "";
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
          Peserta bimbingan &nbsp;/&nbsp; {formatHariTanggal(todayWib)}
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
                <th className="w-28 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default text-[14px]">
              {leaves.map((lv) => {
                const intern = userMap.get(lv.internId);
                const ip = db.internships.find((i) => i.internId === lv.internId);
                const loc = db.locations.find((l) => l.id === ip?.baseLocationId);
                return (
                  <tr
                    key={lv.id}
                    className="hover:bg-surface-subtle transition-colors"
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
                      {loc?.name ?? "-"}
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
                        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-navy hover:text-action-blue"
                      >
                        {lv.status === "pending" ? "Tinjau" : "Detail"}
                        <ChevronRight className="h-4 w-4 text-text-subtle" />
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

