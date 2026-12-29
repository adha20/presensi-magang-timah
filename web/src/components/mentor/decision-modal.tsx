"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/shared/user-avatar";

interface DecisionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  decision: "approved" | "rejected" | null;
  internName: string;
  internId?: string;
  subtitle: string;
  defaultApproveNote: string;
  defaultRejectNote: string;
  impactNote: string;
  onConfirm: (decision: "approved" | "rejected", reason: string) => void | Promise<void>;
}

export function DecisionModal({
  open,
  onOpenChange,
  decision,
  internName,
  internId,
  subtitle,
  defaultApproveNote,
  defaultRejectNote,
  impactNote,
  onConfirm,
}: DecisionModalProps) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && decision) {
      setReason(decision === "approved" ? defaultApproveNote : defaultRejectNote);
      setError(null);
    }
  }, [open, decision, defaultApproveNote, defaultRejectNote]);

  if (!decision) return null;

  const isApprove = decision === "approved";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError("Alasan keputusan wajib diisi.");
      return;
    }
    setSubmitting(true);
    try {
      await onConfirm(decision, reason.trim());
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[520px]">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>
              {isApprove ? "Setujui pengajuan?" : "Tolak pengajuan?"}
            </DialogTitle>
          </DialogHeader>

          <div className="px-6 py-5 space-y-4">
            <div className="flex items-center gap-3 rounded-[10px] bg-surface-subtle p-3.5">
              <UserAvatar name={internName} seed={internId} />
              <div>
                <p className="text-[14px] font-bold text-brand-navy">
                  {internName}
                </p>
                <p className="text-[12px] text-text-muted">{subtitle}</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="decision-reason">Alasan keputusan (wajib)</Label>
              <Textarea
                id="decision-reason"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Tuliskan alasan keputusan yang akan terlihat oleh peserta..."
              />
            </div>

            <p className="rounded-[8px] bg-highlight/60 px-3.5 py-2.5 text-[12px] text-text-secondary">
              {impactNote}
            </p>

            {error && (
              <p className="rounded-[8px] bg-status-danger-bg px-3.5 py-2.5 text-[13px] text-[#c93b2f]">
                {error}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant={isApprove ? "default" : "destructive"}
              disabled={submitting}
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitting
                ? "Memproses..."
                : isApprove
                ? "Setujui pengajuan"
                : "Tolak pengajuan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

