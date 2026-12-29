"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  FileText,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAppStore } from "@/components/providers/app-store-provider";
import { formatTanggalPanjang } from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { RequestStatusBadge } from "@/components/shared/status-badge";
import { DecisionModal } from "@/components/mentor/decision-modal";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function MentorLeaveDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { db, decideLeaveRequest, getSignedEvidenceUrl } = useAppStore();

  const [docOpen, setDocOpen] = useState(false);
  const [signedDocUrl, setSignedDocUrl] = useState<string | null>(null);
  const [signedDocMime, setSignedDocMime] = useState<string | null>(null);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [decisionType, setDecisionType] = useState<
    "approved" | "rejected" | null
  >(null);

  const leave = db.leaveRequests.find((l) => l.id === params.id);
  if (!leave) {
    return (
      <div className="space-y-4">
        <Link
          href="/mentor/leaves"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-action-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke daftar
        </Link>
        <div className="rounded-[14px] border border-border-default bg-white p-10 text-center text-[14px] text-text-muted">
          Pengajuan izin/sakit tidak ditemukan.
        </div>
      </div>
    );
  }

  const intern = db.users.find((u) => u.id === leave.internId);
  const unit = db.units.find((u) => u.id === intern?.unitId);
  const day = db.attendanceDays.find(
    (d) => d.internId === leave.internId && d.date === leave.startDate
  );

  const handleOpenDoc = async () => {
    setDocOpen(true);
    setSignedDocUrl(null);
    setSignedDocMime(leave.attachmentMimeType ?? null);
    setDocError(null);
    if (!leave.attachmentEvidenceId) {
      setDocError("Berkas lampiran tidak tersedia pada pengajuan ini.");
      return;
    }
    setLoadingDoc(true);
    const res = await getSignedEvidenceUrl(leave.attachmentEvidenceId);
    setLoadingDoc(false);
    if (!res.ok || !res.data?.signedUrl) {
      setDocError(res.ok ? "URL lampiran tidak tersedia." : res.message);
      return;
    }
    setSignedDocUrl(res.data.signedUrl);
    if (res.data.mimeType) setSignedDocMime(res.data.mimeType);
  };

  const handleDecision = async (
    decision: "approved" | "rejected",
    reason: string
  ) => {
    const res = await decideLeaveRequest({
      leaveId: leave.id,
      decision,
      reason,
    });
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    toast.success(
      decision === "approved"
        ? "Pengajuan izin/sakit disetujui."
        : "Pengajuan izin/sakit ditolak."
    );
    router.push("/mentor/leaves");
    return true;
  };

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/mentor/leaves"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-action-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke daftar
        </Link>
        <h1 className="mt-2 text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Tinjau pengajuan {leave.leaveType}
        </h1>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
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
            <RequestStatusBadge status={leave.status} />
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-5 text-[14px]">
            <div>
              <p className="text-[12px] text-text-muted">Tanggal</p>
              <p className="mt-0.5 font-semibold text-brand-navy">
                {formatTanggalPanjang(leave.startDate)}
              </p>
            </div>
            <div>
              <p className="text-[12px] text-text-muted">Lokasi tugas</p>
              <p className="mt-0.5 font-semibold text-brand-navy">
                Kantor Pusat
              </p>
            </div>
            <div>
              <p className="text-[12px] text-text-muted">Jenis</p>
              <p className="mt-0.5 font-semibold text-brand-navy">
                {leave.durationLabel}
              </p>
            </div>
            <div>
              <p className="text-[12px] text-text-muted">Waktu pengajuan</p>
              <p className="mt-0.5 font-semibold text-brand-navy tabular-nums">
                {leave.submittedAtWib} WIB
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-border-default space-y-2.5">
            <h2 className="text-[15px] font-bold text-brand-navy">
              Alasan peserta
            </h2>
            <p className="text-[14px] leading-[22px] text-text-secondary">
              {leave.reason}
            </p>
          </div>

          {!leave.hasConflict && (
            <div className="rounded-[10px] border border-[#b8e6d5] bg-status-success-bg px-4 py-3.5 flex items-start gap-2.5">
              <CheckCircle2 className="h-[18px] w-[18px] text-status-success mt-0.5 shrink-0" />
              <div className="text-[13px] leading-[19px]">
                <p className="font-semibold text-status-success">
                  Tidak ada konflik presensi
                </p>
                <p className="text-[#1a5c4b]">
                  Belum ada presensi masuk atau izin lain pada tanggal ini.
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleOpenDoc}
            className="w-full flex items-center justify-between gap-3 rounded-[10px] border border-border-default px-4 py-3.5 hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5 text-[14px] font-medium text-brand-navy">
              <FileText className="h-[18px] w-[18px] text-action-blue" />
              {leave.attachmentName}
            </span>
            <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-action-blue">
              Lihat surat
              <ChevronRight className="h-4 w-4 text-text-subtle" />
            </span>
          </button>
        </div>

        {/* Kolom kanan */}
        <div className="xl:col-span-4 rounded-[14px] border border-border-default bg-white p-6 space-y-5">
          <div>
            <h2 className="text-[16px] font-bold text-brand-navy">
              Keputusan mentor
            </h2>
            <p className="mt-1.5 text-[13px] leading-[19px] text-text-secondary">
              Tinjau bukti dan pilih keputusan. Alasan wajib diisi dan akan terlihat oleh peserta.
            </p>
          </div>

          {leave.status === "pending" ? (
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
                Sudah diputus oleh {leave.decisionByName}
              </p>
              <p className="text-text-secondary">{leave.decisionReason}</p>
              <p className="text-[11px] text-text-muted">{leave.decisionAtWib}</p>
            </div>
          )}

          <div className="border-t border-border-default pt-5 space-y-3">
            <h3 className="text-[14px] font-bold text-brand-navy">
              Catatan hari ini
            </h3>
            <dl className="space-y-2.5 text-[13px]">
              <div className="flex items-center justify-between">
                <dt className="text-text-muted">Masuk</dt>
                <dd className="font-semibold text-brand-navy">
                  {day?.effectiveInTime ?? "Belum tercatat"}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-text-muted">Pulang</dt>
                <dd className="font-semibold text-brand-navy">
                  {day?.effectiveOutTime ?? "Belum tercatat"}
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
      </div>

      {/* Modal Bukti Izin Sakit (Signed URL privat, tercatat di audit_logs) */}
      <Dialog open={docOpen} onOpenChange={setDocOpen}>
        <DialogContent className="max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Lampiran {leave.leaveType}</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-5 space-y-4">
            {loadingDoc ? (
              <div className="flex h-[240px] items-center justify-center rounded-[12px] border border-border-default bg-surface-subtle text-[13px] text-text-muted">
                Memuat lampiran privat...
              </div>
            ) : signedDocUrl ? (
              <div className="space-y-3">
                {signedDocMime?.startsWith("image/") ? (
                  <div className="rounded-[12px] border border-border-default bg-surface-subtle overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={signedDocUrl}
                      alt={leave.attachmentName}
                      className="max-h-[380px] w-full object-contain bg-black/5"
                    />
                  </div>
                ) : (
                  <iframe
                    src={signedDocUrl}
                    title={leave.attachmentName}
                    className="h-[360px] w-full rounded-[12px] border border-border-default bg-surface-subtle"
                  />
                )}
                <div className="flex items-center justify-between text-[12px] text-text-secondary">
                  <span className="truncate font-medium">{leave.attachmentName}</span>
                  <a
                    href={signedDocUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-action-blue hover:underline shrink-0"
                  >
                    Buka di tab baru
                  </a>
                </div>
              </div>
            ) : (
              <div className="flex h-[160px] items-center justify-center rounded-[12px] border border-border-default bg-status-danger-bg px-4 text-[13px] text-[#c93b2f]">
                {docError ?? "Lampiran tidak dapat dimuat."}
              </div>
            )}
            <p className="text-center text-[12px] text-text-muted">
              Akses lampiran Private Storage (berlaku 60 detik) tercatat dalam log audit.
            </p>
          </div>
          <DialogFooter>
            <Button onClick={() => setDocOpen(false)}>Tutup lampiran</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DecisionModal
        open={Boolean(decisionType)}
        onOpenChange={(v) => !v && setDecisionType(null)}
        decision={decisionType}
        internName={intern?.fullName ?? "-"}
        internId={intern?.id}
        subtitle={`${leave.leaveTypeLabel} / ${formatTanggalPanjang(leave.startDate)}`}
        defaultApproveNote="Surat keterangan sudah diperiksa dan sesuai. Semoga lekas sembuh."
        defaultRejectNote="Lampiran tidak terbaca dengan jelas. Mohon unggah ulang dokumen yang valid."
        impactNote="Menyetujui izin/sakit tidak akan membuat jam masuk atau jam pulang fiktif (sesuai FR-27)."
        onConfirm={handleDecision}
      />
    </div>
  );
}

