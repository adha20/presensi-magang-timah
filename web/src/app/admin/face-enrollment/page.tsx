"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ScanFace, TriangleAlert, Upload } from "lucide-react";
import { toast } from "sonner";
import { useAppStore } from "@/components/providers/app-store-provider";
import { apiFormRequest, apiRequest, ApiClientError } from "@/lib/web-api-adapter";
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

interface FaceEnrollmentRecord {
  id: string;
  intern_id: string;
  provider: "fastapi_facepp" | "facepp" | "simulation";
  quality_score: number | null;
  status: "active" | "revoked";
  consent_recorded: boolean;
  enrolled_at: string;
  updated_at: string;
  intern?: {
    id: string;
    full_name: string;
    intern_code: string | null;
  } | null;
}

interface FaceCapabilities {
  enabled: boolean;
  fastApiConfigured: boolean;
  faceppConfigured: boolean;
  matchThreshold: number;
}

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

  const [internId, setInternId] = useState("");
  const [consentRecorded, setConsentRecorded] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [enrollments, setEnrollments] = useState<FaceEnrollmentRecord[]>([]);
  const [capabilities, setCapabilities] = useState<FaceCapabilities | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!internId && interns.length > 0) {
      setInternId(interns[0].id);
    }
  }, [internId, interns]);

  useEffect(() => {
    if (!selectedFile) {
      setPhotoPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPhotoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const loadEnrollments = useCallback(async () => {
    try {
      const res = await apiRequest<{
        items: FaceEnrollmentRecord[];
        capabilities: FaceCapabilities;
        migrationPending?: boolean;
      }>("/api/v1/admin/face-enrollment");
      setEnrollments(res.items ?? []);
      setCapabilities(res.capabilities ?? null);
      setMigrationPending(Boolean(res.migrationPending));
    } catch {
      // Abaikan jika sesi belum siap
    }
  }, []);

  useEffect(() => {
    void loadEnrollments();
  }, [loadEnrollments]);

  const intern = interns.find((u) => u.id === internId);
  const ip = db.internships.find((i) => i.internId === internId);
  const mentor = db.users.find((u) => u.id === ip?.mentorId);
  const unit = db.units.find((u) => u.id === intern?.unitId);
  const currentEnrollment = enrollments.find((e) => e.intern_id === internId);

  const handleOpenConfirm = () => {
    if (!internId) {
      toast.error("Pilih peserta magang terlebih dahulu.");
      return;
    }
    if (!consentRecorded) {
      toast.error("Konfirmasi persetujuan privasi peserta wajib dicentang terlebih dahulu.");
      return;
    }
    setPreviewOpen(true);
  };

  const handleSubmitEnrollment = async () => {
    if (!internId || !consentRecorded) return;
    setSubmitting(true);
    try {
      let res: { enrollment: FaceEnrollmentRecord; message: string };
      if (selectedFile) {
        const form = new FormData();
        form.append("internId", internId);
        form.append("consentRecorded", "true");
        form.append("photo", selectedFile);
        res = await apiFormRequest<{ enrollment: FaceEnrollmentRecord; message: string }>(
          "/api/v1/admin/face-enrollment",
          form,
          "POST"
        );
      } else {
        res = await apiRequest<{ enrollment: FaceEnrollmentRecord; message: string }>(
          "/api/v1/admin/face-enrollment",
          {
            method: "POST",
            body: { internId, consentRecorded: true },
          }
        );
      }

      setPreviewOpen(false);
      setDoneMessage(res.message || "Pendaftaran wajah peserta berhasil dicatat.");
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast.success("Data pendaftaran wajah tersimpan.");
      await loadEnrollments();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : (err as Error).message;
      toast.error(msg || "Gagal menyimpan pendaftaran wajah.");
    } finally {
      setSubmitting(false);
    }
  };

  const providerLabel = capabilities?.fastApiConfigured
    ? "FastAPI + Face++ aktif"
    : capabilities?.faceppConfigured
    ? "Face++ REST API aktif"
    : "Mode simulasi aman (tanpa kunci Face++)";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
            Pendaftaran wajah
          </h1>
          <p className="mt-1 text-[14px] text-text-secondary">
            Tahap lanjutan P2 · Mendukung ekstraksi Face++ via FastAPI atau mode simulasi aman sebelum aktivasi biometrik penuh.
          </p>
        </div>
        {capabilities && (
          <div className="rounded-full border border-border-default bg-white px-3.5 py-1.5 text-[12px] font-semibold text-brand-navy">
            {capabilities.enabled ? "Verifikasi P2 Aktif" : "Verifikasi P2 Nonaktif"} · {providerLabel}
          </div>
        )}
      </div>

      {migrationPending && (
        <div className="rounded-[10px] border border-[#f0d8a8] bg-status-warning-bg px-4 py-3 text-[13px] text-[#6d4512]">
          Tabel <span className="font-semibold">face_enrollments</span> belum dibuat di Supabase. Jalankan{" "}
          <span className="font-semibold">supabase/migrations/004_p1_p2_full.sql</span> di SQL Editor Supabase untuk menyimpan pendaftaran P2.
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Identitas peserta */}
        <div className="xl:col-span-7 rounded-[14px] border border-border-default bg-white p-6 flex flex-col justify-between">
          <div className="space-y-5">
            <h2 className="text-[17px] font-bold text-brand-navy">
              Identitas & berkas peserta
            </h2>

            <div className="space-y-1.5">
              <Label>Peserta</Label>
              <Select value={internId} onValueChange={setInternId}>
                <SelectTrigger>
                  <SelectValue placeholder="Pilih peserta magang..." />
                </SelectTrigger>
                <SelectContent>
                  {interns.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.fullName} / {u.internCode ?? "-"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-3 gap-4 text-[14px] pt-1">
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
              <div>
                <p className="text-[12px] text-text-muted">Status saat ini</p>
                <p className="mt-0.5 font-semibold text-brand-navy">
                  {currentEnrollment
                    ? `${currentEnrollment.status === "active" ? "Terdaftar" : "Dicabut"} (${currentEnrollment.provider})`
                    : "Belum terdaftar"}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="face-photo-input">Foto wajah JPEG (opsional — kosongkan untuk mode simulasi)</Label>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  id="face-photo-input"
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,.jpg,.jpeg"
                  className="block w-full max-w-sm text-[13px] text-text-secondary file:mr-3 file:rounded-[8px] file:border file:border-border-default file:bg-surface-subtle file:px-3 file:py-1.5 file:text-[13px] file:font-semibold file:text-brand-navy hover:file:bg-highlight"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    setSelectedFile(file);
                  }}
                />
                {selectedFile && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setSelectedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                  >
                    Hapus foto
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-[10px] border border-[#f0d8a8] bg-status-warning-bg px-4 py-3.5 flex items-start gap-2.5">
              <TriangleAlert className="h-4 w-4 text-status-warning mt-0.5 shrink-0" />
              <div className="text-[13px] leading-[19px]">
                <p className="font-semibold text-status-warning">
                  Kepatuhan Privasi & UU PDP (Pasal 4, 20, 34)
                </p>
                <p className="text-[#6d4512]">
                  Pastikan identitas peserta diverifikasi dan dasar pemrosesan data biometrik dijelaskan sebelum mendaftarkan templat wajah.
                </p>
              </div>
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer select-none text-[13px] text-text-primary">
              <input
                type="checkbox"
                checked={consentRecorded}
                onChange={(e) => setConsentRecorded(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-border-default accent-brand-navy"
              />
              <span>
                Saya memastikan peserta telah menerima penjelasan penggunaan data wajah dan menyetujui pendaftaran awal.
              </span>
            </label>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <Button onClick={handleOpenConfirm} disabled={!internId || submitting}>
              {selectedFile ? <Upload className="h-4 w-4" /> : <ScanFace className="h-4 w-4" />}
              {selectedFile ? "Daftarkan foto wajah" : "Daftarkan mode simulasi"}
            </Button>
          </div>
        </div>

        {/* Pratinjau foto / simulasi */}
        <div className="xl:col-span-5 rounded-[14px] border border-border-default bg-white p-6 flex flex-col">
          <h2 className="text-[17px] font-bold text-brand-navy mb-4">
            Pratinjau foto pendaftaran
          </h2>
          <div className="flex flex-1 min-h-[280px] flex-col items-center justify-center rounded-[12px] border border-border-default bg-surface-subtle text-center px-6 overflow-hidden">
            {photoPreviewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoPreviewUrl}
                alt="Pratinjau pendaftaran wajah"
                className="max-h-[260px] w-auto rounded-[10px] object-contain"
              />
            ) : (
              <>
                <ScanFace className="h-12 w-12 text-text-subtle stroke-[1.5]" />
                <p className="mt-3 text-[14px] font-medium text-text-secondary">
                  Belum ada file foto dipilih
                </p>
                <p className="mt-1 text-[12px] text-text-muted">
                  Pilih foto JPEG untuk ekstraksi Face++ atau lanjutkan sebagai simulasi tanpa biometrik.
                </p>
              </>
            )}
          </div>
          <p className="mt-3 text-center text-[12px] text-text-muted">
            Perangkat admin · EXIF dibersihkan otomatis di server
          </p>
        </div>
      </div>

      {/* Modal Konfirmasi Pendaftaran Wajah */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Konfirmasi pendaftaran wajah</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-7 flex flex-col items-center text-center">
            <div className="h-[210px] w-[190px] rounded-[12px] bg-[#ebe2d3] flex items-end justify-center overflow-hidden border border-border-default">
              {photoPreviewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoPreviewUrl}
                  alt="Konfirmasi wajah"
                  className="h-full w-full object-cover"
                />
              ) : (
                <svg viewBox="0 0 180 210" className="h-full w-full" aria-hidden="true">
                  <rect width="180" height="210" fill="#e6decf" />
                  <ellipse cx="90" cy="78" rx="46" ry="52" fill="#e4c58c" />
                  <path d="M40 210 C40 155, 62 140, 90 140 C118 140, 140 155, 140 210 Z" fill="#f7f5f0" />
                  <path d="M76 132 L90 154 L104 132" fill="#edd8c4" />
                  <ellipse cx="90" cy="84" rx="28" ry="34" fill="#ecd2ba" />
                </svg>
              )}
            </div>
            <p className="mt-4 text-[15px] font-bold text-brand-navy">
              {intern?.fullName} · {intern?.internCode ?? "-"}
            </p>
            <p className="mt-1 text-[12px] text-text-muted">
              {selectedFile
                ? "Foto JPEG akan dibersihkan EXIF-nya dan diproses di server P2."
                : "Disimpan sebagai entri simulasi aman tanpa menyimpan templat biometrik nyata."}
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewOpen(false)} disabled={submitting}>
              Batal
            </Button>
            <Button onClick={handleSubmitEnrollment} disabled={submitting}>
              {submitting ? "Menyimpan..." : "Konfirmasi & simpan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={doneMessage !== null} onOpenChange={(o) => !o && setDoneMessage(null)}>
        <DialogContent className="max-w-[440px]">
          <div className="px-8 py-9 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-success-bg text-status-success">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-[19px] font-bold text-brand-navy">
              Pendaftaran wajah tersimpan
            </h3>
            <p className="mt-1.5 text-[14px] text-text-secondary">
              {doneMessage}
            </p>
            <Button className="mt-6" onClick={() => setDoneMessage(null)}>
              Kembali
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
