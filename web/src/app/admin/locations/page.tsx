"use client";

import React, { useState } from "react";
import {
  Building2,
  CheckCircle2,
  Crosshair,
  Eye,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useAppStore } from "@/components/providers/app-store-provider";
import { ActiveFlagBadge } from "@/components/shared/status-badge";
import { RadiusMapIllustration } from "@/components/shared/radius-map-illustration";
import { LocationPickerMap } from "@/components/admin/location-picker-map";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { LocationItem } from "@/types/domain";

export default function AdminLocationsPage() {
  const { db, saveLocation, deleteLocation } = useAppStore();
  const [selectedId, setSelectedId] = useState(
    db.locations[0]?.id ?? "loc-kantor-pusat"
  );
  const selected =
    db.locations.find((l) => l.id === selectedId) ?? db.locations[0];

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [region, setRegion] = useState("Pangkalpinang");
  const [lat, setLat] = useState("-2.114520");
  const [lng, setLng] = useState("106.109410");
  const [radius, setRadius] = useState("150");
  const [status, setStatus] = useState<"aktif" | "nonaktif">("aktif");
  const [formError, setFormError] = useState<string | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const [panTrigger, setPanTrigger] = useState(0);

  const [savedInfo, setSavedInfo] = useState<{
    title: string;
    description: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LocationItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const openAdd = () => {
    setEditingId(undefined);
    setName("");
    setRegion("Pangkalpinang");
    setLat("-2.115000");
    setLng("106.110000");
    setRadius("150");
    setStatus("aktif");
    setFormError(null);
    setGpsNotice(null);
    setPanTrigger(0);
    setModalOpen(true);
  };

  const openEdit = (loc: LocationItem) => {
    setEditingId(loc.id);
    setName(loc.name);
    setRegion(loc.region);
    setLat(loc.lat.toFixed(6));
    setLng(loc.lng.toFixed(6));
    setRadius(String(loc.radiusMeters));
    setStatus(loc.isActive ? "aktif" : "nonaktif");
    setFormError(null);
    setGpsNotice(null);
    setPanTrigger(0);
    setModalOpen(true);
  };

  const handleUseCurrentGps = () => {
    setFormError(null);
    setGpsNotice(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setFormError("Browser ini tidak mendukung fitur lokasi GPS.");
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setPanTrigger((v) => v + 1);
        const acc = Math.round(pos.coords.accuracy);
        setGpsNotice(`Titik GPS diambil (akurasi sekitar ± ${acc} meter).`);
        setLocatingGps(false);
      },
      (err) => {
        let msg = "Gagal mengambil lokasi GPS perangkat.";
        if (err.code === err.PERMISSION_DENIED) {
          msg = "Izin lokasi ditolak. Aktifkan izin lokasi pada browser lalu coba lagi.";
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          msg = "Sinyal lokasi tidak tersedia. Pastikan GPS/lokasi perangkat aktif.";
        } else if (err.code === err.TIMEOUT) {
          msg = "Waktu pengambilan GPS habis. Coba lagi atau pilih titik langsung di peta.";
        }
        setFormError(msg);
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaving(true);
    try {
      const isEdit = Boolean(editingId);
      const res = await saveLocation({
        id: editingId,
        name,
        region,
        lat: Number(lat),
        lng: Number(lng),
        radiusMeters: Number(radius),
        isActive: status === "aktif",
      });
      if (!res.ok) {
        setFormError(res.message);
        return;
      }
      if (res.data) setSelectedId(res.data.id);
      setModalOpen(false);
      setSavedInfo({
        title: isEdit ? "Lokasi diperbarui" : "Lokasi tersimpan",
        description: `${res.data?.name ?? name} (${res.data?.region ?? region}) dengan radius ${res.data?.radiusMeters ?? radius} meter berhasil ${isEdit ? "diperbarui" : "ditambahkan"}.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      const res = await deleteLocation(deleteTarget.id);
      if (!res.ok) {
        setDeleteError(res.message);
        return;
      }
      const deletedName = deleteTarget.name;
      const deletedRegion = deleteTarget.region;
      const nextLoc = db.locations.find((l) => l.id !== deleteTarget.id);
      setSelectedId(nextLoc?.id ?? "");
      setDeleteTarget(null);
      setSavedInfo({
        title: "Lokasi dihapus",
        description: `Lokasi ${deletedName} (${deletedRegion}) berhasil dihapus dari daftar.`,
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
            Lokasi & radius
          </h1>
          <p className="mt-1 text-[14px] text-text-secondary">
            Tentukan batas presensi untuk setiap lokasi penugasan.
          </p>
        </div>
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4" />
          Tambah lokasi
        </Button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Daftar lokasi */}
        <div className="xl:col-span-4 rounded-[14px] border border-border-default bg-white p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-[15px] font-bold text-brand-navy mb-3.5 px-1">
              Lokasi aktif ({db.locations.filter((l) => l.isActive).length})
            </h2>
            <div className="space-y-2">
              {db.locations.map((loc) => {
                const isSelected = loc.id === selected?.id;
                return (
                  <button
                    key={loc.id}
                    type="button"
                    onClick={() => setSelectedId(loc.id)}
                    className={cn(
                      "w-full flex items-center justify-between gap-3 rounded-[10px] border px-4 py-3.5 text-left transition-colors cursor-pointer",
                      isSelected
                        ? "border-action-blue/35 bg-highlight"
                        : "border-transparent hover:bg-surface-subtle"
                    )}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {loc.id === "loc-kantor-pusat" ? (
                        <Building2
                          className={cn(
                            "h-[18px] w-[18px] mt-0.5 shrink-0",
                            isSelected ? "text-action-blue" : "text-text-muted"
                          )}
                        />
                      ) : (
                        <MapPin
                          className={cn(
                            "h-[18px] w-[18px] mt-0.5 shrink-0",
                            isSelected ? "text-action-blue" : "text-text-muted"
                          )}
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-brand-navy truncate">
                          {loc.name}
                        </p>
                        <p className="text-[12px] text-text-secondary">
                          {loc.region} · {loc.radiusMeters} m
                        </p>
                      </div>
                    </div>
                    <Eye className="h-4 w-4 text-text-subtle shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-8 border-t border-border-default pt-4 text-[12px] leading-[18px] text-text-muted px-1">
            Peserta mengikuti radius lokasi penugasan yang berlaku pada tanggal presensi.
          </p>
        </div>

        {/* Detail lokasi */}
        {selected && (
          <div className="xl:col-span-8 rounded-[14px] border border-border-default bg-white p-6 flex flex-col">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-[18px] font-bold text-brand-navy">
                {selected.name}
              </h2>
              <ActiveFlagBadge isActive={selected.isActive} />
            </div>

            <RadiusMapIllustration
              radiusMeters={selected.radiusMeters}
              lat={selected.lat}
              lng={selected.lng}
              label={`${selected.name} · ${selected.radiusMeters} m`}
              heightClass="h-[250px]"
            />

            <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 text-[14px]">
              <div>
                <p className="text-[12px] text-text-muted">Kabupaten / kota</p>
                <p className="mt-0.5 font-semibold text-brand-navy">
                  {selected.region}
                </p>
              </div>
              <div>
                <p className="text-[12px] text-text-muted">Radius presensi</p>
                <p className="mt-0.5 font-semibold text-brand-navy tabular-nums">
                  {selected.radiusMeters} meter
                </p>
              </div>
              <div>
                <p className="text-[12px] text-text-muted">Lintang</p>
                <p className="mt-0.5 font-semibold text-brand-navy tabular-nums">
                  {selected.lat.toFixed(6)}
                </p>
              </div>
              <div>
                <p className="text-[12px] text-text-muted">Bujur</p>
                <p className="mt-0.5 font-semibold text-brand-navy tabular-nums">
                  {selected.lng.toFixed(6)}
                </p>
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-border-default flex items-center justify-end gap-2.5">
              <Button
                variant="destructiveOutline"
                onClick={() => {
                  setDeleteError(null);
                  setDeleteTarget(selected);
                }}
              >
                <Trash2 className="h-4 w-4" />
                Hapus lokasi
              </Button>
              <Button onClick={() => openEdit(selected)}>
                <Pencil className="h-4 w-4" />
                Edit lokasi
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Tambah / Edit Lokasi */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-[580px]">
          <form onSubmit={handleSave}>
            <DialogHeader>
              <DialogTitle>
                {editingId ? "Edit lokasi" : "Tambah lokasi"}
              </DialogTitle>
            </DialogHeader>
            <div className="px-6 py-5 space-y-4 max-h-[72vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="loc-name">Nama lokasi</Label>
                  <Input
                    id="loc-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Kantor Pusat"
                    required
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="loc-region">Kabupaten / kota</Label>
                  <Input
                    id="loc-region"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    placeholder="Pangkalpinang"
                    required
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label>Pilih titik lokasi di peta</Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={locatingGps}
                      onClick={handleUseCurrentGps}
                    >
                      {locatingGps ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Crosshair className="h-3.5 w-3.5" />
                      )}
                      {locatingGps ? "Mengambil GPS..." : "Gunakan GPS saya"}
                    </Button>
                  </div>
                  {modalOpen && (
                    <LocationPickerMap
                      lat={Number(lat)}
                      lng={Number(lng)}
                      radiusMeters={Number(radius)}
                      panTrigger={panTrigger}
                      onChange={(nextLat, nextLng) => {
                        setLat(nextLat.toFixed(6));
                        setLng(nextLng.toFixed(6));
                        setGpsNotice(null);
                      }}
                    />
                  )}
                  <p className="text-[12px] text-text-muted">
                    {gpsNotice ??
                      "Klik di peta atau geser pin biru untuk mengisi lintang & bujur otomatis."}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="loc-lat">Lintang</Label>
                  <Input
                    id="loc-lat"
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    placeholder="-2.114520"
                    className="tabular-nums"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="loc-lng">Bujur</Label>
                  <Input
                    id="loc-lng"
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                    placeholder="106.109410"
                    className="tabular-nums"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="loc-rad">Radius (meter)</Label>
                  <Input
                    id="loc-rad"
                    type="number"
                    min={1}
                    value={radius}
                    onChange={(e) => setRadius(e.target.value)}
                    className="tabular-nums"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Status lokasi</Label>
                  <Select
                    value={status}
                    onValueChange={(v) => setStatus(v as "aktif" | "nonaktif")}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="aktif">Aktif</SelectItem>
                      <SelectItem value="nonaktif">Nonaktif</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <p className="rounded-[8px] bg-surface-subtle px-3.5 py-2.5 text-[12px] text-text-secondary">
                Batas presensi: gunakan koordinat yang valid (-90 s.d. 90, -180 s.d. 180) dan radius lebih dari nol. Perubahan berlaku mulai hari kerja berikutnya.
              </p>

              {formError && (
                <p className="rounded-[8px] bg-status-danger-bg px-3.5 py-2.5 text-[13px] text-[#c93b2f]">
                  {formError}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setModalOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {saving ? "Menyimpan..." : "Simpan lokasi"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Pop-up Lokasi Tersimpan */}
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
                Kembali ke daftar
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Konfirmasi Hapus Lokasi */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(v) => {
          if (!v) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogContent className="max-w-[460px]">
          {deleteTarget && (
            <>
              <DialogHeader>
                <DialogTitle>Hapus lokasi?</DialogTitle>
              </DialogHeader>
              <div className="px-6 py-5 space-y-4">
                <p className="text-[14px] leading-[22px] text-text-secondary">
                  Lokasi{" "}
                  <span className="font-semibold text-brand-navy">
                    {deleteTarget.name}
                  </span>{" "}
                  ({deleteTarget.region}) akan dihapus dari daftar lokasi presensi dan dicatat pada log audit.
                </p>
                {deleteError && (
                  <p className="rounded-[8px] bg-status-danger-bg px-3.5 py-2.5 text-[13px] font-medium text-[#c93b2f]">
                    {deleteError}
                  </p>
                )}
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={deleting}
                  onClick={() => {
                    setDeleteTarget(null);
                    setDeleteError(null);
                  }}
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleting}
                  onClick={handleConfirmDelete}
                >
                  {deleting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  {deleting ? "Menghapus..." : "Hapus lokasi"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

