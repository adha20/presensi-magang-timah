"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, ScanFace, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { useAppStore } from "@/components/providers/app-store-provider";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function AdminFaceEnrollmentPage() {
  const { db } = useAppStore();
  const interns = useMemo(
    () =>
      db.users
        .filter((u) => u.role === "intern")
        .sort((a, b) =>
          (b.internCode ?? "").localeCompare(a.internCode ?? "")
        ),
    [db.users]
  );

  const [internId, setInternId] = useState(interns[0]?.id ?? "int-026");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);

  const intern = interns.find((u) => u.id === internId);
  const ip = db.internships.find((i) => i.internId === internId);
  const mentor = db.users.find((u) => u.id === ip?.mentorId);
  const unit = db.units.find((u) => u.id === intern?.unitId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Pendaftaran wajah
        </h1>
        <p className="mt-1 text-[14px] text-text-secondary">
          Tahap lanjutan P2 · Simulasi tanpa akses kamera atau penyimpanan biometrik.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Identitas peserta */}
        <div className="xl:col-span-7 rounded-[14px] border border-border-default bg-white p-6 flex flex-col justify-between">
          <div className="space-y-5">
            <h2 className="text-[17px] font-bold text-brand-navy">
              Identitas peserta
            </h2>

            <div className="space-y-1.5">
              <Label>Peserta</Label>
              <Select value={internId} onValueChange={setInternId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {interns.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.fullName} / {u.internCode}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4 text-[14px] pt-1">
              <div>
                <p className="text-[12px] text-text-muted">Mentor</p>
                <p className="mt-0.5 font-semibold text-brand-navy">
                  {mentor?.fullName ?? "-"}
                </p>
              </div>
              <div>
                <p className="text-[12px] text-text-muted">Unit</p>
                <p className="mt-0.5 font-semibold text-brand-navy">
                  {unit?.name ?? "-"}
                </p>
              </div>
            </div>

            <div className="rounded-[10px] border border-[#f0d8a8] bg-status-warning-bg px-4 py-3.5 flex items-start gap-2.5">
              <TriangleAlert className="h-4 w-4 text-status-warning mt-0.5 shrink-0" />
              <div className="text-[13px] leading-[19px]">
                <p className="font-semibold text-status-warning">
                  Sebelum pengambilan gambar
                </p>
                <p className="text-[#6d4512]">
                  Pastikan identitas peserta dan jelaskan penggunaan data wajah. Lanjutkan hanya setelah prosedur privasi perusahaan dipenuhi.
                </p>
              </div>
            </div>

            <p className="text-[13px] leading-[20px] text-text-secondary">
              Pendaftaran wajah bersifat opsional dalam prototipe ini. Presensi tetap tersedia melalui foto langsung dan lokasi (tahap P0).
            </p>
          </div>

          <div className="mt-8">
            <Button onClick={() => setPreviewOpen(true)}>
              <ScanFace className="h-4 w-4" />
              Mulai simulasi
            </Button>
          </div>
        </div>

        {/* Pratinjau kamera (simulasi non-aktif) */}
        <div className="xl:col-span-5 rounded-[14px] border border-border-default bg-white p-6 flex flex-col">
          <h2 className="text-[17px] font-bold text-brand-navy mb-4">
            Pratinjau kamera
          </h2>
          <div className="flex flex-1 min-h-[280px] flex-col items-center justify-center rounded-[12px] border border-border-default bg-surface-subtle text-center px-6">
            <ScanFace className="h-12 w-12 text-text-subtle stroke-[1.5]" />
            <p className="mt-3 text-[14px] font-medium text-text-secondary">
              Kamera tidak aktif
            </p>
          </div>
          <p className="mt-3 text-center text-[12px] text-text-muted">
            Perangkat admin · Simulasi
          </p>
        </div>
      </div>

      {/* Modal Simulasi Pendaftaran Wajah (F14) */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Simulasi pendaftaran wajah</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-7 flex flex-col items-center text-center">
            <div className="h-[210px] w-[190px] rounded-[12px] bg-[#ebe2d3] flex items-end justify-center overflow-hidden border border-border-default">
              {/* Ilustrasi siluet netral non-biometrik */}
              <svg viewBox="0 0 180 210" className="h-full w-full" aria-hidden="true">
                <rect width="180" height="210" fill="#e6decf" />
                <ellipse cx="90" cy="78" rx="46" ry="52" fill="#e4c58c" />
                <path d="M40 210 C40 155, 62 140, 90 140 C118 140, 140 155, 140 210 Z" fill="#f7f5f0" />
                <path d="M76 132 L90 154 L104 132" fill="#edd8c4" />
                <ellipse cx="90" cy="84" rx="28" ry="34" fill="#ecd2ba" />
              </svg>
            </div>
            <p className="mt-4 text-[15px] font-bold text-brand-navy">
              {intern?.fullName} · {intern?.internCode}
            </p>
            <p className="mt-1 text-[12px] text-text-muted">
              Ilustrasi peserta untuk demonstrasi
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewOpen(false)}>
              Batal
            </Button>
            <Button
              onClick={() => {
                setPreviewOpen(false);
                setDoneOpen(true);
                toast.success("Simulasi pendaftaran wajah selesai.");
              }}
            >
              Konfirmasi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={doneOpen} onOpenChange={setDoneOpen}>
        <DialogContent className="max-w-[440px]">
          <div className="px-8 py-9 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-success-bg text-status-success">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-[19px] font-bold text-brand-navy">
              Simulasi selesai
            </h3>
            <p className="mt-1.5 text-[14px] text-text-secondary">
              Tidak ada data wajah atau templat biometrik yang disimpan pada tahap P0.
            </p>
            <Button className="mt-6" onClick={() => setDoneOpen(false)}>
              Kembali
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

