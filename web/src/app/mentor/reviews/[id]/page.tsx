"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpenText,
  Check,
  ChevronRight,
  Image as ImageIcon,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAppStore } from "@/components/providers/app-store-provider";
import { formatJamTitik, formatTanggalPanjang } from "@/lib/utils";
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
  const [signedPhotoUrl, setSignedPhotoUrl] = useState<string | null>(null);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [decisionType, setDecisionType] = useState<
    "approved" | "rejected" | null
  >(null);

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
    setSignedPhotoUrl(null);
    setPhotoError(null);
    if (!req.evidenceId) {
      setPhotoError("Bukti foto tidak tersedia untuk kasus ini.");
      return;
    }
    setLoadingPhoto(true);
    const res = await getSignedEvidenceUrl(req.evidenceId);
    setLoadingPhoto(false);
    if (!res.ok || !res.data?.signedUrl) {
      setPhotoError(
        res.ok ? "URL foto tidak tersedia." : res.message
      );
      return;
    }
    setSignedPhotoUrl(res.data.signedUrl);
  };

  const handleDecision = async (
    decision: "approved" | "rejected",
    reason: string
  ) => {
    const res = await decideReviewRequest({
      requestId: req.id,
      decision,
      reason,
    });
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(
      decision === "approved"
        ? "Pengajuan berhasil disetujui."
        : "Pengajuan berhasil ditolak."
    );
    router.push("/mentor/reviews");
    return true;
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
                  : req.reasonCategory ?? "-"}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-border-default space-y-3">
            <h2 className="text-[15px] font-bold text-brand-navy">
              Lokasi saat presensi
            </h2>
            <p className="text-[13px] text-text-secondary">
              {req.reasonNote}
            </p>
            <RadiusMapIllustration
              radiusMeters={req.radiusMeters}
              label={`Ilustrasi · Radius ${req.radiusMeters} m`}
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
                <ChevronRight className="h-4 w-4 text-text-subtle" />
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

      {/* Modal Bukti Presensi (Signed URL privat, tercatat di audit_logs) */}
      <Dialog open={photoOpen} onOpenChange={setPhotoOpen}>
        <DialogContent className="max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Bukti presensi</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-7 flex flex-col items-center text-center">
            {loadingPhoto ? (
              <div className="flex h-[240px] w-[220px] items-center justify-center rounded-[12px] border border-border-default bg-surface-subtle text-[13px] text-text-muted">
                Memuat tautan foto privat...
              </div>
            ) : signedPhotoUrl ? (
              <div className="w-full max-w-[320px] rounded-[12px] border border-border-default bg-surface-subtle overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={signedPhotoUrl}
                  alt={`Bukti presensi ${intern?.fullName ?? ""}`}
                  className="max-h-[320px] w-full object-contain bg-black/5"
                />
              </div>
            ) : (
              <div className="flex h-[180px] w-full items-center justify-center rounded-[12px] border border-border-default bg-status-danger-bg px-4 text-[13px] text-[#c93b2f]">
                {photoError ?? "Bukti foto tidak dapat dimuat."}
              </div>
            )}
            <p className="mt-4 text-[15px] font-bold text-brand-navy">
              {intern?.fullName} &nbsp;·&nbsp; {req.submittedAtWib} WIB
            </p>
            <p className="mt-1 text-[12px] text-text-muted">
              Akses melalui Private Storage (berlaku 60 detik) dicatat dalam log audit.
            </p>
            <Button className="mt-6" onClick={() => setPhotoOpen(false)}>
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
    </div>
  );
}

