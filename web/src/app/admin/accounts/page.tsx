"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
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
  X,
} from "lucide-react";
import type { AccountAccessStatus, UserProfile } from "@/types/domain";
import { useAppStore } from "@/components/providers/app-store-provider";
import { apiRequest } from "@/lib/web-api-adapter";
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

interface ApiUserRow {
  id: string;
  full_name: string;
  email: string;
  role: "intern" | "mentor" | "admin";
  unit_id: string | null;
  intern_code: string | null;
  is_active: boolean;
  unit?: { id: string; code: string; name: string } | null;
  internship?: {
    id: string;
    intern_id: string;
    mentor_id: string;
    unit_id: string;
    base_location_id: string;
    start_date: string;
    end_date: string;
    mentor?: { id: string; full_name: string } | null;
    unit?: { id: string; code: string; name: string } | null;
    base_location?: { id: string; name: string } | null;
  } | null;
  mentee_count?: number;
}

interface UsersPageResponse {
  items: ApiUserRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  counts: {
    intern: number;
    mentor: number;
  };
}

interface InternListItem {
  user: UserProfile;
  internship: {
    id: string;
    startDate: string;
    endDate: string;
    mentorName: string;
    unitName: string;
    baseLocationName: string;
  } | null;
  unitName: string;
}

interface MentorListItem {
  user: UserProfile;
  unitName: string;
  menteeCount: number;
}

function mapApiRowToIntern(
  row: ApiUserRow,
  accessStatusMap: Map<string, AccountAccessStatus>
): InternListItem {
  const unitName = row.unit?.name ?? row.internship?.unit?.name ?? "-";
  return {
    user: {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      role: row.role,
      unitId: row.unit_id ?? "",
      internCode: row.intern_code ?? undefined,
      isActive: row.is_active,
      accessStatus: accessStatusMap.get(row.id) ?? "aktif",
    },
    internship: row.internship
      ? {
          id: row.internship.id,
          startDate: row.internship.start_date,
          endDate: row.internship.end_date,
          mentorName: row.internship.mentor?.full_name ?? "-",
          unitName: row.internship.unit?.name ?? unitName,
          baseLocationName: row.internship.base_location?.name ?? "-",
        }
      : null,
    unitName,
  };
}

function mapApiRowToMentor(row: ApiUserRow): MentorListItem {
  return {
    user: {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      role: row.role,
      unitId: row.unit_id ?? "",
      isActive: row.is_active,
      accessStatus: "aktif",
    },
    unitName: row.unit?.name ?? "-",
    menteeCount: row.mentee_count ?? 0,
  };
}

function TableSkeletonRows({
  rows,
  mode,
}: {
  rows: number;
  mode: "intern" | "mentor";
}) {
  return (
    <>
      {Array.from({ length: rows }).map((_, idx) => (
        <tr key={`skel-${mode}-${idx}`} className="animate-pulse">
          <td className="px-6 py-3.5">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 shrink-0 rounded-full bg-surface-subtle" />
              <div className="space-y-1.5">
                <div className="h-3.5 w-32 rounded bg-surface-subtle" />
                {mode === "intern" && (
                  <div className="h-2.5 w-16 rounded bg-surface-subtle" />
                )}
              </div>
            </div>
          </td>
          <td className="px-4 py-3.5">
            <div className="h-3.5 w-24 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-3.5 w-28 rounded bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5">
            <div
              className={`h-3.5 rounded bg-surface-subtle ${
                mode === "intern" ? "w-28" : "w-10"
              }`}
            />
          </td>
          <td className="px-4 py-3.5">
            <div className="h-6 w-16 rounded-full bg-surface-subtle" />
          </td>
          <td className="px-4 py-3.5 text-right">
            <div className="ml-auto h-4 w-16 rounded bg-surface-subtle" />
          </td>
        </tr>
      ))}
    </>
  );
}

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
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState("all");
  const [mentorFilter, setMentorFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Server-side pagination state & cache
  const [pageData, setPageData] = useState<UsersPageResponse | null>(null);
  const [tableLoading, setTableLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const pageCacheRef = useRef<Map<string, UsersPageResponse>>(new Map());
  const activeReqIdRef = useRef(0);

  const [addInternOpen, setAddInternOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [detailIntern, setDetailIntern] = useState<InternListItem | null>(null);
  const [editPeriodTarget, setEditPeriodTarget] = useState<{
    internshipId: string;
    intern: UserProfile;
    startDate: string;
    endDate: string;
  } | null>(null);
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

  useEffect(() => {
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

  // Debounce pencarian 300ms supaya tidak menembak Supabase per huruf
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadUsersPage = useCallback(
    async (
      targetTab: "intern" | "mentor",
      targetPage: number,
      targetSearch: string,
      targetUnit: string,
      targetMentor: string,
      targetStatus: string,
      options?: { bypassCache?: boolean }
    ) => {
      const cacheKey = `${targetTab}|${targetPage}|${targetSearch.toLowerCase()}|${targetUnit}|${
        targetTab === "intern" ? targetMentor : "all"
      }|${targetStatus}`;
      if (!options?.bypassCache) {
        const cached = pageCacheRef.current.get(cacheKey);
        if (cached) {
          setPageData(cached);
          setFetchError(null);
          setTableLoading(false);
          return;
        }
      }

      const reqId = ++activeReqIdRef.current;
      setTableLoading(true);
      setFetchError(null);
      try {
        const sp = new URLSearchParams({
          role: targetTab,
          page: String(targetPage),
          pageSize: String(pageSize),
        });
        if (targetSearch) sp.set("search", targetSearch);
        if (targetUnit !== "all") sp.set("unitId", targetUnit);
        if (targetTab === "intern" && targetMentor !== "all") {
          sp.set("mentorId", targetMentor);
        }
        if (targetStatus !== "all") sp.set("status", targetStatus);

        const res = await apiRequest<UsersPageResponse>(
          `/api/v1/admin/users?${sp.toString()}`
        );
        if (reqId !== activeReqIdRef.current) return;
        pageCacheRef.current.set(cacheKey, res);
        setPageData(res);
      } catch (err) {
        if (reqId !== activeReqIdRef.current) return;
        setFetchError(
          (err as Error).message || "Gagal memuat daftar akun dari server."
        );
      } finally {
        if (reqId === activeReqIdRef.current) {
          setTableLoading(false);
        }
      }
    },
    [pageSize]
  );

  useEffect(() => {
    void loadUsersPage(
      tab,
      page,
      debouncedSearch,
      unitFilter,
      mentorFilter,
      statusFilter
    );
  }, [tab, page, debouncedSearch, unitFilter, mentorFilter, statusFilter, loadUsersPage]);

  const invalidateAndReload = useCallback(
    async (nextPage?: number) => {
      pageCacheRef.current.clear();
      const targetPage = nextPage ?? page;
      if (targetPage !== page) {
        setPage(targetPage);
      } else {
        await loadUsersPage(
          tab,
          targetPage,
          debouncedSearch,
          unitFilter,
          mentorFilter,
          statusFilter,
          { bypassCache: true }
        );
      }
    },
    [debouncedSearch, loadUsersPage, mentorFilter, page, statusFilter, tab, unitFilter]
  );

  const mentorOptions = React.useMemo(
    () =>
      db.users
        .filter((u) => u.role === "mentor")
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [db.users]
  );

  const hasActiveFilter =
    unitFilter !== "all" ||
    statusFilter !== "all" ||
    (tab === "intern" && mentorFilter !== "all");

  const resetFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setUnitFilter("all");
    setMentorFilter("all");
    setStatusFilter("all");
    setPage(1);
  };

  const accessStatusMap = React.useMemo(
    () => new Map(db.users.map((u) => [u.id, u.accessStatus])),
    [db.users]
  );

  const pagedInterns: InternListItem[] =
    tab === "intern"
      ? (pageData?.items ?? []).map((row) =>
          mapApiRowToIntern(row, accessStatusMap)
        )
      : [];

  const pagedMentors: MentorListItem[] =
    tab === "mentor"
      ? (pageData?.items ?? []).map((row) => mapApiRowToMentor(row))
      : [];

  const internCount =
    pageData?.counts.intern ?? db.users.filter((u) => u.role === "intern").length;
  const mentorCount =
    pageData?.counts.mentor ?? db.users.filter((u) => u.role === "mentor").length;
  const totalItems = pageData?.pagination.total ?? 0;

  const schedule = db.schedules[0];
  const readOnlyPreview =
    editEnd && schedule
      ? getReadOnlyStartDate(editEnd, schedule, db.holidays)
      : null;

  const openEditPeriod = (
    internshipId: string,
    intern: UserProfile,
    start: string,
    end: string
  ) => {
    setEditPeriodTarget({
      internshipId,
      intern,
      startDate: start,
      endDate: end,
    });
    setEditStart(start);
    setEditEnd(end);
    setPeriodError(null);
  };

  const handleSavePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPeriodTarget) return;
    setSavingPeriod(true);
    try {
      const res = await updateInternshipPeriod(
        editPeriodTarget.internshipId,
        editStart,
        editEnd
      );
      if (!res.ok) {
        setPeriodError(res.message);
        return;
      }
      setEditPeriodTarget(null);
      await invalidateAndReload();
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
      await invalidateAndReload(1);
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
      await invalidateAndReload();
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
      const remaining = Math.max(0, totalItems - 1);
      const maxPage = Math.max(1, Math.ceil(remaining / pageSize));
      await invalidateAndReload(page > maxPage ? maxPage : page);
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
            Tambah mentor
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-6 border-b border-border-default">
        <button
          type="button"
          onClick={() => {
            if (tab === "intern") return;
            setTab("intern");
            setMentorFilter("all");
            setPage(1);
          }}
          className={`pb-3 text-[14px] font-semibold border-b-2 transition-colors cursor-pointer ${
            tab === "intern"
              ? "border-action-blue text-action-blue"
              : "border-transparent text-text-secondary hover:text-brand-navy"
          }`}
        >
          Peserta ({internCount})
        </button>
        <button
          type="button"
          onClick={() => {
            if (tab === "mentor") return;
            setTab("mentor");
            setMentorFilter("all");
            setPage(1);
          }}
          className={`pb-3 text-[14px] font-semibold border-b-2 transition-colors cursor-pointer ${
            tab === "mentor"
              ? "border-action-blue text-action-blue"
              : "border-transparent text-text-secondary hover:text-brand-navy"
          }`}
        >
          Mentor ({mentorCount})
        </button>
      </div>

      {tab === "intern" ? (
        <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-border-default">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative w-full sm:w-[260px]">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Cari nama atau nomor peserta"
                  className="h-[38px] pl-10"
                />
              </div>

              <Select
                value={unitFilter}
                onValueChange={(val) => {
                  setUnitFilter(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="h-[38px] w-[170px] text-[13px]">
                  <SelectValue placeholder="Semua unit" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua unit</SelectItem>
                  {db.units.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={mentorFilter}
                onValueChange={(val) => {
                  setMentorFilter(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="h-[38px] w-[175px] text-[13px]">
                  <SelectValue placeholder="Semua mentor" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua mentor</SelectItem>
                  {mentorOptions.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={statusFilter}
                onValueChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="h-[38px] w-[140px] text-[13px]">
                  <SelectValue placeholder="Semua status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua status</SelectItem>
                  <SelectItem value="active">Aktif</SelectItem>
                  <SelectItem value="inactive">Nonaktif</SelectItem>
                </SelectContent>
              </Select>

              {hasActiveFilter && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-[38px] px-2.5 text-[13px] text-text-secondary"
                  onClick={resetFilters}
                >
                  <X className="h-3.5 w-3.5" />
                  Reset
                </Button>
              )}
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
                {tableLoading ? (
                  <TableSkeletonRows rows={pageSize} mode="intern" />
                ) : fetchError ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-12 text-center text-[14px] text-[#c93b2f]"
                    >
                      {fetchError}
                    </td>
                  </tr>
                ) : pagedInterns.length > 0 ? (
                  pagedInterns.map((item) => {
                    const { user, internship, unitName } = item;
                    return (
                      <tr
                        key={user.id}
                        className="hover:bg-surface-subtle transition-colors"
                      >
                        <td className="px-6 py-3.5">
                          <button
                            type="button"
                            onClick={() => setDetailIntern(item)}
                            className="flex items-center gap-3 text-left cursor-pointer"
                          >
                            <UserAvatar name={user.fullName} seed={user.id} />
                            <div>
                              <p className="font-semibold text-text-primary leading-[19px]">
                                {user.fullName}
                              </p>
                              <p className="text-[12px] text-text-muted">
                                {user.internCode ?? "-"}
                              </p>
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-text-primary">
                          {unitName}
                        </td>
                        <td className="px-4 py-3.5 text-text-primary">
                          {internship?.mentorName ?? "-"}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {internship ? (
                            <button
                              type="button"
                              onClick={() =>
                                openEditPeriod(
                                  internship.id,
                                  user,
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
                              onClick={() => setDetailIntern(item)}
                              className="p-1.5 text-text-subtle hover:text-brand-navy cursor-pointer"
                              aria-label={`Detail ${user.fullName}`}
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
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
            totalItems={totalItems}
            itemLabel="peserta"
            onPageChange={setPage}
          />
        </div>
      ) : (
        <div className="rounded-[14px] border border-border-default bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-border-default">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <div className="relative w-full sm:w-[260px]">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Cari nama atau email mentor"
                  className="h-[38px] pl-10"
                />
              </div>

              <Select
                value={unitFilter}
                onValueChange={(val) => {
                  setUnitFilter(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="h-[38px] w-[180px] text-[13px]">
                  <SelectValue placeholder="Semua unit" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua unit</SelectItem>
                  {db.units.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={statusFilter}
                onValueChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
              >
                <SelectTrigger className="h-[38px] w-[145px] text-[13px]">
                  <SelectValue placeholder="Semua status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua status</SelectItem>
                  <SelectItem value="active">Aktif</SelectItem>
                  <SelectItem value="inactive">Nonaktif</SelectItem>
                </SelectContent>
              </Select>

              {hasActiveFilter && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-[38px] px-2.5 text-[13px] text-text-secondary"
                  onClick={resetFilters}
                >
                  <X className="h-3.5 w-3.5" />
                  Reset
                </Button>
              )}
            </div>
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
                {tableLoading ? (
                  <TableSkeletonRows rows={Math.min(pageSize, 5)} mode="mentor" />
                ) : fetchError ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-12 text-center text-[14px] text-[#c93b2f]"
                    >
                      {fetchError}
                    </td>
                  </tr>
                ) : pagedMentors.length > 0 ? (
                  pagedMentors.map(({ user, unitName, menteeCount }) => (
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
                        {unitName}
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
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-6 py-12 text-center text-[14px] text-text-muted"
                    >
                      Belum ada mentor terdaftar.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <DataPagination
            currentPage={page}
            pageSize={pageSize}
            totalItems={totalItems}
            itemLabel="mentor"
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Modal Detail Peserta */}
      <Dialog
        open={Boolean(detailIntern)}
        onOpenChange={(v) => !v && setDetailIntern(null)}
      >
        <DialogContent className="max-w-[520px]">
          {detailIntern && (
            <>
              <DialogHeader>
                <DialogTitle>Detail peserta</DialogTitle>
              </DialogHeader>
              <div className="px-6 py-5 space-y-5">
                <div className="flex items-center gap-3.5">
                  <UserAvatar
                    name={detailIntern.user.fullName}
                    seed={detailIntern.user.id}
                    size="lg"
                  />
                  <div>
                    <p className="text-[17px] font-bold text-brand-navy">
                      {detailIntern.user.fullName}
                    </p>
                    <p className="text-[13px] text-text-muted">
                      {detailIntern.user.internCode ?? "-"} ·{" "}
                      {detailIntern.user.email}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 rounded-[10px] border border-border-default bg-surface-subtle p-4 text-[13px]">
                  <div>
                    <p className="text-text-muted">Unit kerja</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {detailIntern.unitName}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Mentor</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {detailIntern.internship?.mentorName ?? "-"}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Lokasi dasar</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {detailIntern.internship?.baseLocationName ?? "-"}
                    </p>
                  </div>
                  <div>
                    <p className="text-text-muted">Masa magang</p>
                    <p className="mt-0.5 font-semibold text-brand-navy">
                      {detailIntern.internship
                        ? formatRentangPeriodePanjang(
                            detailIntern.internship.startDate,
                            detailIntern.internship.endDate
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
                {detailIntern.internship ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      const ip = detailIntern.internship!;
                      const u = detailIntern.user;
                      setDetailIntern(null);
                      openEditPeriod(ip.id, u, ip.startDate, ip.endDate);
                    }}
                  >
                    <Calendar className="h-4 w-4" />
                    Edit periode
                  </Button>
                ) : (
                  <div />
                )}
                <Button onClick={() => setDetailIntern(null)}>Tutup</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal Edit Periode Magang */}
      <Dialog
        open={Boolean(editPeriodTarget)}
        onOpenChange={(v) => !v && setEditPeriodTarget(null)}
      >
        <DialogContent className="max-w-[500px]">
          {editPeriodTarget && (
            <form onSubmit={handleSavePeriod}>
              <DialogHeader>
                <DialogTitle>Edit periode magang</DialogTitle>
              </DialogHeader>
              <div className="px-6 py-5 space-y-4">
                <div className="flex items-center gap-3 rounded-[10px] bg-surface-subtle p-3.5">
                  <UserAvatar
                    name={editPeriodTarget.intern.fullName}
                    seed={editPeriodTarget.intern.id}
                  />
                  <div>
                    <p className="font-semibold text-brand-navy text-[14px]">
                      {editPeriodTarget.intern.fullName}
                    </p>
                    <p className="text-[12px] text-text-muted">
                      {editPeriodTarget.intern.internCode ?? "-"}
                    </p>
                  </div>
                </div>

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
                  onClick={() => setEditPeriodTarget(null)}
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
              <DialogTitle>Tambah mentor</DialogTitle>
              <p className="text-[13px] text-text-secondary">
                Mentor akan menerima informasi akun melalui email terdaftar.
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
                {invitingMentor ? "Menyimpan..." : "Simpan mentor"}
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

      <AddInternModal
        open={addInternOpen}
        onOpenChange={setAddInternOpen}
        onCreated={() => {
          void invalidateAndReload(1);
        }}
      />
    </div>
  );
}
