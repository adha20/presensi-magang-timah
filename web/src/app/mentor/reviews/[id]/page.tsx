"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  BookOpenText,
  Check,
  CheckCircle2,
  Eye,
  Image as ImageIcon,
  Loader2,
  X,
} from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import {
  formatJamTitik,
  formatReviewReasonCategory,
  formatTanggalPanjang,
} from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { RequestStatusBadge } from "@/components/shared/status-badge";
import { RadiusMapIllustration } from "@/components/shared/radius-map-illustration";
import { DecisionModal } from "@/components/mentor/decision-modal";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function MentorReviewDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { db, decideReviewRequest, getSignedEvidenceUrl } = useAppStore();

  const [photoOpen, setPhotoOpen] = useState(false);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceUrl, setEvidenceUrl] = useState<string | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [decisionType, setDecisionType] = useState<
    "approved" | "rejected" | null
  >(null);
  const [resultDialog, setResultDialog] = useState<{
    variant: "success" | "error";
    title: string;
    description: string;
    redirectOnClose?: boolean;
  } | null>(null);

  const req = db.reviewRequests.find((r) => r.id === params.id);
  if (!req) {
    return (
      <div className="space-y-4">
        <Link
          href="/mentor/reviews"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-action-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke daftar
        </Link>
        <div className="rounded-[14px] border border-border-default bg-white p-10 text-center text-[14px] text-text-muted">
          Pengajuan tidak ditemukan atau tidak berada dalam cakupan bimbingan Anda.
        </div>
      </div>
    );
  }

  const intern = db.users.find((u) => u.id === req.internId);
  const unit = db.units.find((u) => u.id === intern?.unitId);
  const day = db.attendanceDays.find((d) => d.id === req.attendanceDayId);
  const journal = day
    ? db.dailyLogs.find((l) => l.attendanceDayId === day.id)
    : undefined;

  const handleOpenPhoto = async () => {
    setPhotoOpen(true);
    setEvidenceUrl(null);
    setEvidenceError(null);
    if (!req.evidenceId) {
      setEvidenceError("Referensi foto bukti tidak tersedia pada pengajuan ini.");
      return;
    }
    setEvidenceLoading(true);
    try {
      const res = await getSignedEvidenceUrl(req.evidenceId);
      if (!res.ok || !res.data?.signedUrl) {
        setEvidenceError(
          !res.ok ? res.message : "Gagal memuat foto bukti dari server."
        );
        return;
      }
      setEvidenceUrl(res.data.signedUrl);
    } finally {
      setEvidenceLoading(false);
    }
  };

  const handleDecision = async (decision: "approved" | "rejected", reason: string) => {
    const res = await decideReviewRequest({
      requestId: req.id,
      decision,
      reason,
    });
    if (!res.ok) {
      setResultDialog({
        variant: "error",
        title: "Gagal menyimpan keputusan",
        description: res.message,
      });
      return;
    }
    setResultDialog({
      variant: "success",
      title: decision === "approved" ? "Pengajuan disetujui" : "Pengajuan ditolak",
      description:
        decision === "approved"
          ? `Pengajuan ${req.typeLabel.toLowerCase()} dari ${intern?.fullName ?? "peserta"} telah disetujui.`
          : `Pengajuan ${req.typeLabel.toLowerCase()} dari ${intern?.fullName ?? "peserta"} telah ditolak.`,
      redirectOnClose: true,
    });
  };

  const handleCloseResultDialog = () => {
    const shouldRedirect = resultDialog?.redirectOnClose;
    setResultDialog(null);
    if (shouldRedirect) {
      router.push("/mentor/reviews");
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/mentor/reviews"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-action-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke daftar
        </Link>
        <h1 className="mt-2 text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Detail Tinjauan
        </h1>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Kolom kiri: detail + ilustrasi lokasi + bukti foto */}
        <div className="xl:col-span-8 rounded-[14px] border border-border-default bg-white p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-border-default">
            <div className="flex items-center gap-3.5">
              <UserAvatar
                name={intern?.fullName ?? "-"}
                seed={intern?.id}
                size="lg"
              />
              <div>
                <p className="text-[16px] font-bold text-brand-navy">
                  {intern?.fullName ?? "-"}
                </p>
                <p className="text-[13px] text-text-muted">
                  {intern?.internCode} · {unit?.name ?? "Non-ERP"}
                </p>
              </div>
            </div>
            <RequestStatusBadge status={req.status} />
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-5 text-[14px]">
            <div>
              <p className="text-[12px] text-text-muted">Tanggal</p>
              <p className="mt-0.5 font-semibold text-brand-navy">
                {formatTanggalPanjang(req.date)}
              </p>
            </div>
            <div>
              <p className="text-[12px] text-text-muted">Lokasi tugas</p>
              <p className="mt-0.5 font-semibold text-brand-navy">
                {req.locationName}
              </p>
            </div>
            <div>
              <p className="text-[12px] text-text-muted">
                {req.type === "koreksi_masuk"
                  ? "Jam masuk usulan"
                  : "Jam pulang"}
              </p>
              <p className="mt-0.5 font-semibold text-brand-navy tabular-nums">
                {req.type === "koreksi_masuk"
                  ? `${formatJamTitik(req.proposedTime)} WIB (sebelumnya ${formatJamTitik(req.originalTime)})`
                  : `${req.submittedAtWib} WIB`}
              </p>
            </div>
            <div>
              <p className="text-[12px] text-text-muted">
                {req.gpsAccuracyMeters ? "Akurasi GPS" : "Kategori alasan"}
              </p>
              <p className="mt-0.5 font-semibold text-brand-navy tabular-nums">
                {req.gpsAccuracyMeters
                  ? `± ${req.gpsAccuracyMeters} meter`
                  : formatReviewReasonCategory(req.reasonCategory)}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-border-default space-y-3">
            <h2 className="text-[15px] font-bold text-brand-navy">
              {req.reasonCategory === "face_verification" ||
              req.reasonCategory === "camera_unavailable"
                ? "Keterangan & lokasi presensi"
                : "Lokasi saat presensi"}
            </h2>
            <p className="text-[13px] text-text-secondary">
              {req.reasonNote}
            </p>
            <RadiusMapIllustration
              radiusMeters={req.radiusMeters}
              lat={
                req.lat ??
                db.locations.find((l) => l.name === req.locationName)?.lat
              }
              lng={
                req.lng ??
                db.locations.find((l) => l.name === req.locationName)?.lng
              }
              label={`Radius ${req.radiusMeters} m`}
              showEdgeMarker={req.type === "gps_meragukan"}
              heightClass="h-[220px]"
            />
          </div>

          {req.hasEvidencePhoto && (
            <button
              type="button"
              onClick={handleOpenPhoto}
              className="w-full flex items-center justify-between gap-3 rounded-[10px] border border-border-default px-4 py-3.5 hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5 text-[14px] font-medium text-brand-navy">
                <ImageIcon className="h-[18px] w-[18px] text-action-blue" />
                {req.evidenceLabel ?? "Foto presensi"}
              </span>
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-action-blue">
                Lihat foto
                <Eye className="h-4 w-4 text-action-blue" />
              </span>
            </button>
          )}
        </div>

        {/* Kolom kanan: Keputusan mentor + Catatan hari ini */}
        <div className="xl:col-span-4 space-y-4">
          <div className="rounded-[14px] border border-border-default bg-white p-6 space-y-5">
            <div>
              <h2 className="text-[16px] font-bold text-brand-navy">
                Keputusan mentor
              </h2>
              <p className="mt-1.5 text-[13px] leading-[19px] text-text-secondary">
                Tinjau bukti dan pilih keputusan. Alasan wajib diisi dan akan terlihat oleh peserta.
              </p>
            </div>

            {req.status === "pending" ? (
              <div className="space-y-2.5">
                <Button
                  className="w-full h-[44px]"
                  onClick={() => setDecisionType("approved")}
                >
                  <Check className="h-4 w-4" />
                  Setujui
                </Button>
                <Button
                  variant="destructiveOutline"
                  className="w-full h-[44px]"
                  onClick={() => setDecisionType("rejected")}
                >
                  <X className="h-4 w-4" />
                  Tolak
                </Button>
              </div>
            ) : (
              <div className="rounded-[10px] bg-surface-subtle p-4 text-[13px] space-y-1">
                <p className="font-semibold text-brand-navy">
                  Sudah diputus oleh {req.decisionByName}
                </p>
                <p className="text-text-secondary">{req.decisionReason}</p>
                <p className="text-[11px] text-text-muted">{req.decisionAtWib}</p>
              </div>
            )}

            <div className="border-t border-border-default pt-5 space-y-3">
              <h3 className="text-[14px] font-bold text-brand-navy">
                Catatan hari ini
              </h3>
              <dl className="space-y-2.5 text-[13px]">
                <div className="flex items-center justify-between">
                  <dt className="text-text-muted">Masuk</dt>
                  <dd className="font-semibold text-brand-navy tabular-nums">
                    {day?.effectiveInTime
                      ? `${formatJamTitik(day.effectiveInTime)} WIB`
                      : "Belum tercatat"}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-text-muted">Pulang</dt>
                  <dd className="font-semibold text-brand-navy">
                    {day?.outStatus === "menunggu_tinjauan"
                      ? "Perlu tinjauan"
                      : day?.effectiveOutTime
                      ? `${formatJamTitik(day.effectiveOutTime)} WIB`
                      : "Belum tercatat"}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-text-muted">Jurnal</dt>
                  <dd className="font-semibold text-brand-navy">
                    {day?.hasJournal ? "Sudah dikirim" : "Belum diisi"}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {journal && (
            <Button variant="outline" className="w-full" asChild>
              <Link href={`/mentor/journals/${journal.id}`}>
                <BookOpenText className="h-4 w-4" />
                Lihat jurnal peserta
              </Link>
            </Button>
          )}
        </div>
      </div>

      {/* Modal Bukti Presensi (Signed URL Privat Supabase) */}
      <Dialog
        open={photoOpen}
        onOpenChange={(open) => {
          setPhotoOpen(open);
          if (!open) {
            setEvidenceUrl(null);
            setEvidenceError(null);
          }
        }}
      >
        <DialogContent className="max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Bukti presensi</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-6 flex flex-col items-center text-center">
            {evidenceLoading ? (
              <div className="flex h-[260px] w-full flex-col items-center justify-center gap-2.5 rounded-[12px] border border-border-default bg-surface-subtle text-[13px] text-text-secondary">
                <Loader2 className="h-6 w-6 animate-spin text-action-blue" />
                <span>Memuat foto bukti privat...</span>
              </div>
            ) : evidenceUrl ? (
              <div className="w-full overflow-hidden rounded-[12px] border border-border-default bg-surface-subtle">
                <img
                  src={evidenceUrl}
                  alt={`Foto presensi ${intern?.fullName ?? "peserta"}`}
                  className="max-h-[420px] w-full object-contain bg-[#0f172a]"
                  onError={() => {
                    setEvidenceUrl(null);
                    setEvidenceError(
                      "Foto tidak dapat dimuat atau tautan sementara telah kedaluwarsa. Tutup lalu buka ulang untuk memuat tautan baru."
                    );
                  }}
                />
              </div>
            ) : (
              <div className="flex h-[220px] w-full flex-col items-center justify-center gap-2 rounded-[12px] border border-border-default bg-surface-subtle px-5 text-[13px] text-text-secondary">
                <ImageIcon className="h-7 w-7 text-text-subtle" />
                <p className="font-medium text-[#c93b2f]">
                  {evidenceError ?? "Foto bukti tidak tersedia."}
                </p>
              </div>
            )}
            <p className="mt-4 text-[15px] font-bold text-brand-navy">
              {intern?.fullName} &nbsp;·&nbsp; {req.submittedAtWib} WIB
            </p>
            <p className="mt-1 text-[12px] text-text-muted">
              Foto bukti privat (tautan sementara). Akses dicatat dalam log audit.
            </p>
            <Button className="mt-5" onClick={() => setPhotoOpen(false)}>
              Kembali ke tinjauan
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <DecisionModal
        open={Boolean(decisionType)}
        onOpenChange={(v) => !v && setDecisionType(null)}
        decision={decisionType}
        internName={intern?.fullName ?? "-"}
        internId={intern?.id}
        subtitle={`${req.typeLabel} / ${formatTanggalPanjang(req.date)}`}
        defaultApproveNote="Kegiatan lapangan dan bukti presensi sesuai dengan penugasan."
        defaultRejectNote="Lokasi kepulangan belum dapat dikonfirmasi. Mohon ajukan koreksi ulang dengan alasan yang jelas."
        impactNote={
          req.type === "koreksi_masuk"
            ? `Jam masuk efektif akan diperbarui menjadi ${formatJamTitik(req.proposedTime)} WIB jika disetujui.`
            : `Jam pulang ${req.submittedAtWib} WIB akan disahkan jika disetujui.`
        }
        onConfirm={handleDecision}
      />

      {/* Modal Pop-up Hasil Keputusan (Tengah) */}
      <Dialog
        open={Boolean(resultDialog)}
        onOpenChange={(v) => {
          if (!v) handleCloseResultDialog();
        }}
      >
        <DialogContent className="max-w-[440px]">
          {resultDialog && (
            <div className="px-8 py-9 text-center">
              <div
                className={
                  resultDialog.variant === "success"
                    ? "mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-success-bg text-status-success"
                    : "mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-danger-bg text-[#c93b2f]"
                }
              >
                {resultDialog.variant === "success" ? (
                  <CheckCircle2 className="h-7 w-7" />
                ) : (
                  <AlertCircle className="h-7 w-7" />
                )}
              </div>
              <DialogTitle className="mt-4 text-[19px] font-bold text-brand-navy">
                {resultDialog.title}
              </DialogTitle>
              <p className="mt-1.5 text-[14px] leading-[21px] text-text-secondary">
                {resultDialog.description}
              </p>
              <Button
                className="mt-6 min-w-[150px]"
                onClick={handleCloseResultDialog}
              >
                {resultDialog.redirectOnClose ? "Kembali ke daftar" : "Tutup"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

