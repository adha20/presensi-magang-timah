"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Sparkles } from "lucide-react";
import { toast } from "sonner";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAppStore } from "@/components/providers/app-store-provider";

export function AddInternModal({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { db, addIntern } = useAppStore();
  const mentors = db.users.filter((u) => u.role === "mentor");
  const nextNum = db.users.filter((u) => u.role === "intern").length + 1;

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [unitId, setUnitId] = useState(db.units[0]?.id ?? "");
  const [internCode, setInternCode] = useState(
    `MG-${String(nextNum).padStart(3, "0")}`
  );
  const [mentorId, setMentorId] = useState(mentors[0]?.id ?? "");
  const [baseLocationId, setBaseLocationId] = useState(
    db.locations[0]?.id ?? ""
  );
  const [startDate, setStartDate] = useState("2026-12-01");
  const [endDate, setEndDate] = useState("2026-12-31");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdName, setCreatedName] = useState<string | null>(null);

  useEffect(() => {
    if (!unitId && db.units[0]?.id) setUnitId(db.units[0].id);
    if (!mentorId && mentors[0]?.id) setMentorId(mentors[0].id);
    if (!baseLocationId && db.locations[0]?.id) {
      setBaseLocationId(db.locations[0].id);
    }
  }, [db.units, mentors, db.locations, unitId, mentorId, baseLocationId]);

  const reset = () => {
    setFullName("");
    setEmail("");
    setPassword("");
    setErrorMsg(null);
    setCreatedName(null);
  };

  const handleFillDemo = () => {
    const code = `MG-${String(db.users.filter((u) => u.role === "intern").length + 1).padStart(3, "0")}`;
    setFullName("Siti Rahmawati");
    setEmail(`siti.${code.toLowerCase()}@magang.example`);
    setPassword("DemoPassword123!");
    setInternCode(code);
    setStartDate("2026-12-01");
    setEndDate("2027-01-31");
    setErrorMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    const res = await addIntern({
      fullName,
      email,
      password,
      unitId,
      internCode,
      mentorId,
      baseLocationId,
      startDate,
      endDate,
    });
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.message);
      return;
    }
    setCreatedName(fullName.trim());
    toast.success("Akun peserta berhasil ditambahkan.");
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
                <Link href="/admin/placements">Atur penempatan</Link>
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
                  <Input
                    id="add-password"
                    type="password"
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Unit kerja</Label>
                  <Select value={unitId} onValueChange={setUnitId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Pilih unit kerja" />
                    </SelectTrigger>
                    <SelectContent>
                      {db.units.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="add-code">Nomor peserta</Label>
                  <Input
                    id="add-code"
                    value={internCode}
                    onChange={(e) => setInternCode(e.target.value)}
                    placeholder="MG-027"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Mentor utama</Label>
                  <Select value={mentorId} onValueChange={setMentorId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Pilih mentor" />
                    </SelectTrigger>
                    <SelectContent>
                      {mentors.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.fullName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Lokasi dasar</Label>
                  <Select value={baseLocationId} onValueChange={setBaseLocationId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Pilih lokasi" />
                    </SelectTrigger>
                    <SelectContent>
                      {db.locations.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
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

