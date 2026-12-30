"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  RotateCcw,
  ScanFace,
  TriangleAlert,
} from "lucide-react";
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

function FaceEnrollmentInner() {
  const searchParams = useSearchParams();
  const requestedInternId = searchParams.get("internId") ?? "";
  const appliedRequestedInternRef = useRef<string>("");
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

  const [internId, setInternId] = useState(requestedInternId);
  const [consentRecorded, setConsentRecorded] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [migrationPending, setMigrationPending] = useState(false);
  const [enrollments, setEnrollments] = useState<FaceEnrollmentRecord[]>([]);
  const [capabilities, setCapabilities] = useState<FaceCapabilities | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {
        // Autoplay ditangani browser
      });
    }
  }, [cameraActive]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraError(
        "Browser tidak mendukung akses kamera. Gunakan browser modern melalui localhost atau HTTPS."
      );
      return;
    }

    stopCamera();
    setSelectedFile(null);
    setCameraStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280, min: 480 },
          height: { ideal: 720, min: 360 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
    } catch (err) {
      const domErr = err as DOMException;
      let msg = "Gagal mengakses kamera perangkat.";
      if (domErr?.name === "NotAllowedError" || domErr?.name === "PermissionDeniedError") {
        msg = "Izin kamera ditolak. Aktifkan izin kamera pada browser lalu coba lagi.";
      } else if (domErr?.name === "NotFoundError" || domErr?.name === "DevicesNotFoundError") {
        msg = "Kamera tidak ditemukan pada perangkat ini.";
      } else if (domErr?.name === "NotReadableError" || domErr?.name === "TrackStartError") {
        msg = "Kamera sedang digunakan oleh aplikasi lain.";
      }
      setCameraError(msg);
      toast.error(msg);
    } finally {
      setCameraStarting(false);
    }
  }, [stopCamera]);

  const capturePhoto = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      toast.error("Kamera belum siap. Tunggu sebentar lalu coba lagi.");
      return;
    }

    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    const minDim = Math.min(srcW, srcH);
    const scale = minDim < 320 ? 320 / minDim : 1;
    const targetW = Math.round(srcW * scale);
    const targetH = Math.round(srcH * scale);

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      toast.error("Gagal memproses gambar dari kamera.");
      return;
    }
    ctx.drawImage(video, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.9)
    );
    if (!blob) {
      toast.error("Gagal menghasilkan foto JPEG dari kamera.");
      return;
    }

    const file = new File([blob], `face-${Date.now()}.jpg`, {
      type: "image/jpeg",
    });
    setSelectedFile(file);
    setCameraError(null);
    stopCamera();
  }, [stopCamera]);

  useEffect(() => {
    if (
      requestedInternId &&
      appliedRequestedInternRef.current !== requestedInternId &&
      interns.some((u) => u.id === requestedInternId)
    ) {
      appliedRequestedInternRef.current = requestedInternId;
      setInternId(requestedInternId);
      return;
    }
    if (
      requestedInternId &&
      appliedRequestedInternRef.current !== requestedInternId
    ) {
      return;
    }
    if (!internId && interns.length > 0) {
      setInternId(interns[0].id);
    }
  }, [internId, interns, requestedInternId]);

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
    if (!selectedFile) {
      toast.error("Ambil foto wajah melalui kamera terlebih dahulu.");
      return;
    }
    if (!consentRecorded) {
      toast.error("Konfirmasi persetujuan privasi peserta wajib dicentang terlebih dahulu.");
      return;
    }
    setPreviewOpen(true);
  };

  const handleSubmitEnrollment = async () => {
    if (!internId || !consentRecorded || !selectedFile) return;
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("internId", internId);
      form.append("consentRecorded", "true");
      form.append("photo", selectedFile);
      const res = await apiFormRequest<{ enrollment: FaceEnrollmentRecord; message: string }>(
        "/api/v1/admin/face-enrollment",
        form,
        "POST"
      );

      setPreviewOpen(false);
      setDoneMessage(res.message || "Pendaftaran wajah peserta berhasil dicatat.");
      setSelectedFile(null);
      stopCamera();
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
            Tahap lanjutan P2 · Ambil foto wajah peserta langsung melalui kamera perangkat.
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
              <Select
                value={internId}
                onValueChange={(nextId) => {
                  setInternId(nextId);
                  setSelectedFile(null);
                  setCameraError(null);
                  stopCamera();
                }}
              >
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
            {selectedFile ? (
              <>
                <Button onClick={handleOpenConfirm} disabled={!internId || submitting}>
                  <ScanFace className="h-4 w-4" />
                  Simpan foto wajah
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void startCamera()}
                  disabled={submitting || cameraStarting}
                >
                  <RotateCcw className="h-4 w-4" />
                  Ambil ulang
                </Button>
              </>
            ) : cameraActive ? (
              <>
                <Button type="button" onClick={() => void capturePhoto()}>
                  <Camera className="h-4 w-4" />
                  Ambil foto
                </Button>
                <Button type="button" variant="outline" onClick={stopCamera}>
                  <CameraOff className="h-4 w-4" />
                  Tutup kamera
                </Button>
              </>
            ) : (
              <Button
                type="button"
                onClick={() => void startCamera()}
                disabled={!internId || cameraStarting}
              >
                {cameraStarting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                {cameraStarting ? "Membuka kamera..." : "Buka kamera"}
              </Button>
            )}
          </div>
        </div>

        {/* Pratinjau kamera / hasil foto */}
        <div className="xl:col-span-5 rounded-[14px] border border-border-default bg-white p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-[17px] font-bold text-brand-navy">
              Pratinjau foto pendaftaran
            </h2>
            {cameraActive && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-status-success-bg px-2.5 py-0.5 text-[11px] font-semibold text-status-success">
                <span className="h-1.5 w-1.5 rounded-full bg-status-success animate-pulse" />
                Kamera aktif
              </span>
            )}
          </div>
          <div className="relative flex flex-1 min-h-[300px] flex-col items-center justify-center rounded-[12px] border border-border-default bg-surface-subtle text-center overflow-hidden">
            {cameraActive ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full min-h-[300px] max-h-[340px] object-cover -scale-x-100"
                />
                <div
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  aria-hidden="true"
                >
                  <div className="h-[210px] w-[165px] rounded-full border-2 border-dashed border-white/85 shadow-[0_0_0_9999px_rgba(25,38,90,0.28)]" />
                </div>
              </>
            ) : photoPreviewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photoPreviewUrl}
                alt="Pratinjau pendaftaran wajah"
                className="h-full w-full min-h-[300px] max-h-[340px] object-cover -scale-x-100"
              />
            ) : (
              <div className="px-6 py-8 flex flex-col items-center">
                <Camera className="h-12 w-12 text-text-subtle stroke-[1.5]" />
                <p className="mt-3 text-[14px] font-medium text-text-secondary">
                  Kamera belum aktif
                </p>
                <p className="mt-1 text-[12px] text-text-muted">
                  Tekan Buka kamera untuk mengambil foto wajah peserta secara langsung.
                </p>
                {cameraError && (
                  <p className="mt-3 rounded-[8px] bg-status-danger-bg px-3 py-2 text-[12px] font-medium text-[#c93b2f]">
                    {cameraError}
                  </p>
                )}
              </div>
            )}
          </div>
          <p className="mt-3 text-center text-[12px] text-text-muted">
            {cameraActive
              ? "Posisikan wajah peserta di dalam bingkai oval, lalu tekan Ambil foto."
              : "Perangkat admin · EXIF dibersihkan otomatis di server"}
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
              {photoPreviewUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photoPreviewUrl}
                  alt="Konfirmasi wajah"
                  className="h-full w-full object-cover -scale-x-100"
                />
              )}
            </div>
            <p className="mt-4 text-[15px] font-bold text-brand-navy">
              {intern?.fullName} · {intern?.internCode ?? "-"}
            </p>
            <p className="mt-1 text-[12px] text-text-muted">
              Foto wajah JPEG akan dibersihkan EXIF-nya dan disimpan ke penyimpanan privat server.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewOpen(false)} disabled={submitting}>
              Batal
            </Button>
            <Button onClick={handleSubmitEnrollment} disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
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

export default function AdminFaceEnrollmentPage() {
  return (
    <Suspense
      fallback={
        <div className="text-[14px] text-text-muted">
          Memuat pendaftaran wajah...
        </div>
      }
    >
      <FaceEnrollmentInner />
    </Suspense>
  );
}
