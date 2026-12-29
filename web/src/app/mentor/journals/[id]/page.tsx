"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { useAppStore } from "@/components/providers/app-store-provider";
import { formatTanggalPanjang } from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export default function MentorJournalDetailPage() {
  const params = useParams<{ id: string }>();
  const { db, addJournalComment } = useAppStore();
  const [commentText, setCommentText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const log = db.dailyLogs.find((l) => l.id === params.id);
  if (!log) {
    return (
      <div className="space-y-4">
        <Link
          href="/mentor/journals"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-action-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Semua jurnal
        </Link>
        <div className="rounded-[14px] border border-border-default bg-white p-10 text-center text-[14px] text-text-muted">
          Jurnal tidak ditemukan.
        </div>
      </div>
    );
  }

  const intern = db.users.find((u) => u.id === log.internId);
  const openReview = db.reviewRequests.find(
    (r) => r.attendanceDayId === log.attendanceDayId && r.status === "pending"
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSending(true);
    try {
      const res = await addJournalComment({ logId: log.id, content: commentText });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setCommentText("");
      toast.success("Komentar mentor berhasil dikirim.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <Link
          href="/mentor/journals"
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-action-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Semua jurnal
        </Link>
        <h1 className="mt-2 text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          {log.title}
        </h1>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Isi Jurnal (tidak diubah oleh komentar sesuai FR-23) */}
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
                <p className="text-[13px] text-text-muted tabular-nums">
                  {intern?.internCode} &nbsp;/&nbsp; {log.submittedAtWib} WIB
                </p>
              </div>
            </div>
            <span className="text-[13px] font-medium text-text-secondary">
              {formatTanggalPanjang(log.date)}
            </span>
          </div>

          <div className="space-y-5 text-[14px] leading-[22px]">
            <div>
              <div className="flex items-center justify-between gap-3 mb-1.5">
                <h2 className="font-bold text-brand-navy">Hasil pekerjaan</h2>
                {typeof log.progressPercent === "number" && (
                  <span className="inline-flex items-center rounded-full bg-highlight px-2.5 py-0.5 text-[12px] font-semibold text-brand-navy tabular-nums">
                    Progres {log.progressPercent}%
                  </span>
                )}
              </div>
              <p className="text-text-secondary">{log.progressSummary}</p>
            </div>
            <div>
              <h2 className="font-bold text-brand-navy mb-1.5">Kendala</h2>
              <p className="text-text-secondary">
                {log.obstacles || "Tidak ada kendala yang dicatat."}
              </p>
            </div>
            <div>
              <h2 className="font-bold text-brand-navy mb-1.5">
                Rencana berikutnya
              </h2>
              <p className="text-text-secondary">
                {log.nextPlan || "Belum ada rencana lanjutan yang dicatat."}
              </p>
            </div>
          </div>

          {openReview && (
            <div className="pt-5 border-t border-border-default">
              <Link
                href={`/mentor/reviews/${openReview.id}`}
                className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-action-blue hover:underline"
              >
                Tinjau pengajuan presensi
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          )}
        </div>

        {/* Komentar mentor */}
        <div className="xl:col-span-4 rounded-[14px] border border-border-default bg-white p-6 space-y-5">
          <div>
            <h2 className="text-[16px] font-bold text-brand-navy">
              Komentar mentor
            </h2>
            <p className="mt-1 text-[13px] text-text-secondary">
              Umpan balik akan terlihat oleh {intern?.fullName ?? "peserta"}.
            </p>
          </div>

          {log.comments.length > 0 && (
            <div className="space-y-3">
              {log.comments.map((cmt) => (
                <div
                  key={cmt.id}
                  className="rounded-[10px] border border-border-default bg-surface-subtle p-3.5 space-y-1.5"
                >
                  <div className="flex items-center gap-1.5 text-[11px] text-text-muted">
                    <CheckCircle2 className="h-3.5 w-3.5 text-status-success" />
                    <span className="font-semibold text-brand-navy">
                      {cmt.authorName}
                    </span>
                    <span>·</span>
                    <span>{cmt.createdAtWib}</span>
                  </div>
                  <p className="text-[13px] leading-[19px] text-text-primary">
                    {cmt.content}
                  </p>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <Textarea
              value={commentText}
              onChange={(e) => {
                setCommentText(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Tambahkan tabel perbandingan jarak dan akurasi GPS untuk setiap lokasi uji."
              className="min-h-[120px]"
            />
            {errorMsg && (
              <p className="text-[12px] font-medium text-[#c93b2f]">
                {errorMsg}
              </p>
            )}
            <Button type="submit" className="w-full h-[44px]" disabled={sending}>
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {sending ? "Mengirim..." : "Kirim komentar"}
            </Button>
          </form>

          <p className="text-[12px] text-text-muted">
            Komentar disertai nama dan tanggal pengiriman tanpa mengubah isi jurnal asli.
          </p>
        </div>
      </div>
    </div>
  );
}

