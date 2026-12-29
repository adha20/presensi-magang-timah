"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye } from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import { queryAttendanceRows } from "@/services/attendance.service";
import { APP_CONFIG } from "@/lib/config";
import { formatHariTanggal } from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { DotPillBadge } from "@/components/shared/status-badge";

export default function MentorJournalsPage() {
  const router = useRouter();
  const { db, session } = useAppStore();
  const today = APP_CONFIG.SIMULATION_TODAY_WIB;
  const mentorId =
    session?.user.role === "mentor" ? session.user.id : "usr-mentor-arif";

  const rows = useMemo(
    () =>
      queryAttendanceRows(db, { date: today }, { role: "mentor", mentorId }),
    [db, today, mentorId]
  );

  const submittedCount = rows.filter((r) => Boolean(r.journal)).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Jurnal harian
        </h1>
        <p className="mt-1 text-[14px] text-text-secondary">
          {formatHariTanggal(today)} &nbsp;/&nbsp; {submittedCount} dari{" "}
          {rows.length} peserta sudah mengirim jurnal.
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
              {rows.map((r) => {
                const journal = r.journal;
                return (
                  <tr
                    key={r.day.id}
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
                          name={r.intern.fullName}
                          seed={r.intern.id}
                        />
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
                    <td className="px-4 py-3.5">
                      {journal ? (
                        <Link
                          href={`/mentor/journals/${journal.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-medium text-text-primary hover:text-action-blue"
                        >
                          {journal.title}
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
                          {journal.submittedAtWib} WIB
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
                          aria-label={`Baca jurnal ${r.intern.fullName}`}
                        >
                          <Eye className="h-4 w-4 inline-block" />
                        </Link>
                      ) : (
                        <Eye className="h-4 w-4 inline-block opacity-35" />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

