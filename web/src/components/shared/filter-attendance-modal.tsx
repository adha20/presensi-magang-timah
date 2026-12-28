"use client";

import React, { useEffect, useState } from "react";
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
import { STATUS_FILTER_OPTIONS } from "@/lib/constants";
import type {
  AttendanceFilter,
  LocationItem,
  Unit,
  UserProfile,
} from "@/types/domain";

interface FilterAttendanceModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: "admin" | "mentor";
  initialFilter: AttendanceFilter;
  units: Unit[];
  mentors: UserProfile[];
  locations: LocationItem[];
  onApply: (next: AttendanceFilter) => void;
  onReset: () => void;
}

export function FilterAttendanceModal({
  open,
  onOpenChange,
  role,
  initialFilter,
  units,
  mentors,
  locations,
  onApply,
  onReset,
}: FilterAttendanceModalProps) {
  const [date, setDate] = useState(initialFilter.date);
  const [unitId, setUnitId] = useState(initialFilter.unitId ?? "all");
  const [mentorId, setMentorId] = useState(initialFilter.mentorId ?? "all");
  const [locationId, setLocationId] = useState(initialFilter.locationId ?? "all");
  const [status, setStatus] = useState(initialFilter.status ?? "all");

  useEffect(() => {
    if (open) {
      setDate(initialFilter.date);
      setUnitId(initialFilter.unitId ?? "all");
      setMentorId(initialFilter.mentorId ?? "all");
      setLocationId(initialFilter.locationId ?? "all");
      setStatus(initialFilter.status ?? "all");
    }
  }, [open, initialFilter]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Filter presensi</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 px-6 py-5">
          <div className="space-y-1.5">
            <Label htmlFor="filter-date">Tanggal</Label>
            <Input
              id="filter-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          {role === "admin" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Unit kerja</Label>
                <Select value={unitId} onValueChange={setUnitId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Semua unit" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua unit</SelectItem>
                    {units.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Mentor</Label>
                <Select value={mentorId} onValueChange={setMentorId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Semua mentor" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Semua mentor</SelectItem>
                    {mentors.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger>
                  <SelectValue placeholder="Semua status" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_FILTER_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Lokasi</Label>
              <Select value={locationId} onValueChange={setLocationId}>
                <SelectTrigger>
                  <SelectValue placeholder="Semua lokasi" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua lokasi</SelectItem>
                  {locations.map((l) => (
                    <SelectItem key={l.id} value={l.id}>
                      {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <p className="rounded-[8px] bg-surface-subtle px-3.5 py-2.5 text-[12px] text-text-secondary">
            Hasil mengikuti hak akses akun saat ini. Filter diterapkan secara konsisten pada tabel dan ekspor Excel.
          </p>
        </div>

        <DialogFooter className="justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onReset();
              onOpenChange(false);
            }}
          >
            Hapus filter
          </Button>
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              onClick={() => {
                onApply({
                  ...initialFilter,
                  date,
                  unitId,
                  mentorId,
                  locationId,
                  status,
                });
                onOpenChange(false);
              }}
            >
              Terapkan filter
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

