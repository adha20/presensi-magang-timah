"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  ContactRound,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserRoundPlus,
} from "lucide-react";
import type { AccountAccessStatus, UserProfile } from "@/types/domain";
import { useAppStore } from "@/components/providers/app-store-provider";
import { APP_CONFIG } from "@/lib/config";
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
  const {
    db,
    inviteMentor,
    updateInternshipPeriod,
    updateIntern,
    updateMentor,
    deleteIntern,
    deleteMentor,
  } = useAppStore();
  const [tab, setTab] = useState<"intern" | "mentor">("intern");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 7;

  const [addInternOpen, setAddInternOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [detailInternId, setDetailInternId] = useState<string | null>(null);
  const [editPeriodId, setEditPeriodId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    name: string;
    role: "intern" | "mentor";
    codeOrEmail: string;
  } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [successDialog, setSuccessDialog] = useState<{
    title: string;
    description: string;
  } | null>(null);

  // Invite mentor state
  const [mentorName, setMentorName] = useState("");
  const [mentorEmail, setMentorEmail] = useState("");
  const [mentorUnit, setMentorUnit] = useState(db.units[0]?.id ?? "");
  const [mentorPassword, setMentorPassword] = useState("");
  const [showMentorPassword, setShowMentorPassword] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  React.useEffect(() => {
    if ((!mentorUnit || !db.units.some((u) => u.id === mentorUnit)) && db.units[0]) {
      setMentorUnit(db.units[0].id);
    }
  }, [db.units, mentorUnit]);

  // Edit period state
  const [editStart, setEditStart] = useState("");
  const [editEnd, setEditEnd] = useState("");
  const [periodError, setPeriodError] = useState<string | null>(null);

  // Edit account state
  const [editAccountTarget, setEditAccountTarget] = useState<UserProfile | null>(
    null
  );
  const [editAccName, setEditAccName] = useState("");
  const [editAccEmail, setEditAccEmail] = useState("");
  const [editAccCode, setEditAccCode] = useState("");
  const [editAccUnit, setEditAccUnit] = useState("");
  const [editAccStatus, setEditAccStatus] =
    useState<AccountAccessStatus>("aktif");
  const [editAccPassword, setEditAccPassword] = useState("");
  const [showEditAccPassword, setShowEditAccPassword] = useState(false);
  const [editAccError, setEditAccError] = useState<string | null>(null);
  const [savingPeriod, setSavingPeriod] = useState(false);
  const [invitingMentor, setInvitingMentor] = useState(false);
  const [savingAccount, setSavingAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);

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
          (d) =>
            d.internId === u.id && d.date === APP_CONFIG.SIMULATION_TODAY_WIB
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
    setSavingPeriod(true);
    try {
      const res = await updateInternshipPeriod(editPeriodId, editStart, editEnd);
      if (!res.ok) {
        setPeriodError(res.message);
        return;
      }
      setEditPeriodId(null);
      setSuccessDialog({
        title: "Periode diperbarui",
        description: "Periode magang peserta berhasil diperbarui.",
      });
    } finally {
      setSavingPeriod(false);
    }
  };

  const handleInviteMentor = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    setInvitingMentor(true);
    try {
      const res = await inviteMentor({
        fullName: mentorName,
        email: mentorEmail,
        unitId: mentorUnit,
        password: mentorPassword,
      });
      if (!res.ok) {
        setInviteError(res.message);
        return;
      }
      const createdMentorName = mentorName.trim();
      setInviteOpen(false);
      setMentorName("");
      setMentorEmail("");
      setMentorPassword("");
      setShowMentorPassword(false);
      setSuccessDialog({
        title: "Akun mentor dibuat",
        description: `Akun mentor untuk ${createdMentorName} berhasil ditambahkan.`,
      });
    } finally {
      setInvitingMentor(false);
    }
  };

  const openEditAccount = (user: UserProfile) => {
    setEditAccountTarget(user);
    setEditAccName(user.fullName);
    setEditAccEmail(user.email);
    setEditAccCode(user.internCode ?? "");
    setEditAccUnit(user.unitId);
    setEditAccStatus(user.accessStatus);
    setEditAccPassword("");
    setShowEditAccPassword(false);
    setEditAccError(null);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAccountTarget) return;
    setEditAccError(null);
    setSavingAccount(true);
    try {
      const res =
        editAccountTarget.role === "intern"
          ? await updateIntern({
              internId: editAccountTarget.id,
              fullName: editAccName,
              email: editAccEmail,
              unitId: editAccUnit,
              internCode: editAccCode,
              accessStatus: editAccStatus,
              newPassword: editAccPassword || undefined,
            })
          : await updateMentor({
              mentorId: editAccountTarget.id,
              fullName: editAccName,
              email: editAccEmail,
              unitId: editAccUnit,
              accessStatus: editAccStatus,
              newPassword: editAccPassword || undefined,
            });
      if (!res.ok) {
        setEditAccError(res.message);
        return;
      }
      setEditAccountTarget(null);
      setSuccessDialog({
        title: "Akun diperbarui",
        description: res.message ?? "Data akun berhasil diperbarui.",
      });
    } finally {
      setSavingAccount(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    setDeletingAccount(true);
    try {
      const res =
        deleteTarget.role === "intern"
          ? await deleteIntern(deleteTarget.id)
          : await deleteMentor(deleteTarget.id);
      if (!res.ok) {
        setDeleteError(res.message);
        return;
      }
      const removedName = deleteTarget.name;
      const removedRole = deleteTarget.role;
      setDeleteTarget(null);
      if (removedRole === "intern") {
        const remaining = interns.length - 1;
        const maxPage = Math.max(1, Math.ceil(remaining / pageSize));
        if (page > maxPage) setPage(maxPage);
      }
      setSuccessDialog({
        title: `Akun ${removedRole === "intern" ? "peserta" : "mentor"} dihapus`,
        description: `Akun ${removedName} berhasil dihapus dari daftar.`,
      });
    } finally {
      setDeletingAccount(false);
    }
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
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditAccount(user)}
                          className="p-1.5 rounded-[6px] text-text-subtle hover:bg-highlight hover:text-action-blue transition-colors cursor-pointer"
                          aria-label={`Edit ${user.fullName}`}
                          title="Edit akun peserta"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget({
                              id: user.id,
                              name: user.fullName,
                              role: "intern",
                              codeOrEmail: user.internCode ?? user.email,
                            });
                          }}
                          className="p-1.5 rounded-[6px] text-text-subtle hover:bg-status-danger-bg hover:text-[#c93b2f] transition-colors cursor-pointer"
                          aria-label={`Hapus ${user.fullName}`}
                          title="Hapus akun peserta"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailInternId(user.id)}
                          className="p-1.5 text-text-subtle hover:text-brand-navy cursor-pointer"
                          aria-label={`Detail ${user.fullName}`}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      </div>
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
                  <th className="w-24 px-4 py-3 text-right font-medium">Aksi</th>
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
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditAccount(user)}
                          className="p-1.5 rounded-[6px] text-text-subtle hover:bg-highlight hover:text-action-blue transition-colors cursor-pointer"
                          aria-label={`Edit ${user.fullName}`}
                          title="Edit akun mentor"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget({
                              id: user.id,
                              name: user.fullName,
                              role: "mentor",
                              codeOrEmail: user.email,
                            });
                          }}
                          className="p-1.5 rounded-[6px] text-text-subtle hover:bg-status-danger-bg hover:text-[#c93b2f] transition-colors cursor-pointer"
                          aria-label={`Hapus ${user.fullName}`}
                          title="Hapus akun mentor"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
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
                  disabled={savingPeriod}
                  onClick={() => setEditPeriodId(null)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={savingPeriod}>
                  {savingPeriod && <Loader2 className="h-4 w-4 animate-spin" />}
                  {savingPeriod ? "Menyimpan..." : "Simpan perubahan"}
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
                <div className="relative">
                  <Input
                    id="im-password"
                    type={showMentorPassword ? "text" : "password"}
                    value={mentorPassword}
                    onChange={(e) => setMentorPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="pr-11"
                    required
                    minLength={8}
                  />
                  <button
                    type="button"
                    onClick={() => setShowMentorPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-text-muted hover:text-brand-navy cursor-pointer"
                    aria-label={showMentorPassword ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
                  >
                    {showMentorPassword ? (
                      <EyeOff className="h-[18px] w-[18px]" />
                    ) : (
                      <Eye className="h-[18px] w-[18px]" />
                    )}
                  </button>
                </div>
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
                disabled={invitingMentor}
                onClick={() => setInviteOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={invitingMentor}>
                {invitingMentor && <Loader2 className="h-4 w-4 animate-spin" />}
                {invitingMentor ? "Menyimpan..." : "Kirim undangan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Edit Akun Peserta / Mentor */}
      <Dialog
        open={Boolean(editAccountTarget)}
        onOpenChange={(v) => {
          if (!v) {
            setEditAccountTarget(null);
            setEditAccError(null);
          }
        }}
      >
        <DialogContent className="max-w-[500px]">
          {editAccountTarget && (
            <form onSubmit={handleSaveAccount}>
              <DialogHeader>
                <DialogTitle>
                  Edit akun{" "}
                  {editAccountTarget.role === "intern" ? "peserta" : "mentor"}
                </DialogTitle>
              </DialogHeader>
              <div className="px-6 py-5 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="ea-name">Nama lengkap</Label>
                  <Input
                    id="ea-name"
                    value={editAccName}
                    onChange={(e) => setEditAccName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ea-email">Email</Label>
                  <Input
                    id="ea-email"
                    type="email"
                    value={editAccEmail}
                    onChange={(e) => setEditAccEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ea-password">Kata sandi baru (opsional)</Label>
                  <div className="relative">
                    <Input
                      id="ea-password"
                      type={showEditAccPassword ? "text" : "password"}
                      value={editAccPassword}
                      onChange={(e) => setEditAccPassword(e.target.value)}
                      placeholder="Kosongkan jika tidak ingin mengubah"
                      className="pr-11"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditAccPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-text-muted hover:text-brand-navy cursor-pointer"
                      aria-label={showEditAccPassword ? "Sembunyikan kata sandi" : "Lihat kata sandi"}
                    >
                      {showEditAccPassword ? (
                        <EyeOff className="h-[18px] w-[18px]" />
                      ) : (
                        <Eye className="h-[18px] w-[18px]" />
                      )}
                    </button>
                  </div>
                  <p className="text-[12px] text-text-muted">
                    Minimal 8 karakter jika diisi. Kata sandi lama tidak ditampilkan dan tidak dicatat pada log audit.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {editAccountTarget.role === "intern" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="ea-code">Nomor peserta</Label>
                      <Input
                        id="ea-code"
                        value={editAccCode}
                        onChange={(e) => setEditAccCode(e.target.value)}
                        required
                      />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label>Unit kerja</Label>
                    <Select value={editAccUnit} onValueChange={setEditAccUnit}>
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
                    <Label>Status akses</Label>
                    <Select
                      value={editAccStatus}
                      onValueChange={(v) =>
                        setEditAccStatus(v as AccountAccessStatus)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="aktif">Aktif</SelectItem>
                        <SelectItem value="kelonggaran">Kelonggaran</SelectItem>
                        <SelectItem value="hanya_baca">Hanya baca</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {editAccError && (
                  <p className="rounded-[8px] bg-status-danger-bg px-3.5 py-2.5 text-[13px] font-medium text-[#c93b2f]">
                    {editAccError}
                  </p>
                )}
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingAccount}
                  onClick={() => {
                    setEditAccountTarget(null);
                    setEditAccError(null);
                  }}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={savingAccount}>
                  {savingAccount && <Loader2 className="h-4 w-4 animate-spin" />}
                  {savingAccount ? "Menyimpan..." : "Simpan perubahan"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Konfirmasi Hapus Akun */}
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
                <DialogTitle>
                  Hapus akun {deleteTarget.role === "intern" ? "peserta" : "mentor"}?
                </DialogTitle>
              </DialogHeader>
              <div className="px-6 py-5 space-y-4">
                <p className="text-[14px] leading-[22px] text-text-secondary">
                  Akun{" "}
                  <span className="font-semibold text-brand-navy">
                    {deleteTarget.name}
                  </span>{" "}
                  ({deleteTarget.codeOrEmail}) akan dihapus dari daftar{" "}
                  {deleteTarget.role === "intern" ? "peserta magang" : "mentor"} dan dicatat pada log audit.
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
                  disabled={deletingAccount}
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
                  disabled={deletingAccount}
                  onClick={handleConfirmDelete}
                >
                  {deletingAccount ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                  {deletingAccount ? "Menghapus..." : "Hapus akun"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Pop-up Berhasil (di tengah layar) */}
      <Dialog
        open={Boolean(successDialog)}
        onOpenChange={(v) => !v && setSuccessDialog(null)}
      >
        <DialogContent className="max-w-[440px]">
          {successDialog && (
            <div className="px-8 py-9 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-success-bg text-status-success">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <DialogTitle className="mt-4 text-[19px] font-bold text-brand-navy">
                {successDialog.title}
              </DialogTitle>
              <p className="mt-1.5 text-[14px] leading-[21px] text-text-secondary">
                {successDialog.description}
              </p>
              <Button
                className="mt-6 min-w-[150px]"
                onClick={() => setSuccessDialog(null)}
              >
                Kembali ke daftar
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AddInternModal open={addInternOpen} onOpenChange={setAddInternOpen} />
    </div>
  );
}

