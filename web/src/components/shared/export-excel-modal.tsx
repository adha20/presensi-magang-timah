"use client";

import React, { useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, ShieldCheck } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { AttendanceRowDTO } from "@/types/domain";
import { formatTanggalPanjang } from "@/lib/utils";
import { generateAttendanceXlsx } from "@/services/export.service";
import { useAppStore } from "@/components/providers/app-store-provider";

interface ExportExcelModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  scopeLabel: string;
  rows: AttendanceRowDTO[];
  filenamePrefix: string;
}

export function ExportExcelModal({
  open,
  onOpenChange,
  date,
  scopeLabel,
  rows,
  filenamePrefix,
}: ExportExcelModalProps) {
  const { recordAuditExport } = useAppStore();
  const [doneFile, setDoneFile] = useState<string | null>(null);

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setTimeout(() => setDoneFile(null), 150);
    }
    onOpenChange(nextOpen);
  };

  const handleExport = () => {
    const result = generateAttendanceXlsx(rows, `${filenamePrefix}-${date}`);
    recordAuditExport(`Rekap ${formatTanggalPanjang(date)}`, result.rowCount);
    setDoneFile(result.filename);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-[520px]">
        {doneFile ? (
          <div className="px-8 py-9 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-success-bg text-status-success">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-[19px] font-bold text-brand-navy">
              Rekap berhasil diunduh
            </h3>
            <p className="mt-1.5 text-[14px] text-text-secondary">
              Berkas <span className="font-semibold text-text-primary">{doneFile}</span> berisi{" "}
              <span className="font-semibold">{rows.length} baris</span> telah disimpan dan tercatat pada log audit.
            </p>
            <Button className="mt-6 w-full sm:w-auto" onClick={() => handleClose(false)}>
              Kembali ke rekap
            </Button>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-5 w-5 text-status-success" />
                Unduh rekap Excel
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 px-6 py-5">
              <div className="grid grid-cols-2 gap-4 rounded-[10px] border border-border-default bg-surface-subtle p-4 text-[13px]">
                <div>
                  <p className="text-text-muted">Tanggal</p>
                  <p className="mt-0.5 font-semibold text-brand-navy">
                    {formatTanggalPanjang(date)}
                  </p>
                </div>
                <div>
                  <p className="text-text-muted">Peserta</p>
                  <p className="mt-0.5 font-semibold text-brand-navy tabular-nums">
                    {rows.length} orang
                  </p>
                </div>
                <div>
                  <p className="text-text-muted">Cakupan</p>
                  <p className="mt-0.5 font-semibold text-brand-navy">{scopeLabel}</p>
                </div>
                <div>
                  <p className="text-text-muted">Format berkas</p>
                  <p className="mt-0.5 font-semibold text-brand-navy">Excel (.xlsx)</p>
                </div>
              </div>

              <div className="rounded-[10px] border border-border-default bg-highlight/60 p-4">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-action-blue mt-0.5 shrink-0" />
                  <div className="text-[12px] leading-[18px] text-text-secondary">
                    <p className="font-semibold text-brand-navy">Data yang disertakan</p>
                    <p className="mt-0.5">
                      Jam efektif (WIB), status harian, menit terlambat, penanda koreksi, dan kelengkapan jurnal. Foto bukti, koordinat mentah, URL privat, alasan pribadi izin/sakit, serta isi penuh jurnal tidak dimasukkan ke berkas ekspor.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => handleClose(false)}>
                Batal
              </Button>
              <Button
                disabled={rows.length === 0}
                onClick={handleExport}
              >
                <Download className="h-4 w-4" />
                Unduh Excel
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

