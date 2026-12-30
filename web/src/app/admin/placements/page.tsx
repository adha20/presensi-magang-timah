"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, CalendarCheck, CheckCircle2, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { useAppStore } from "@/components/providers/app-store-provider";
import { formatRentangPeriodePanjang, formatTanggalPanjang } from "@/lib/utils";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function PlacementsInner() {
  const searchParams = useSearchParams();
  const { db, updatePlacement, addFieldAssignment, checkFieldConflict } =
    useAppStore();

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

  const requestedInternId = searchParams.get("internId") ?? "";
  const requestedStartDate = searchParams.get("startDate") ?? "";
  const requestedEndDate = searchParams.get("endDate") ?? "";
  const appliedRequestedInternRef = useRef<string>("");

  const [tab, setTab] = useState<"base" | "field">(
    searchParams.get("tab") === "field" ? "field" : "base"
  );
  const [selectedInternId, setSelectedInternId] = useState(
    requestedInternId || (interns[0]?.id ?? "")
  );

  useEffect(() => {
    if (
      requestedInternId &&
      appliedRequestedInternRef.current !== requestedInternId &&
      interns.some((u) => u.id === requestedInternId)
    ) {
      appliedRequestedInternRef.current = requestedInternId;
      setSelectedInternId(requestedInternId);
    }
  }, [requestedInternId, interns]);

  useEffect(() => {
    if (
      requestedInternId &&
      appliedRequestedInternRef.current !== requestedInternId &&
      !interns.some((u) => u.id === requestedInternId)
    ) {
      return;
    }
    if ((!selectedInternId || !interns.some((u) => u.id === selectedInternId)) && interns[0]) {
      setSelectedInternId(interns[0].id);
    }
  }, [interns, selectedInternId, requestedInternId]);

  const selectedIntern = interns.find((u) => u.id === selectedInternId);
  const selectedIp = db.internships.find((i) => i.internId === selectedInternId);
  const activeAssignments = db.fieldAssignments.filter(
    (fa) => fa.internId === selectedInternId
  );

  // Base form state
  const [unitId, setUnitId] = useState(selectedIp?.unitId ?? db.units[0]?.id ?? "");
  const [mentorId, setMentorId] = useState(
    selectedIp?.mentorId ?? mentors[0]?.id ?? ""
  );
  const [baseLocationId, setBaseLocationId] = useState(
    selectedIp?.baseLocationId ?? db.locations[0]?.id ?? ""
  );
  const [startDate, setStartDate] = useState(
    selectedIp?.startDate ?? "2026-12-01"
  );
  const [endDate, setEndDate] = useState(selectedIp?.endDate ?? "2026-12-31");

  // Field assignment form state
  const [fieldLocId, setFieldLocId] = useState(
    db.locations.find((l) => l.name.toLowerCase().includes("lokasi b"))?.id ??
      db.locations[0]?.id ??
      ""
  );
  const [fieldStart, setFieldStart] = useState("2026-12-28");
  const [fieldEnd, setFieldEnd] = useState("2026-12-29");

  // Centered success modal state
  const [savedDialog, setSavedDialog] = useState<{
    title: string;
    description: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (selectedIp) {
      setUnitId(selectedIp.unitId);
      setMentorId(selectedIp.mentorId);
      setBaseLocationId(selectedIp.baseLocationId);
      setStartDate(selectedIp.startDate);
      setEndDate(selectedIp.endDate);
      return;
    }
    if (selectedIntern && selectedIntern.id === requestedInternId) {
      if (selectedIntern.unitId) setUnitId(selectedIntern.unitId);
      if (requestedStartDate) setStartDate(requestedStartDate);
      if (requestedEndDate) setEndDate(requestedEndDate);
    }
  }, [selectedIp, selectedIntern, requestedInternId, requestedStartDate, requestedEndDate]);

  const baseLocObj = db.locations.find(
    (l) => l.id === (selectedIp?.baseLocationId ?? baseLocationId)
  );
  const latestField = activeAssignments[0];
  const latestFieldLoc = latestField
    ? db.locations.find((l) => l.id === latestField.locationId)
    : undefined;

  const returnDateText = useMemo(() => {
    if (!fieldEnd) return "";
    const [y, m, d] = fieldEnd.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + 1));
    return formatTanggalPanjang(dt.toISOString().slice(0, 10));
  }, [fieldEnd]);

  const handleSaveBase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitId || !mentorId || !baseLocationId || !startDate || !endDate) {
      toast.error("Lengkapi seluruh isian penempatan terlebih dahulu.");
      return;
    }
    setSaving(true);
    try {
      const res = await updatePlacement({
        internId: selectedInternId,
        unitId,
        mentorId,
        baseLocationId,
        startDate,
        endDate,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setSavedDialog({
        title: "Penempatan tersimpan",
        description: `Data penempatan utama untuk ${selectedIntern?.fullName ?? "peserta"} berhasil diperbarui.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveField = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fieldLocId || !fieldStart || !fieldEnd) {
      toast.error("Lengkapi seluruh isian tugas lapangan terlebih dahulu.");
      return;
    }
    setSaving(true);
    try {
      const res = await addFieldAssignment({
        internId: selectedInternId,
        locationId: fieldLocId,
        startDate: fieldStart,
        endDate: fieldEnd,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      const loc = db.locations.find((l) => l.id === fieldLocId);
      setSavedDialog({
        title: "Penugasan disimpan",
        description: `Tugas lapangan ${selectedIntern?.fullName ?? "peserta"} di ${loc?.name ?? "lokasi lapangan"} berhasil disimpan.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClearForm = () => {
    if (tab === "base") {
      setUnitId("");
      setMentorId("");
      setBaseLocationId("");
      setStartDate("");
      setEndDate("");
    } else {
      setFieldLocId("");
      setFieldStart("");
      setFieldEnd("");
    }
  };

  const handleCheckDec23 = () => {
    const res = checkFieldConflict(selectedInternId, "2026-12-23", "2026-12-23");
    if (!res.ok) {
      toast.warning(res.message);
    } else {
      toast.success("Tanggal 23 Desember 2026 tersedia (tidak ada benturan).");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Penempatan peserta
        </h1>
        <p className="mt-1 text-[14px] text-text-secondary">
          Tentukan mentor, lokasi dasar dan penugasan lapangan.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-6 border-b border-border-default">
        <button
          type="button"
          onClick={() => setTab("base")}
          className={`pb-3 text-[14px] font-semibold border-b-2 transition-colors cursor-pointer ${
            tab === "base"
              ? "border-brand-navy text-brand-navy"
              : "border-transparent text-text-secondary hover:text-brand-navy"
          }`}
        >
          Penempatan utama
        </button>
        <button
          type="button"
          onClick={() => setTab("field")}
          className={`pb-3 text-[14px] font-semibold border-b-2 transition-colors cursor-pointer ${
            tab === "field"
              ? "border-brand-navy text-brand-navy"
              : "border-transparent text-text-secondary hover:text-brand-navy"
          }`}
        >
          Tugas lapangan
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Form Card */}
        <div className="xl:col-span-8 rounded-[14px] border border-border-default bg-white p-6">
          <h2 className="text-[17px] font-bold text-brand-navy mb-5">
            {tab === "base" ? "Data penempatan" : "Penugasan lapangan"}
          </h2>

          <form
            onSubmit={tab === "base" ? handleSaveBase : handleSaveField}
            className="space-y-5"
          >
            <div className="space-y-1.5">
              <Label>Peserta</Label>
              <Select
                value={selectedInternId}
                onValueChange={setSelectedInternId}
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
                <Label>Unit kerja</Label>
                <Select
                  value={unitId}
                  onValueChange={setUnitId}
                  disabled={tab === "field"}
                >
                  <SelectTrigger>
                    <SelectValue />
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
                <Label>Mentor utama</Label>
                <Select
                  value={mentorId}
                  onValueChange={setMentorId}
                  disabled={tab === "field"}
                >
                  <SelectTrigger>
                    <SelectValue />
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
            </div>

            {tab === "base" ? (
              <>
                <div className="space-y-1.5">
                  <Label>Lokasi dasar</Label>
                  <div className="relative">
                    <Select
                      value={baseLocationId}
                      onValueChange={setBaseLocationId}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {db.locations.map((l) => (
                          <SelectItem key={l.id} value={l.id}>
                            {l.name}, {l.region}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="pl-start">Tanggal mulai</Label>
                    <Input
                      id="pl-start"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pl-end">Tanggal selesai</Label>
                    <Input
                      id="pl-end"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <p className="text-[13px] text-text-secondary">
                  Tanggal harus sesuai dengan periode magang peserta.
                </p>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label>Lokasi lapangan</Label>
                  <Select value={fieldLocId} onValueChange={setFieldLocId}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {db.locations.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.name}, {l.region}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="fl-start">Tanggal mulai</Label>
                    <Input
                      id="fl-start"
                      type="date"
                      value={fieldStart}
                      onChange={(e) => setFieldStart(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="fl-end">Tanggal selesai</Label>
                    <Input
                      id="fl-end"
                      type="date"
                      value={fieldEnd}
                      onChange={(e) => setFieldEnd(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <p className="text-[13px] text-text-secondary">
                  {returnDateText ? (
                    <>
                      Lokasi kembali ke {baseLocObj?.name ?? "Kantor Pusat"} pada{" "}
                      <span className="font-medium text-text-primary">
                        {returnDateText}
                      </span>
                      .
                    </>
                  ) : (
                    "Pilih rentang tanggal tugas lapangan sesuai periode magang."
                  )}
                </p>
              </>
            )}

            <div className="flex items-center justify-end gap-3 border-t border-border-default pt-5">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={handleClearForm}
              >
                Batal
              </Button>
              <Button type="submit" className="min-w-[128px]" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? "Menyimpan..." : "Simpan"}
              </Button>
            </div>
          </form>
        </div>

        {/* Ringkasan Peserta Card */}
        <div className="xl:col-span-4 space-y-4">
          <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
            <div className="px-6 py-4 border-b border-border-default">
              <h2 className="text-[16px] font-bold text-brand-navy">
                Ringkasan peserta
              </h2>
            </div>

            {selectedIntern && (
              <div className="flex items-center gap-3.5 px-6 py-4 bg-surface-subtle/60 border-b border-border-default">
                <UserAvatar
                  name={selectedIntern.fullName}
                  seed={selectedIntern.id}
                />
                <div className="min-w-0">
                  <p className="text-[15px] font-bold text-brand-navy truncate">
                    {selectedIntern.fullName}
                  </p>
                  <p className="text-[12px] text-text-muted">
                    {selectedIntern.internCode}
                  </p>
                </div>
              </div>
            )}

            <div className="divide-y divide-border-default text-[13px]">
              <div className="px-6 py-4">
                <p className="text-[12px] font-medium text-text-muted">
                  Periode magang
                </p>
                <p className="mt-1 font-semibold text-brand-navy">
                  {selectedIp
                    ? formatRentangPeriodePanjang(
                        selectedIp.startDate,
                        selectedIp.endDate
                      )
                    : "-"}
                </p>
              </div>
              <div className="px-6 py-4">
                <p className="text-[12px] font-medium text-text-muted">
                  Lokasi dasar
                </p>
                <p className="mt-1 font-semibold text-brand-navy flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-action-blue shrink-0" />
                  <span>
                    {baseLocObj
                      ? `${baseLocObj.name}, ${baseLocObj.region}`
                      : "-"}
                  </span>
                </p>
              </div>
              <div className="px-6 py-4">
                <p className="text-[12px] font-medium text-text-muted">
                  Penugasan lapangan
                </p>
                {latestField ? (
                  <>
                    <p className="mt-1 font-semibold text-brand-navy">
                      {formatRentangPeriodePanjang(
                        latestField.startDate,
                        latestField.endDate
                      )}
                    </p>
                    <p className="mt-0.5 text-text-secondary">
                      {latestFieldLoc
                        ? `${latestFieldLoc.name}, ${latestFieldLoc.region}`
                        : "-"}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 font-medium text-text-muted">
                    Belum ada penugasan lapangan
                  </p>
                )}
              </div>
            </div>

            {tab === "base" && (
              <div className="px-6 py-4 border-t border-border-default bg-surface-subtle/40">
                <button
                  type="button"
                  onClick={() => setTab("field")}
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-action-blue hover:text-brand-navy cursor-pointer transition-colors"
                >
                  Lihat tugas lapangan
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {tab === "field" && (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleCheckDec23}
            >
              <CalendarCheck className="h-4 w-4" />
              Cek tanggal 23 Desember
            </Button>
          )}
        </div>
      </div>

      {/* Modal Pop-up Berhasil Disimpan (di tengah layar) */}
      <Dialog
        open={Boolean(savedDialog)}
        onOpenChange={(v) => !v && setSavedDialog(null)}
      >
        <DialogContent className="max-w-[440px]">
          {savedDialog && (
            <div className="px-8 py-9 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-success-bg text-status-success">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <DialogTitle className="mt-4 text-[19px] font-bold text-brand-navy">
                {savedDialog.title}
              </DialogTitle>
              <p className="mt-1.5 text-[14px] leading-[21px] text-text-secondary">
                {savedDialog.description}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Button
                  variant="outline"
                  onClick={() => setSavedDialog(null)}
                >
                  Kembali ke penempatan
                </Button>
                <Button asChild onClick={() => setSavedDialog(null)}>
                  <Link
                    href={
                      selectedInternId
                        ? `/admin/face-enrollment?${new URLSearchParams({
                            internId: selectedInternId,
                          }).toString()}`
                        : "/admin/face-enrollment"
                    }
                  >
                    Daftar wajah
                  </Link>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminPlacementsPage() {
  return (
    <Suspense fallback={<div className="text-[14px] text-text-muted">Memuat penempatan...</div>}>
      <PlacementsInner />
    </Suspense>
  );
}

