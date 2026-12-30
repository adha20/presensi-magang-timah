"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Eye, EyeOff, Loader2, Sparkles } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAppStore } from "@/components/providers/app-store-provider";

function generateNextInternCode(
  users: Array<{ role: string; internCode?: string }>
): string {
  const existingCodes = new Set(
    users
      .map((u) => u.internCode?.trim().toUpperCase())
      .filter((code): code is string => Boolean(code))
  );

  let maxNum = 0;
  for (const code of existingCodes) {
    const match = /^MG-(\d+)$/.exec(code);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (parsed > maxNum) maxNum = parsed;
    }
  }

  let nextNum =
    maxNum > 0
      ? maxNum + 1
      : users.filter((u) => u.role === "intern").length + 1;

  let candidate = `MG-${String(nextNum).padStart(3, "0")}`;
  while (existingCodes.has(candidate)) {
    nextNum += 1;
    candidate = `MG-${String(nextNum).padStart(3, "0")}`;
  }

  return candidate;
}

export function AddInternModal({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: () => void;
}) {
  const { db, session, addIntern } = useAppStore();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [startDate, setStartDate] = useState("2026-12-01");
  const [endDate, setEndDate] = useState("2026-12-31");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdName, setCreatedName] = useState<string | null>(null);
  const [createdInternId, setCreatedInternId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setFullName("");
    setEmail("");
    setPassword("");
    setShowPassword(false);
    setErrorMsg(null);
    setCreatedName(null);
    setCreatedInternId(null);
    setSubmitting(false);
  };

  const handleFillDemo = () => {
    const code = generateNextInternCode(db.users);
    setFullName("Siti Rahmawati");
    setEmail(`siti.${code.toLowerCase()}@magang.example`);
    setPassword("Timah2026!");
    setStartDate("2026-12-01");
    setEndDate("2027-01-31");
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const resolvedUnitId =
      db.units.find((u) => u.id === session?.user.unitId)?.id ??
      db.units[0]?.id ??
      "";
    const resolvedInternCode = generateNextInternCode(db.users);

    setSubmitting(true);
    try {
      const res = await addIntern({
        fullName,
        email,
        unitId: resolvedUnitId,
        internCode: resolvedInternCode,
        password,
        startDate,
        endDate,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setCreatedInternId(res.data?.internId ?? null);
      setCreatedName(fullName.trim());
      onCreated?.();
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setTimeout(reset, 150);
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-[560px]">
        {createdName ? (
          <div className="px-8 py-9 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-success-bg text-status-success">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h3 className="mt-4 text-[19px] font-bold text-brand-navy">
              Peserta berhasil ditambahkan
            </h3>
            <p className="mt-1.5 text-[14px] text-text-secondary">
              Akun untuk <span className="font-semibold text-text-primary">{createdName}</span> telah dibuat. Lanjutkan ke penempatan untuk mengatur lokasi lapangan bila diperlukan.
            </p>
            <div className="mt-6 flex items-center justify-center gap-3">
              <Button variant="outline" onClick={() => handleClose(false)}>
                Kembali ke daftar
              </Button>
              <Button asChild onClick={() => handleClose(false)}>
                <Link
                  href={
                    createdInternId
                      ? `/admin/placements?${new URLSearchParams({
                          internId: createdInternId,
                          startDate,
                          endDate,
                        }).toString()}`
                      : "/admin/placements"
                  }
                >
                  Atur penempatan
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>Tambah peserta</DialogTitle>
              <p className="text-[13px] text-text-secondary">
                Peserta akan menerima informasi akun melalui email terdaftar.
              </p>
            </DialogHeader>

            <div className="space-y-4 px-6 py-5 max-h-[65vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="add-fullname">Nama lengkap</Label>
                  <Input
                    id="add-fullname"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nama sesuai identitas"
                    required
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="add-email">Email</Label>
                  <Input
                    id="add-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@magang.example"
                    required
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="add-password">Kata sandi awal</Label>
                  <div className="relative">
                    <Input
                      id="add-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimal 8 karakter"
                      className="pr-11"
                      required
                      minLength={8}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-text-muted hover:text-brand-navy cursor-pointer"
                      aria-label={showPassword ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
                    >
                      {showPassword ? (
                        <EyeOff className="h-[18px] w-[18px]" />
                      ) : (
                        <Eye className="h-[18px] w-[18px]" />
                      )}
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="add-start">Tanggal mulai</Label>
                  <Input
                    id="add-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="add-end">Tanggal selesai</Label>
                  <Input
                    id="add-end"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              <p className="rounded-[8px] bg-surface-subtle px-3.5 py-2.5 text-[12px] text-text-secondary">
                Masa kelonggaran berakhir satu hari kerja setelah magang selesai (melewati akhir pekan dan hari libur unit).
              </p>

              {errorMsg && (
                <p className="rounded-[8px] bg-status-danger-bg px-3.5 py-2.5 text-[13px] font-medium text-[#c93b2f]">
                  {errorMsg}
                </p>
              )}
            </div>

            <DialogFooter className="justify-between">
              <Button type="button" variant="ghost" size="sm" onClick={handleFillDemo}>
                <Sparkles className="h-3.5 w-3.5 text-brand-teal" />
                Isi contoh data
              </Button>
              <div className="flex items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => handleClose(false)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {submitting ? "Menyimpan..." : "Simpan peserta"}
                </Button>
              </div>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

