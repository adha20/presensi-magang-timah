"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  Pencil,
  Plus,
  Timer,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useAppStore } from "@/components/providers/app-store-provider";
import { DAY_LABELS } from "@/lib/constants";
import {
  FRIDAY_SCHEDULE_OVERRIDE,
  getOnTimeLimitHHMM,
} from "@/lib/attendance-rules";
import { formatJamTitik, formatTanggalPendek } from "@/lib/utils";
import { APP_CONFIG } from "@/lib/config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// Kalender Desember 2026 (Mulai Selasa 1 Des 2026 -> Senin 30 Nov)
const DEC_2026_CELLS: Array<{ day: number; iso: string; inMonth: boolean }> = [
  { day: 30, iso: "2026-11-30", inMonth: false },
  ...Array.from({ length: 31 }, (_, i) => ({
    day: i + 1,
    iso: `2026-12-${String(i + 1).padStart(2, "0")}`,
    inMonth: true,
  })),
  { day: 1, iso: "2027-01-01", inMonth: false },
  { day: 2, iso: "2027-01-02", inMonth: false },
  { day: 3, iso: "2027-01-03", inMonth: false },
];

export default function AdminSchedulesPage() {
  const { db, updateSchedule, addHoliday, deleteHoliday } = useAppStore();
  const currentSchedule = db.schedules[0] ?? {
    unitId: db.units[0]?.id ?? "",
    workDays: [1, 2, 3, 4, 5],
    checkInTime: "07:30",
    checkOutTime: "16:30",
    toleranceMinutes: 30,
  };

  const [editOpen, setEditOpen] = useState(false);
  const [checkIn, setCheckIn] = useState(currentSchedule.checkInTime);
  const [checkOut, setCheckOut] = useState(currentSchedule.checkOutTime);
  const [tolerance, setTolerance] = useState(
    String(currentSchedule.toleranceMinutes)
  );
  const [workDays, setWorkDays] = useState<number[]>(currentSchedule.workDays);
  const [schedError, setSchedError] = useState<string | null>(null);

  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holName, setHolName] = useState("");
  const [holDate, setHolDate] = useState("2027-01-01");
  const [holError, setHolError] = useState<string | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [savingHoliday, setSavingHoliday] = useState(false);
  const [deletingHolidayId, setDeletingHolidayId] = useState<string | null>(null);
  const [savedInfo, setSavedInfo] = useState<{
    title: string;
    description: string;
  } | null>(null);

  const holidayDateSet = useMemo(
    () => new Set(db.holidays.map((h) => h.date)),
    [db.holidays]
  );

  const onTimeLimit = getOnTimeLimitHHMM(
    currentSchedule.checkInTime,
    currentSchedule.toleranceMinutes
  );

  const toggleDay = (iso: number) => {
    const next = workDays.includes(iso)
      ? workDays.filter((d) => d !== iso)
      : [...workDays, iso].sort();
    setWorkDays(next);
  };

  const handleOpenEdit = () => {
    setCheckIn(currentSchedule.checkInTime);
    setCheckOut(currentSchedule.checkOutTime);
    setTolerance(String(currentSchedule.toleranceMinutes));
    setWorkDays(currentSchedule.workDays);
    setSchedError(null);
    setEditOpen(true);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSchedError(null);
    setSavingSchedule(true);
    try {
      const res = await updateSchedule({
        unitId: currentSchedule.unitId,
        workDays,
        checkInTime: checkIn,
        checkOutTime: checkOut,
        toleranceMinutes: Number(tolerance),
      });
      if (!res.ok) {
        setSchedError(res.message);
        return;
      }
      setEditOpen(false);
      setSavedInfo({
        title: "Jadwal diperbarui",
        description: "Jadwal reguler berhasil diperbarui dan diterapkan ke seluruh unit.",
      });
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setHolError(null);
    const trimmedName = holName.trim();
    const targetDate = holDate;
    setSavingHoliday(true);
    try {
      const res = await addHoliday({ name: trimmedName, date: targetDate });
      if (!res.ok) {
        setHolError(res.message);
        return;
      }
      setHolName("");
      setHolidayOpen(false);
      setSavedInfo({
        title: "Hari libur ditambahkan",
        description: `Hari libur ${trimmedName} (${formatTanggalPendek(targetDate)}) berhasil ditambahkan.`,
      });
    } finally {
      setSavingHoliday(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
          Jadwal & libur
        </h1>
        <p className="mt-1 text-[14px] text-text-secondary">
          Atur waktu presensi dan hari libur untuk peserta magang.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Jadwal reguler */}
        <div className="xl:col-span-7 rounded-[14px] border border-border-default bg-white p-6 flex flex-col justify-between">
          <div className="space-y-6">
            <h2 className="text-[17px] font-bold text-brand-navy">
              Jadwal reguler
            </h2>

            <div className="space-y-2">
              <Label>Hari kerja</Label>
              <div className="flex flex-wrap gap-2">
                {DAY_LABELS.map((d) => {
                  const active = currentSchedule.workDays.includes(d.iso);
                  return (
                    <span
                      key={d.iso}
                      className={cn(
                        "inline-flex h-[40px] min-w-[52px] items-center justify-center rounded-[8px] border text-[13px] font-semibold",
                        active
                          ? "border-action-blue/45 bg-highlight text-action-blue"
                          : "border-border-default bg-surface-subtle text-text-subtle"
                      )}
                    >
                      {d.short}
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Jam masuk</Label>
                <div className="flex h-[44px] items-center justify-between rounded-[8px] border border-border-default bg-surface-subtle px-3.5 text-[14px] font-semibold text-brand-navy tabular-nums">
                  <span>{formatJamTitik(currentSchedule.checkInTime)} WIB</span>
                  <Clock className="h-4 w-4 text-text-muted" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Jam pulang</Label>
                <div className="flex h-[44px] items-center justify-between rounded-[8px] border border-border-default bg-surface-subtle px-3.5 text-[14px] font-semibold text-brand-navy tabular-nums">
                  <span>{formatJamTitik(currentSchedule.checkOutTime)} WIB</span>
                  <Clock className="h-4 w-4 text-text-muted" />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Toleransi keterlambatan</Label>
              <div className="flex h-[44px] items-center justify-between rounded-[8px] border border-border-default bg-surface-subtle px-3.5 text-[14px] font-semibold text-brand-navy tabular-nums">
                <span>{currentSchedule.toleranceMinutes} menit</span>
                <Timer className="h-4 w-4 text-text-muted" />
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="rounded-[10px] border border-action-blue/15 bg-highlight px-4 py-3.5 flex items-start gap-2.5">
                <Info className="h-4 w-4 text-action-blue mt-0.5 shrink-0" />
                <div className="text-[13px] leading-[19px]">
                  <p className="font-semibold text-brand-navy">Batas tepat waktu</p>
                  <p className="text-text-secondary">
                    Peserta yang masuk hingga pukul{" "}
                    <span className="font-semibold text-brand-navy tabular-nums">
                      {onTimeLimit} WIB
                    </span>{" "}
                    masih dianggap tepat waktu.
                  </p>
                </div>
              </div>
              <div className="rounded-[10px] border border-action-blue/15 bg-highlight px-4 py-3.5 flex items-start gap-2.5">
                <Info className="h-4 w-4 text-action-blue mt-0.5 shrink-0" />
                <div className="text-[13px] leading-[19px]">
                  <p className="font-semibold text-brand-navy">
                    Jadwal khusus hari Jumat
                  </p>
                  <p className="text-text-secondary">
                    Jam kerja berlaku pukul{" "}
                    <span className="font-semibold text-brand-navy tabular-nums">
                      {formatJamTitik(FRIDAY_SCHEDULE_OVERRIDE.checkInTime)} – {formatJamTitik(FRIDAY_SCHEDULE_OVERRIDE.checkOutTime)} WIB
                    </span>{" "}
                    (batas tepat waktu{" "}
                    <span className="font-semibold text-brand-navy tabular-nums">
                      {getOnTimeLimitHHMM(
                        FRIDAY_SCHEDULE_OVERRIDE.checkInTime,
                        currentSchedule.toleranceMinutes
                      )}{" "}
                      WIB
                    </span>
                    ).
                  </p>
                </div>
              </div>
              <div className="rounded-[10px] border border-action-blue/15 bg-highlight px-4 py-3.5 flex items-start gap-2.5">
                <Info className="h-4 w-4 text-action-blue mt-0.5 shrink-0" />
                <div className="text-[13px] leading-[19px]">
                  <p className="font-semibold text-brand-navy">
                    Prioritas hari libur
                  </p>
                  <p className="text-text-secondary">
                    Hari libur mengesampingkan jadwal reguler. Peserta tidak diminta mengisi presensi pada tanggal tersebut.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex justify-end">
            <Button onClick={handleOpenEdit}>
              <Pencil className="h-4 w-4" />
              Ubah jadwal
            </Button>
          </div>
        </div>

        {/* Kalender & Hari libur */}
        <div className="xl:col-span-5 rounded-[14px] border border-border-default bg-white p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-5">
            <h2 className="text-[17px] font-bold text-brand-navy">
              Desember 2026
            </h2>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setHolError(null);
                setHolidayOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Tambah libur
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-y-2 text-center text-[12px] font-medium text-text-muted mb-2">
            {DAY_LABELS.map((d) => (
              <div key={d.iso}>{d.short}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-2 text-center text-[13px] font-semibold">
            {DEC_2026_CELLS.map((cell) => {
              const isToday = cell.iso === APP_CONFIG.SIMULATION_TODAY_WIB;
              const isHoliday = holidayDateSet.has(cell.iso);
              return (
                <div
                  key={cell.iso}
                  className="flex items-center justify-center py-1"
                >
                  <span
                    className={cn(
                      "flex h-9 w-9 items-center justify-center rounded-full tabular-nums",
                      !cell.inMonth && "text-text-subtle/60 font-normal",
                      cell.inMonth && !isToday && !isHoliday && "text-brand-navy",
                      isToday && "bg-brand-navy text-white",
                      isHoliday &&
                        !isToday &&
                        "bg-status-danger-bg text-[#c93b2f]"
                    )}
                  >
                    {cell.day}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-6 pt-5 border-t border-border-default flex-1">
            <h3 className="text-[13px] font-bold text-brand-navy mb-3">
              Hari libur terdaftar ({db.holidays.length})
            </h3>
            <ul className="space-y-2">
              {db.holidays.map((h) => (
                <li
                  key={h.id}
                  className="flex items-center justify-between gap-3 rounded-[10px] border border-border-default px-3.5 py-2.5 text-[13px]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-status-danger-bg px-2.5 py-0.5 text-[11px] font-semibold text-[#c93b2f] whitespace-nowrap">
                      <span className="h-1.5 w-1.5 rounded-full bg-brand-red" />
                      {formatTanggalPendek(h.date)}
                    </span>
                    <span className="font-medium text-text-primary truncate">
                      {h.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={deletingHolidayId === h.id}
                    onClick={async () => {
                      setDeletingHolidayId(h.id);
                      try {
                        const res = await deleteHoliday(h.id);
                        if (!res.ok) {
                          toast.error(res.message);
                          return;
                        }
                        setSavedInfo({
                          title: "Hari libur dihapus",
                          description: `Hari libur ${h.name} (${formatTanggalPendek(h.date)}) berhasil dihapus.`,
                        });
                      } finally {
                        setDeletingHolidayId(null);
                      }
                    }}
                    className="p-1 text-text-subtle hover:text-[#c93b2f] disabled:opacity-50 cursor-pointer"
                    title="Hapus hari libur"
                  >
                    {deletingHolidayId === h.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Modal Ubah Jadwal Reguler */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-[500px]">
          <form onSubmit={handleSaveSchedule}>
            <DialogHeader>
              <DialogTitle>Ubah jadwal reguler</DialogTitle>
            </DialogHeader>
            <div className="px-6 py-5 space-y-4">
              <div className="space-y-1.5">
                <Label>Hari kerja</Label>
                <div className="flex flex-wrap gap-1.5">
                  {DAY_LABELS.map((d) => {
                    const active = workDays.includes(d.iso);
                    return (
                      <button
                        key={d.iso}
                        type="button"
                        onClick={() => toggleDay(d.iso)}
                        className={cn(
                          "h-9 px-3 rounded-[7px] border text-[12px] font-semibold cursor-pointer",
                          active
                            ? "border-action-blue/45 bg-highlight text-action-blue"
                            : "border-border-default bg-white text-text-muted"
                        )}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="sc-in">Jam masuk</Label>
                  <Input
                    id="sc-in"
                    type="time"
                    value={checkIn}
                    onChange={(e) => setCheckIn(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sc-out">Jam pulang</Label>
                  <Input
                    id="sc-out"
                    type="time"
                    value={checkOut}
                    onChange={(e) => setCheckOut(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sc-tol">Toleransi (menit)</Label>
                <Input
                  id="sc-tol"
                  type="number"
                  min={0}
                  max={120}
                  value={tolerance}
                  onChange={(e) => setTolerance(e.target.value)}
                  required
                />
              </div>
              <p className="text-[12px] text-text-secondary">
                Jam pulang harus setelah jam masuk.
              </p>
              {schedError && (
                <p className="rounded-[8px] bg-status-danger-bg px-3.5 py-2.5 text-[13px] text-[#c93b2f]">
                  {schedError}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={savingSchedule}
                onClick={() => setEditOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={savingSchedule}>
                {savingSchedule && <Loader2 className="h-4 w-4 animate-spin" />}
                {savingSchedule ? "Menyimpan..." : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Tambah Hari Libur */}
      <Dialog open={holidayOpen} onOpenChange={setHolidayOpen}>
        <DialogContent className="max-w-[460px]">
          <form onSubmit={handleAddHoliday}>
            <DialogHeader>
              <DialogTitle>Tambah hari libur</DialogTitle>
            </DialogHeader>
            <div className="px-6 py-5 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="hol-name">Nama hari libur</Label>
                <Input
                  id="hol-name"
                  value={holName}
                  onChange={(e) => setHolName(e.target.value)}
                  placeholder="Tahun Baru"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hol-date">Tanggal</Label>
                <Input
                  id="hol-date"
                  type="date"
                  value={holDate}
                  onChange={(e) => setHolDate(e.target.value)}
                  required
                />
              </div>
              {holError && (
                <p className="rounded-[8px] bg-status-danger-bg px-3.5 py-2.5 text-[13px] text-[#c93b2f]">
                  {holError}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={savingHoliday}
                onClick={() => setHolidayOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={savingHoliday}>
                {savingHoliday && <Loader2 className="h-4 w-4 animate-spin" />}
                {savingHoliday ? "Menyimpan..." : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Pop-up Konfirmasi Berhasil (Tengah) */}
      <Dialog
        open={Boolean(savedInfo)}
        onOpenChange={(v) => !v && setSavedInfo(null)}
      >
        <DialogContent className="max-w-[440px]">
          {savedInfo && (
            <div className="px-8 py-9 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-success-bg text-status-success">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <DialogTitle className="mt-4 text-[19px] font-bold text-brand-navy">
                {savedInfo.title}
              </DialogTitle>
              <p className="mt-1.5 text-[14px] leading-[21px] text-text-secondary">
                {savedInfo.description}
              </p>
              <Button
                className="mt-6 min-w-[150px]"
                onClick={() => setSavedInfo(null)}
              >
                Kembali
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

