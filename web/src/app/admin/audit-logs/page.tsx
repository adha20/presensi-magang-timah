"use client";

import React from "react";
import { useAppStore } from "@/components/providers/app-store-provider";
import { APP_CONFIG } from "@/lib/config";
import { formatHariTanggal } from "@/lib/utils";
import { DotPillBadge } from "@/components/shared/status-badge";

export default function AdminAuditLogsPage() {
  const { db } = useAppStore();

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
              {db.auditLogs.map((log) => (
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
              ))}
            </tbody>
          </table>
        </div>

        <div className="px-6 py-4 border-t border-border-default text-[12px] text-text-muted">
          Riwayat ini hanya dapat dibaca (append-only).
        </div>
      </div>
    </div>
  );
}

