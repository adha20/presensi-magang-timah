"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  ChevronRight,
  ContactRound,
  Plus,
  Search,
  UserRoundPlus,
} from "lucide-react";
import { toast } from "sonner";
import { useAppStore } from "@/components/providers/app-store-provider";
import {
  formatRentangPeriode,
  formatRentangPeriodePanjang,
  formatTanggalPanjang,
} from "@/lib/utils";
import { getReadOnlyStartDate } from "@/lib/attendance-rules";
import { UserAvatar } from "@/components/shared/user-avatar";
import { AccessStatusBadge } from "@/components/shared/status-badge";
import { DataPagination } from "@/components/shared/data-pagination";
import { AddInternModal } from "@/components/admin/add-intern-modal";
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

export default function AdminAccountsPage() {
  const { db, todayWib, inviteMentor, updateInternshipPeriod } = useAppStore();
  const [tab, setTab] = useState<"intern" | "mentor">("intern");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 7;

  const [addInternOpen, setAddInternOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [detailInternId, setDetailInternId] = useState<string | null>(null);
  const [editPeriodId, setEditPeriodId] = useState<string | null>(null);

  // Invite mentor state
  const [mentorName, setMentorName] = useState("");
  const [mentorEmail, setMentorEmail] = useState("");
  const [mentorPassword, setMentorPassword] = useState("");
  const [mentorUnit, setMentorUnit] = useState(db.units[0]?.id ?? "");
  const [submittingInvite, setSubmittingInvite] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // Edit period state
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [submittingPeriod, setSubmittingPeriod] = useState(false);
  const [periodError, setPeriodError] = useState<string | null>(null);

  useEffect(() => {
    if (!mentorUnit && db.units[0]?.id) {
      setMentorUnit(db.units[0].id);
    }
  }, [db.units, mentorUnit]);

  const interns = useMemo(() => {
    const unitMap = new Map(db.units.map((u) => [u.id, u]));
    const userMap = new Map(db.users.map((u) => [u.id, u]));
    const locMap = new Map(db.locations.map((l) => [l.id, l]));

    let list = db.users
      .filter((u) => u.role === "intern")
      .map((u) => {
        const ip = db.internships.find((i) => i.internId === u.id);
        const mentor = ip ? userMap.get(ip.mentorId) : undefined;
        const unit = unitMap.get(u.unitId);
        const todayAtt = db.attendanceDays.find(
          (d) => d.internId === u.id && d.date === todayWib
        );
        const todayLoc = locMap.get(
          todayAtt?.locationId ?? ip?.baseLocationId ?? ""
        );
        return { user: u, internship: ip, mentor, unit, todayLoc };
      })
      .sort((a, b) =>
        (b.user.internCode ?? "").localeCompare(a.user.internCode ?? "")
      );

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (item) =>
          item.user.fullName.toLowerCase().includes(q) ||
          (item.user.internCode?.toLowerCase().includes(q) ?? false) ||
          (item.unit?.name.toLowerCase().includes(q) ?? false)
      );
    }
    return list;
  }, [db, search]);

  const mentors = useMemo(() => {
    const unitMap = new Map(db.units.map((u) => [u.id, u]));
    return db.users
      .filter((u) => u.role === "mentor")
      .map((u) => ({
        user: u,
        unit: unitMap.get(u.unitId),
        menteeCount: db.internships.filter((i) => i.mentorId === u.id && i.isActive)
          .length,
      }));
  }, [db]);

  const pagedInterns = interns.slice((page - 1) * pageSize, page * pageSize);
  const selectedDetail = interns.find((i) => i.user.id === detailInternId);
  const selectedEditIp = db.internships.find((i) => i.id === editPeriodId);
  const selectedEditIntern = selectedEditIp
    ? db.users.find((u) => u.id === selectedEditIp.internId)
    : undefined;

  const schedule = db.schedules[0];
  const readOnlyPreview =
    editEnd && schedule
      ? getReadOnlyStartDate(editEnd, schedule, db.holidays)
      : null;

  const openEditPeriod = (ipId: string, start: string, end: string) => {
    setEditPeriodId(ipId);
    setEditStart(start);
    setEditEnd(end);
    setPeriodError(null);
  };

  const handleSavePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPeriodId) return;
    setSubmittingPeriod(true);
    const res = await updateInternshipPeriod(editPeriodId, editStart, editEnd);
    setSubmittingPeriod(false);
    if (!res.ok) {
      setPeriodError(res.message);
      return;
    }
    toast.success("Periode magang berhasil diperbarui.");
    setEditPeriodId(null);
  };

  const handleInviteMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    setSubmittingInvite(true);
    const res = await inviteMentor({
      fullName: mentorName,
      email: mentorEmail,
      password: mentorPassword,
      unitId: mentorUnit,
    });
    setSubmittingInvite(false);
    if (!res.ok) {
      setInviteError(res.message);
      return;
    }
    toast.success("Akun mentor berhasil dibuat.");
    setInviteOpen(false);
    setMentorName("");
    setMentorEmail("");
    setMentorPassword("");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-bold leading-[40px] tracking-[-0.9px] text-brand-navy">
            Akun & periode
          </h1>
          <p className="mt-1 text-[14px] text-text-secondary">
            Kelola akses pengguna dan masa magang peserta.
          </p>
        </div>
        {tab === "intern" ? (
          <Button onClick={() => setAddInternOpen(true)}>
            <Plus className="h-4 w-4" />
            Tambah peserta
          </Button>
        ) : (
          <Button onClick={() => setInviteOpen(true)}>
            <UserRoundPlus className="h-4 w-4" />
            Undang mentor
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-6 border-b border-border-default">
        <button
          type="button"
          onClick={() => {
            setTab("intern");
            setPage(1);
          }}
          className={`pb-3 text-[14px] font-semibold border-b-2 transition-colors cursor-pointer ${
            tab === "intern"
              ? "border-action-blue text-action-blue"
              : "border-transparent text-text-secondary hover:text-brand-navy"
          }`}
        >
          Peserta ({db.users.filter((u) => u.role === "intern").length})
        </button>
        <button
          type="button"
          onClick={() => setTab("mentor")}
          className={`pb-3 text-[14px] font-semibold border-b-2 transition-colors cursor-pointer ${
            tab === "mentor"
              ? "border-action-blue text-action-blue"
              : "border-transparent text-text-secondary hover:text-brand-navy"
          }`}
        >
          Mentor ({mentors.length})
        </button>
      </div>

      {tab === "intern" ? (
        <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-border-default">
            <div className="relative w-full sm:w-[320px]">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <Input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama atau nomor peserta"
                className="h-[40px] pl-10"
              />
            </div>
            <Button variant="outline" asChild>
              <Link href="/admin/placements">
                <ContactRound className="h-4 w-4" />
                Atur penempatan
              </Link>
            </Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-default text-[12px] font-medium text-text-secondary">
                  <th className="px-6 py-3 font-medium">Nama peserta</th>
                  <th className="px-4 py-3 font-medium">Unit</th>
                  <th className="px-4 py-3 font-medium">Mentor</th>
                  <th className="px-4 py-3 font-medium">Periode magang</th>
                  <th className="px-4 py-3 font-medium">Akses</th>
                  <th className="w-10 px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default text-[14px]">
                {pagedInterns.map(({ user, internship, mentor, unit }) => (
                  <tr
                    key={user.id}
                    className="hover:bg-surface-subtle transition-colors"
                  >
                    <td className="px-6 py-3.5">
                      <button
                        type="button"
                        onClick={() => setDetailInternId(user.id)}
                        className="flex items-center gap-3 text-left cursor-pointer"
                      >
                        <UserAvatar name={user.fullName} seed={user.id} />
                        <div>
                          <p className="font-semibold text-text-primary leading-[19px]">
                            {user.fullName}
                          </p>
                          <p className="text-[12px] text-text-muted">
                            {user.internCode}
                          </p>
                        </div>
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-text-primary">
                      {unit?.name ?? "-"}
                    </td>
                    <td className="px-4 py-3.5 text-text-primary">
                      {mentor?.fullName ?? "-"}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {internship ? (
                        <button
                          type="button"
                          onClick={() =>
                            openEditPeriod(
                              internship.id,
                              internship.startDate,
                              internship.endDate
                            )
                          }
                          className="inline-flex items-center gap-1.5 text-text-primary hover:text-action-blue hover:underline cursor-pointer"
                          title="Klik untuk ubah periode magang"
                        >
                          {formatRentangPeriode(
                            internship.startDate,
                            internship.endDate
                          )}
                        </button>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <AccessStatusBadge status={user.accessStatus} />
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setDetailInternId(user.id)}
                        className="p-1 text-text-subtle hover:text-brand-navy cursor-pointer"
                        aria-label={`Detail ${user.fullName}`}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
                {pagedInterns.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-12 text-center text-[14px] text-text-muted"
                    >
                      Tidak ada peserta yang sesuai dengan pencarian.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <DataPagination
            currentPage={page}
            pageSize={pageSize}
            totalItems={interns.length}
            itemLabel="peserta"
            onPageChange={setPage}
          />
        </div>
      ) : (
        <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-border-default">
            <h2 className="text-[17px] font-bold text-brand-navy">Mentor aktif</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border-default text-[12px] font-medium text-text-secondary">
                  <th className="px-6 py-3 font-medium">Nama mentor</th>
                  <th className="px-4 py-3 font-medium">Unit</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Peserta</th>
                  <th className="px-4 py-3 font-medium">Akses</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default text-[14px]">
                {mentors.map(({ user, unit, menteeCount }) => (
                  <tr
                    key={user.id}
                    className="hover:bg-surface-subtle transition-colors"
                  >
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <UserAvatar name={user.fullName} seed={user.id} />
                        <span className="font-semibold text-text-primary">
                          {user.fullName}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-text-primary">
                      {unit?.name ?? "-"}
                    </td>
                    <td className="px-4 py-3.5 text-text-secondary">
                      {user.email}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-brand-navy tabular-nums">
                      {menteeCount}
                    </td>
                    <td className="px-4 py-3.5">
                      <AccessStatusBadge status={user.accessStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DataPagination
            currentPage={1}
            pageSize={20}
            totalItems={mentors.length}
            itemLabel="mentor"
            onPageChange={() => {}}
          />
        </div>
      )}

      {/* Modal Detail Peserta */}
      <Dialog
        open={Boolean(selectedDetail)}
        onOpenChange={(v) => !v && setDetailInternId(null)}
      >
        <DialogContent className="max-w-[520px]">
          {selectedDetail && (
            <>
              <DialogHeader>
                <DialogTitle>Detail peserta</DialogTitle>
              </DialogHeader>
              <div className="px-6 py-5 space-y-5">
                <div className="flex items-center gap-3.5">
                  <UserAvatar
                    name={selectedDetail.user.fullName}
                    seed={selectedDetail.user.id}
                    size="lg"
                  />
                  <div>
                    <p className="text-[17px] font-bold text-brand-navy">
                      {selectedDetail.user.fullName}
                    </p>
                    <p className="text-[13px] text-text-muted">
                      {selectedDetail.user.internCode} · {selectedDetail.user.email}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 rounded-[10px] border border-border-default bg-surface-subtle p-4 text-[13px]">
                  <div>
                    <p className="text-text-muted">Unit kerja</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {selectedDetail.unit?.name ?? "-"}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Mentor</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {selectedDetail.mentor?.fullName ?? "-"}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Lokasi hari ini</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {selectedDetail.todayLoc?.name ?? "-"}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Masa magang</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {selectedDetail.internship
                        ? formatRentangPeriodePanjang(
                            selectedDetail.internship.startDate,
                            selectedDetail.internship.endDate
                          )
                        : "-"}
                    </p>
                  </div>
                </div>

                <div className="rounded-[10px] bg-highlight/70 px-4 py-3 text-[12px] leading-[18px] text-text-secondary">
                  <p className="font-semibold text-brand-navy">
                    Akses setelah magang
                  </p>
                  <p className="mt-0.5">
                    Setelah masa kelonggaran satu hari kerja, peserta hanya dapat membaca riwayat dan jurnal tanpa dapat melakukan perubahan.
                  </p>
                </div>
              </div>
              <DialogFooter className="justify-between">
                {selectedDetail.internship ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      const ip = selectedDetail.internship!;
                      setDetailInternId(null);
                      openEditPeriod(ip.id, ip.startDate, ip.endDate);
                    }}
                  >
                    <Calendar className="h-4 w-4" />
                    Edit periode
                  </Button>
                ) : (
                  <div />
                )}
                <Button onClick={() => setDetailInternId(null)}>Tutup</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Edit Periode Magang */}
      <Dialog
        open={Boolean(selectedEditIp)}
        onOpenChange={(v) => !v && setEditPeriodId(null)}
      >
        <DialogContent className="max-w-[500px]">
          {selectedEditIp && (
            <form onSubmit={handleSavePeriod}>
              <DialogHeader>
                <DialogTitle>Edit periode magang</DialogTitle>
              </DialogHeader>
              <div className="px-6 py-5 space-y-4">
                {selectedEditIntern && (
                  <div className="flex items-center gap-3 rounded-[10px] bg-surface-subtle p-3.5">
                    <UserAvatar
                      name={selectedEditIntern.fullName}
                      seed={selectedEditIntern.id}
                    />
                    <div>
                      <p className="font-semibold text-brand-navy text-[14px]">
                        {selectedEditIntern.fullName}
                      </p>
                      <p className="text-[12px] text-text-muted">
                        {selectedEditIntern.internCode}
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="ep-start">Tanggal mulai</Label>
                    <Input
                      id="ep-start"
                      type="date"
                      value={editStart}
                      onChange={(e) => setEditStart(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ep-end">Tanggal selesai</Label>
                    <Input
                      id="ep-end"
                      type="date"
                      value={editEnd}
                      onChange={(e) => setEditEnd(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {readOnlyPreview && (
                  <p className="rounded-[8px] bg-highlight/70 px-3.5 py-2.5 text-[12px] text-text-secondary">
                    Akses hanya baca mulai{" "}
                    <span className="font-semibold text-brand-navy">
                      {formatTanggalPanjang(readOnlyPreview)}
                    </span>
                    , pukul 00.00 WIB.
                  </p>
                )}

                {periodError && (
                  <p className="rounded-[8px] bg-status-danger-bg px-3.5 py-2.5 text-[13px] text-[#c93b2f]">
                    {periodError}
                  </p>
                )}
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={submittingPeriod}
                  onClick={() => setEditPeriodId(null)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={submittingPeriod}>
                  {submittingPeriod ? "Menyimpan..." : "Simpan perubahan"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Undang Mentor */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-[500px]">
          <form onSubmit={handleInviteMentor}>
            <DialogHeader>
              <DialogTitle>Undang mentor</DialogTitle>
              <p className="text-[13px] text-text-secondary">
                Mentor akan menerima undangan melalui email.
              </p>
            </DialogHeader>
            <div className="px-6 py-5 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="im-name">Nama lengkap</Label>
                <Input
                  id="im-name"
                  value={mentorName}
                  onChange={(e) => setMentorName(e.target.value)}
                  placeholder="Rizki Saputra"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="im-email">Email</Label>
                <Input
                  id="im-email"
                  type="email"
                  value={mentorEmail}
                  onChange={(e) => setMentorEmail(e.target.value)}
                  placeholder="rizki.saputra@timah.example"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="im-password">Kata sandi awal</Label>
                <Input
                  id="im-password"
                  type="password"
                  minLength={8}
                  value={mentorPassword}
                  onChange={(e) => setMentorPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Unit kerja</Label>
                  <Select value={mentorUnit} onValueChange={setMentorUnit}>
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
                  <Label>Peran</Label>
                  <Input value="Mentor" disabled />
                </div>
              </div>
              {inviteError && (
                <p className="rounded-[8px] bg-status-danger-bg px-3.5 py-2.5 text-[13px] text-[#c93b2f]">
                  {inviteError}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={submittingInvite}
                onClick={() => setInviteOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={submittingInvite}>
                {submittingInvite ? "Menyimpan..." : "Buat akun mentor"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AddInternModal open={addInternOpen} onOpenChange={setAddInternOpen} />
    </div>
  );
}

