"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, FileWarning, History, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { useAppStore } from "@/components/providers/app-store-provider";
import { formatTanggalPanjang } from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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

export default function AdminMentorTransferPage() {
  const { db, transferMentor } = useAppStore();

  const interns = useMemo(
    () =>
      db.users
        .filter((u) => u.role === "intern")
        .sort((a, b) =>
          (b.internCode ?? "").localeCompare(a.internCode ?? "")
        ),
    [db.users]
  );
  const mentors = useMemo(
    () => db.users.filter((u) => u.role === "mentor"),
    [db.users]
  );

  const [internId, setInternId] = useState(interns[0]?.id ?? "");
  const selectedIp = db.internships.find((i) => i.internId === internId);
  const currentMentor = mentors.find((m) => m.id === selectedIp?.mentorId);

  const availableReplacements = mentors.filter(
    (m) => m.id !== selectedIp?.mentorId
  );

  const [newMentorId, setNewMentorId] = useState(
    availableReplacements[0]?.id ?? ""
  );

  React.useEffect(() => {
    if ((!internId || !interns.some((u) => u.id === internId)) && interns[0]) {
      setInternId(interns[0].id);
    }
  }, [interns, internId]);

  React.useEffect(() => {
    if (
      (!newMentorId || !availableReplacements.some((m) => m.id === newMentorId)) &&
      availableReplacements[0]
    ) {
      setNewMentorId(availableReplacements[0].id);
    }
  }, [availableReplacements, newMentorId]);
  const [effectiveDate, setEffectiveDate] = useState("2026-12-24");
  const [reason, setReason] = useState(
    "Penyesuaian pembimbing untuk tahap pengujian aplikasi."
  );

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [doneInfo, setDoneInfo] = useState<{
    movedCases: number;
    newMentorName: string;
  } | null>(null);

  const selectedIntern = interns.find((u) => u.id === internId);
  const newMentor = mentors.find((m) => m.id === newMentorId);

  const openCasesCount =
    db.reviewRequests.filter(
      (r) => r.internId === internId && r.status === "pending"
    ).length +
    db.leaveRequests.filter(
      (l) => l.internId === internId && l.status === "pending"
    ).length;

  const handleConfirm = async () => {
    setTransferring(true);
    try {
      const res = await transferMentor({
        internId,
        newMentorId,
        effectiveDate,
        reason,
      });
      if (!res.ok) {
        toast.error(res.message);
        setConfirmOpen(false);
        return;
      }
      setConfirmOpen(false);
      setDoneInfo({
        movedCases: res.data?.movedCases ?? openCasesCount,
        newMentorName: newMentor?.fullName ?? "-",
      });
    } finally {
      setTransferring(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Ganti mentor
        </h1>
        <p className="mt-1 text-[14px] text-text-secondary">
          Pindahkan tanggung jawab bimbingan beserta pengajuan yang belum selesai.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 rounded-[14px] border border-border-default bg-white p-6 space-y-5">
          <h2 className="text-[17px] font-bold text-brand-navy">Data bimbingan</h2>

          <div className="space-y-1.5">
            <Label>Peserta</Label>
            <Select
              value={internId}
              onValueChange={(val) => {
                setInternId(val);
                const ip = db.internships.find((i) => i.internId === val);
                const firstOther = mentors.find((m) => m.id !== ip?.mentorId);
                if (firstOther) setNewMentorId(firstOther.id);
              }}
            >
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Mentor saat ini</Label>
              <Input value={currentMentor?.fullName ?? "-"} disabled />
            </div>
            <div className="space-y-1.5">
              <Label>Mentor pengganti</Label>
              <Select value={newMentorId} onValueChange={setNewMentorId}>
                <SelectTrigger>
                  <SelectValue placeholder="Pilih mentor pengganti" />
                </SelectTrigger>
                <SelectContent>
                  {availableReplacements.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mt-date">Berlaku mulai</Label>
            <Input
              id="mt-date"
              type="date"
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mt-reason">Alasan penggantian</Label>
            <Textarea
              id="mt-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Tuliskan alasan penggantian pembimbing..."
            />
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-border-default pt-5">
            <Button variant="outline" asChild>
              <Link href="/admin/placements">Batal</Link>
            </Button>
            <Button
              onClick={() => {
                if (!reason.trim()) {
                  toast.error("Alasan penggantian wajib diisi.");
                  return;
                }
                setConfirmOpen(true);
              }}
            >
              Tinjau perubahan
            </Button>
          </div>
        </div>

        {/* Dampak pergantian */}
        <div className="xl:col-span-4 rounded-[14px] border border-border-default bg-white p-6 space-y-5">
          <h2 className="text-[16px] font-bold text-brand-navy">
            Dampak pergantian
          </h2>

          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-highlight text-action-blue">
                <FileWarning className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[14px] font-semibold text-brand-navy">
                  {openCasesCount} kasus terbuka
                </p>
                <p className="mt-0.5 text-[12px] leading-[18px] text-text-secondary">
                  Tinjauan {selectedIntern?.fullName ?? "peserta"} akan berpindah ke mentor pengganti secara atomik jika belum selesai.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-highlight text-action-blue">
                <Lock className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[14px] font-semibold text-brand-navy">
                  Akses mentor lama
                </p>
                <p className="mt-0.5 text-[12px] leading-[18px] text-text-secondary">
                  Akses ke data peserta berakhir ketika pergantian berlaku (ditolak 403).
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-highlight text-action-blue">
                <History className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[14px] font-semibold text-brand-navy">
                  Riwayat keputusan
                </p>
                <p className="mt-0.5 text-[12px] leading-[18px] text-text-secondary">
                  Nama peninjau sebelumnya tetap tercatat utuh dalam log audit.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Modal Konfirmasi */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-w-[490px]">
          <DialogHeader>
            <DialogTitle>Konfirmasi pergantian mentor</DialogTitle>
          </DialogHeader>
          <div className="px-6 py-5 space-y-4">
            {selectedIntern && (
              <div className="flex items-center gap-3 rounded-[10px] bg-surface-subtle p-3.5">
                <UserAvatar
                  name={selectedIntern.fullName}
                  seed={selectedIntern.id}
                />
                <div>
                  <p className="text-[14px] font-bold text-brand-navy">
                    {selectedIntern.fullName}
                  </p>
                  <p className="text-[12px] text-text-muted">
                    {selectedIntern.internCode}
                  </p>
                </div>
              </div>
            )}
            <p className="text-[14px] leading-[22px] text-text-secondary">
              Mulai{" "}
              <span className="font-semibold text-brand-navy">
                {formatTanggalPanjang(effectiveDate)}
              </span>
              ,{" "}
              <span className="font-semibold text-brand-navy">
                {newMentor?.fullName}
              </span>{" "}
              menggantikan{" "}
              <span className="font-semibold text-brand-navy">
                {currentMentor?.fullName}
              </span>
              . Sebanyak{" "}
              <span className="font-semibold text-brand-navy">
                {openCasesCount} kasus terbuka
              </span>{" "}
              akan dipindahkan.
            </p>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={transferring}
              onClick={() => setConfirmOpen(false)}
            >
              Batal
            </Button>
            <Button disabled={transferring} onClick={handleConfirm}>
              {transferring && <Loader2 className="h-4 w-4 animate-spin" />}
              {transferring ? "Memindahkan..." : "Ganti mentor"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal Sukses -> Buka log audit */}
      <Dialog
        open={Boolean(doneInfo)}
        onOpenChange={(v) => !v && setDoneInfo(null)}
      >
        <DialogContent className="max-w-[460px]">
          <div className="px-8 py-9 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-success-bg text-status-success">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-[19px] font-bold text-brand-navy">
              Mentor berhasil diganti
            </h3>
            <p className="mt-1.5 text-[14px] text-text-secondary">
              Tanggung jawab bimbingan berpindah ke{" "}
              <span className="font-semibold text-brand-navy">
                {doneInfo?.newMentorName}
              </span>{" "}
              ({doneInfo?.movedCases} kasus dipindahkan) dan telah dicatat dalam log audit.
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <Button variant="outline" onClick={() => setDoneInfo(null)}>
                Tutup
              </Button>
              <Button asChild>
                <Link href="/admin/audit-logs">Buka log audit</Link>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

