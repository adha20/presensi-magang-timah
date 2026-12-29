"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import { UserAvatar } from "@/components/shared/user-avatar";
import { RequestStatusBadge } from "@/components/shared/status-badge";

export default function AdminRequestsMonitorPage() {
  const { db } = useAppStore();

  const items = useMemo(() => {
    const userMap = new Map(db.users.map((u) => [u.id, u]));
    const reviews = db.reviewRequests.map((r) => ({
      id: r.id,
      intern: userMap.get(r.internId),
      mentor: userMap.get(r.mentorId),
      typeLabel: r.typeLabel,
      submittedAt: `${r.submittedAtWib} WIB`,
      status: r.status,
    }));
    const leaves = db.leaveRequests.map((l) => ({
      id: l.id,
      intern: userMap.get(l.internId),
      mentor: userMap.get(l.mentorId),
      typeLabel: l.leaveTypeLabel,
      submittedAt: `${l.submittedAtWib} WIB`,
      status: l.status,
    }));
    return [...reviews, ...leaves];
  }, [db]);

  const pendingCount = items.filter((i) => i.status === "pending").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Pengajuan terbuka
        </h1>
        <p className="mt-1 text-[14px] text-text-secondary">
          Pantau status pengajuan. Mentor masing-masing peserta meninjau dan memberi keputusan.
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
                <th className="px-4 py-3 font-medium">Mentor</th>
                <th className="px-4 py-3 font-medium">Diajukan</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-default text-[14px]">
              {items.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-surface-subtle transition-colors"
                >
                  <td className="px-6 py-3.5">
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        name={item.intern?.fullName ?? "-"}
                        seed={item.intern?.id}
                      />
                      <div>
                        <p className="font-semibold text-text-primary leading-[19px]">
                          {item.intern?.fullName ?? "-"}
                        </p>
                        <p className="text-[12px] text-text-muted">
                          {item.intern?.internCode ?? "-"}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-text-primary">
                    {item.typeLabel}
                  </td>
                  <td className="px-4 py-3.5 text-text-primary">
                    {item.mentor?.fullName ?? "-"}
                  </td>
                  <td className="px-4 py-3.5 text-text-secondary tabular-nums">
                    {item.submittedAt}
                  </td>
                  <td className="px-4 py-3.5">
                    <RequestStatusBadge status={item.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-4 border-t border-border-default">
          <Link
            href="/admin/reports"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-action-blue hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke rekap presensi
          </Link>
        </div>
      </div>
    </div>
  );
}

