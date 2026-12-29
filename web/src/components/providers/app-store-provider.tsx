"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createInitialDatabase } from "@/data/mock-db";
import type {
  AuditLog,
  DatabaseState,
  FieldAssignment,
  HolidayItem,
  LocationItem,
  SessionState,
  UserProfile,
  WorkSchedule,
} from "@/types/domain";
import {
  authenticateMock,
  clearStoredSession,
  loadStoredSession,
} from "@/services/auth.service";
import {
  calculateLateMinutes,
  isDateRangeOverlapping,
  validateCoordinates,
  validateScheduleTimes,
} from "@/lib/attendance-rules";
import { APP_CONFIG } from "@/lib/config";
import { formatNowWibTime, formatTanggalPanjang } from "@/lib/utils";

type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; code?: 403 | 409 | 422; message: string };

interface AppStoreContextValue {
  db: DatabaseState;
  session: SessionState | null;
  authReady: boolean;
  login: (email: string, password: string) => ActionResult<SessionState>;
  logout: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (role: "admin" | "mentor") => void;
  // Admin mutations
  addIntern: (payload: {
    fullName: string;
    email: string;
    unitId: string;
    internCode: string;
    password?: string;
    mentorId?: string;
    baseLocationId?: string;
    startDate: string;
    endDate: string;
  }) => ActionResult;
  updateIntern: (payload: {
    internId: string;
    fullName: string;
    email: string;
    unitId: string;
    internCode: string;
    accessStatus: UserProfile["accessStatus"];
    newPassword?: string;
  }) => ActionResult;
  deleteIntern: (internId: string) => ActionResult;
  inviteMentor: (payload: {
    fullName: string;
    email: string;
    unitId: string;
    password?: string;
  }) => ActionResult;
  updateMentor: (payload: {
    mentorId: string;
    fullName: string;
    email: string;
    unitId: string;
    accessStatus: UserProfile["accessStatus"];
    newPassword?: string;
  }) => ActionResult;
  deleteMentor: (mentorId: string) => ActionResult;
  updateInternshipPeriod: (
    internshipId: string,
    startDate: string,
    endDate: string
  ) => ActionResult;
  updatePlacement: (payload: {
    internId: string;
    unitId: string;
    mentorId: string;
    baseLocationId: string;
    startDate: string;
    endDate: string;
  }) => ActionResult;
  addFieldAssignment: (payload: {
    internId: string;
    locationId: string;
    startDate: string;
    endDate: string;
    note?: string;
  }) => ActionResult;
  checkFieldConflict: (
    internId: string,
    startDate: string,
    endDate: string
  ) => ActionResult;
  transferMentor: (payload: {
    internId: string;
    newMentorId: string;
    effectiveDate: string;
    reason: string;
  }) => ActionResult<{ movedCases: number }>;
  saveLocation: (
    payload: Omit<LocationItem, "id" | "unitId"> & { id?: string; unitId?: string }
  ) => ActionResult<LocationItem>;
  deleteLocation: (locationId: string) => ActionResult;
  updateSchedule: (payload: WorkSchedule) => ActionResult;
  addHoliday: (payload: Omit<HolidayItem, "id">) => ActionResult;
  deleteHoliday: (holidayId: string) => ActionResult;
  recordAuditExport: (target: string, rowCount: number) => void;
  // Mentor mutations
  recordEvidenceAccess: (targetLabel: string) => void;
  decideReviewRequest: (payload: {
    requestId: string;
    decision: "approved" | "rejected";
    reason: string;
  }) => ActionResult;
  decideLeaveRequest: (payload: {
    leaveId: string;
    decision: "approved" | "rejected";
    reason: string;
  }) => ActionResult;
  addJournalComment: (payload: {
    logId: string;
    content: string;
  }) => ActionResult;
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

function makeAudit(
  actor: UserProfile | null,
  action: string,
  target: string,
  result: AuditLog["result"] = "berhasil"
): AuditLog {
  return {
    id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timeWib: formatNowWibTime(),
    date: APP_CONFIG.SIMULATION_TODAY_WIB,
    actorName: actor?.fullName ?? "Sistem",
    actorRole: actor?.role ?? "admin",
    action,
    target,
    result,
  };
}

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DatabaseState>(() => createInitialDatabase());
  const [session, setSession] = useState<SessionState | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    const stored = loadStoredSession();
    if (stored) {
      setSession(stored);
    }
    setAuthReady(true);
  }, []);

  const login = useCallback(
    (email: string, password: string): ActionResult<SessionState> => {
      const res = authenticateMock(db, email, password);
      if (!res.ok) return { ok: false, code: 403, message: res.message };
      setSession(res.session);
      return { ok: true, data: res.session };
    },
    [db]
  );

  const logout = useCallback(() => {
    clearStoredSession();
    setSession(null);
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === id ? { ...n, isRead: true } : n
      ),
    }));
  }, []);

  const markAllNotificationsRead = useCallback((role: "admin" | "mentor") => {
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.role === role ? { ...n, isRead: true } : n
      ),
    }));
  }, []);

  const addIntern = useCallback(
    (payload: {
      fullName: string;
      email: string;
      unitId: string;
      internCode: string;
      password?: string;
      mentorId?: string;
      baseLocationId?: string;
      startDate: string;
      endDate: string;
    }): ActionResult => {
      const emailNorm = payload.email.trim().toLowerCase();
      if (!payload.fullName.trim() || !emailNorm || !payload.internCode.trim()) {
        return { ok: false, code: 422, message: "Semua kolom wajib diisi." };
      }
      if (payload.password !== undefined && payload.password.length > 0 && payload.password.length < 8) {
        return {
          ok: false,
          code: 422,
          message: "Kata sandi minimal 8 karakter.",
        };
      }
      if (payload.endDate < payload.startDate) {
        return {
          ok: false,
          code: 422,
          message: "Tanggal selesai harus sama atau setelah tanggal mulai.",
        };
      }
      const duplicate = db.users.some((u) => u.email.toLowerCase() === emailNorm);
      if (duplicate) {
        return {
          ok: false,
          code: 409,
          message: "Email sudah terdaftar (konflik 409).",
        };
      }

      const defaultMentorId =
        payload.mentorId ||
        db.users.find((u) => u.role === "mentor" && u.unitId === payload.unitId)
          ?.id ||
        db.users.find((u) => u.role === "mentor")?.id ||
        "";
      const defaultLocationId =
        payload.baseLocationId || db.locations[0]?.id || "";

      const newUserId = `int-${Date.now()}`;
      const newIpId = `ip-${payload.internCode.toLowerCase()}-${Date.now()}`;
      const newUser: UserProfile = {
        id: newUserId,
        fullName: payload.fullName.trim(),
        email: emailNorm,
        role: "intern",
        unitId: payload.unitId,
        internCode: payload.internCode.trim().toUpperCase(),
        isActive: true,
        accessStatus: "aktif",
        demoPassword: payload.password?.trim() || "password123",
      };

      setDb((prev) => ({
        ...prev,
        users: [newUser, ...prev.users],
        internships: [
          {
            id: newIpId,
            internId: newUserId,
            mentorId: defaultMentorId,
            unitId: payload.unitId,
            baseLocationId: defaultLocationId,
            startDate: payload.startDate,
            endDate: payload.endDate,
            isActive: true,
          },
          ...prev.internships,
        ],
        attendanceDays: [
          {
            id: `att-${newUserId}-${APP_CONFIG.SIMULATION_TODAY_WIB}`,
            internshipId: newIpId,
            internId: newUserId,
            date: APP_CONFIG.SIMULATION_TODAY_WIB,
            locationId: defaultLocationId,
            effectiveInTime: null,
            effectiveOutTime: null,
            isCorrected: false,
            lateMinutes: 0,
            dailyStatus: "belum_tercatat",
            hasJournal: false,
          },
          ...prev.attendanceDays,
        ],
        auditLogs: [
          makeAudit(
            session?.user ?? null,
            "Tambah akun",
            `Peserta baru · ${newUser.internCode} (${newUser.fullName})`
          ),
          ...prev.auditLogs,
        ],
      }));

      return { ok: true, message: "Akun peserta berhasil dibuat." };
    },
    [db.locations, db.users, session?.user]
  );

  const updateIntern = useCallback(
    (payload: {
      internId: string;
      fullName: string;
      email: string;
      unitId: string;
      internCode: string;
      accessStatus: UserProfile["accessStatus"];
      newPassword?: string;
    }): ActionResult => {
      const emailNorm = payload.email.trim().toLowerCase();
      if (!payload.fullName.trim() || !emailNorm || !payload.internCode.trim()) {
        return { ok: false, code: 422, message: "Semua kolom wajib diisi." };
      }
      const nextPwd = payload.newPassword?.trim();
      if (nextPwd && nextPwd.length < 8) {
        return {
          ok: false,
          code: 422,
          message: "Kata sandi baru minimal 8 karakter.",
        };
      }
      const duplicate = db.users.some(
        (u) => u.id !== payload.internId && u.email.toLowerCase() === emailNorm
      );
      if (duplicate) {
        return {
          ok: false,
          code: 409,
          message: "Email sudah digunakan akun lain (konflik 409).",
        };
      }
      const codeUpper = payload.internCode.trim().toUpperCase();
      setDb((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === payload.internId
            ? {
                ...u,
                fullName: payload.fullName.trim(),
                email: emailNorm,
                unitId: payload.unitId,
                internCode: codeUpper,
                accessStatus: payload.accessStatus,
                ...(nextPwd ? { demoPassword: nextPwd } : {}),
              }
            : u
        ),
        internships: prev.internships.map((i) =>
          i.internId === payload.internId ? { ...i, unitId: payload.unitId } : i
        ),
        auditLogs: [
          makeAudit(
            session?.user ?? null,
            nextPwd ? "Ubah akun & sandi" : "Ubah akun",
            `Peserta · ${codeUpper} (${payload.fullName.trim()})`
          ),
          ...prev.auditLogs,
        ],
      }));
      return {
        ok: true,
        message: nextPwd
          ? "Data akun dan kata sandi peserta berhasil diperbarui."
          : "Data akun peserta berhasil diperbarui.",
      };
    },
    [db.users, session?.user]
  );

  const deleteIntern = useCallback(
    (internId: string): ActionResult => {
      const target = db.users.find((u) => u.id === internId && u.role === "intern");
      if (!target) {
        return { ok: false, code: 422, message: "Akun peserta tidak ditemukan." };
      }
      setDb((prev) => ({
        ...prev,
        users: prev.users.filter((u) => u.id !== internId),
        internships: prev.internships.filter((i) => i.internId !== internId),
        fieldAssignments: prev.fieldAssignments.filter(
          (fa) => fa.internId !== internId
        ),
        attendanceDays: prev.attendanceDays.filter((d) => d.internId !== internId),
        dailyLogs: prev.dailyLogs.filter((l) => l.internId !== internId),
        reviewRequests: prev.reviewRequests.filter((r) => r.internId !== internId),
        leaveRequests: prev.leaveRequests.filter((l) => l.internId !== internId),
        auditLogs: [
          makeAudit(
            session?.user ?? null,
            "Hapus akun",
            `Peserta · ${target.internCode ?? "-"} (${target.fullName})`
          ),
          ...prev.auditLogs,
        ],
      }));
      return { ok: true, message: `Akun ${target.fullName} berhasil dihapus.` };
    },
    [db.users, session?.user]
  );

  const inviteMentor = useCallback(
    (payload: {
      fullName: string;
      email: string;
      unitId: string;
      password?: string;
    }): ActionResult => {
      const emailNorm = payload.email.trim().toLowerCase();
      if (!payload.fullName.trim() || !emailNorm) {
        return { ok: false, code: 422, message: "Nama lengkap dan email wajib diisi." };
      }
      const initPwd = payload.password?.trim();
      if (initPwd && initPwd.length < 8) {
        return {
          ok: false,
          code: 422,
          message: "Kata sandi minimal 8 karakter.",
        };
      }
      if (db.users.some((u) => u.email.toLowerCase() === emailNorm)) {
        return {
          ok: false,
          code: 409,
          message: "Email mentor sudah terdaftar (konflik 409).",
        };
      }
      const newMentor: UserProfile = {
        id: `usr-mentor-${Date.now()}`,
        fullName: payload.fullName.trim(),
        email: emailNorm,
        role: "mentor",
        unitId: payload.unitId,
        isActive: true,
        accessStatus: "aktif",
        demoPassword: initPwd || "password123",
      };
      setDb((prev) => ({
        ...prev,
        users: [...prev.users, newMentor],
        auditLogs: [
          makeAudit(
            session?.user ?? null,
            "Undang mentor",
            `Mentor · ${newMentor.fullName} (${newMentor.email})`
          ),
          ...prev.auditLogs,
        ],
      }));
      return { ok: true, message: "Undangan mentor berhasil dikirim (simulasi)." };
    },
    [db.users, session?.user]
  );

  const updateMentor = useCallback(
    (payload: {
      mentorId: string;
      fullName: string;
      email: string;
      unitId: string;
      accessStatus: UserProfile["accessStatus"];
      newPassword?: string;
    }): ActionResult => {
      const emailNorm = payload.email.trim().toLowerCase();
      if (!payload.fullName.trim() || !emailNorm) {
        return { ok: false, code: 422, message: "Nama lengkap dan email wajib diisi." };
      }
      const nextPwd = payload.newPassword?.trim();
      if (nextPwd && nextPwd.length < 8) {
        return {
          ok: false,
          code: 422,
          message: "Kata sandi baru minimal 8 karakter.",
        };
      }
      const duplicate = db.users.some(
        (u) => u.id !== payload.mentorId && u.email.toLowerCase() === emailNorm
      );
      if (duplicate) {
        return {
          ok: false,
          code: 409,
          message: "Email sudah digunakan akun lain (konflik 409).",
        };
      }
      setDb((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === payload.mentorId
            ? {
                ...u,
                fullName: payload.fullName.trim(),
                email: emailNorm,
                unitId: payload.unitId,
                accessStatus: payload.accessStatus,
                ...(nextPwd ? { demoPassword: nextPwd } : {}),
              }
            : u
        ),
        auditLogs: [
          makeAudit(
            session?.user ?? null,
            nextPwd ? "Ubah akun & sandi" : "Ubah akun",
            `Mentor · ${payload.fullName.trim()} (${emailNorm})`
          ),
          ...prev.auditLogs,
        ],
      }));
      return {
        ok: true,
        message: nextPwd
          ? "Data akun dan kata sandi mentor berhasil diperbarui."
          : "Data akun mentor berhasil diperbarui.",
      };
    },
    [db.users, session?.user]
  );

  const deleteMentor = useCallback(
    (mentorId: string): ActionResult => {
      const target = db.users.find((u) => u.id === mentorId && u.role === "mentor");
      if (!target) {
        return { ok: false, code: 422, message: "Akun mentor tidak ditemukan." };
      }
      const activeMentees = db.internships.filter(
        (i) => i.mentorId === mentorId && i.isActive
      ).length;
      if (activeMentees > 0) {
        return {
          ok: false,
          code: 409,
          message: `${target.fullName} masih membimbing ${activeMentees} peserta aktif. Pindahkan bimbingan melalui menu Ganti mentor terlebih dahulu.`,
        };
      }
      setDb((prev) => ({
        ...prev,
        users: prev.users.filter((u) => u.id !== mentorId),
        auditLogs: [
          makeAudit(
            session?.user ?? null,
            "Hapus akun",
            `Mentor · ${target.fullName} (${target.email})`
          ),
          ...prev.auditLogs,
        ],
      }));
      return { ok: true, message: `Akun mentor ${target.fullName} berhasil dihapus.` };
    },
    [db.internships, db.users, session?.user]
  );

  const updateInternshipPeriod = useCallback(
    (internshipId: string, startDate: string, endDate: string): ActionResult => {
      if (!startDate || !endDate || endDate < startDate) {
        return {
          ok: false,
          code: 422,
          message: "Tanggal selesai harus sama atau sesudah tanggal mulai.",
        };
      }
      setDb((prev) => {
        const ip = prev.internships.find((i) => i.id === internshipId);
        const intern = prev.users.find((u) => u.id === ip?.internId);
        return {
          ...prev,
          internships: prev.internships.map((i) =>
            i.id === internshipId ? { ...i, startDate, endDate } : i
          ),
          auditLogs: [
            makeAudit(
              session?.user ?? null,
              "Edit periode",
              `${intern?.internCode ?? internshipId} · ${startDate} s.d. ${endDate}`
            ),
            ...prev.auditLogs,
          ],
        };
      });
      return { ok: true, message: "Periode magang berhasil diperbarui." };
    },
    [session?.user]
  );

  const updatePlacement = useCallback(
    (payload: {
      internId: string;
      unitId: string;
      mentorId: string;
      baseLocationId: string;
      startDate: string;
      endDate: string;
    }): ActionResult => {
      if (payload.endDate < payload.startDate) {
        return {
          ok: false,
          code: 422,
          message: "Tanggal selesai harus sama atau setelah tanggal mulai.",
        };
      }
      setDb((prev) => {
        const intern = prev.users.find((u) => u.id === payload.internId);
        const loc = prev.locations.find((l) => l.id === payload.baseLocationId);
        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === payload.internId ? { ...u, unitId: payload.unitId } : u
          ),
          internships: prev.internships.map((i) =>
            i.internId === payload.internId
              ? {
                  ...i,
                  unitId: payload.unitId,
                  mentorId: payload.mentorId,
                  baseLocationId: payload.baseLocationId,
                  startDate: payload.startDate,
                  endDate: payload.endDate,
                }
              : i
          ),
          auditLogs: [
            makeAudit(
              session?.user ?? null,
              "Penempatan",
              `${loc?.name ?? "-"} · ${intern?.internCode ?? payload.internId}`
            ),
            ...prev.auditLogs,
          ],
        };
      });
      return { ok: true, message: "Data penempatan peserta tersimpan." };
    },
    [session?.user]
  );

  const checkFieldConflict = useCallback(
    (internId: string, startDate: string, endDate: string): ActionResult => {
      const conflict = db.fieldAssignments.find(
        (fa) =>
          fa.internId === internId &&
          isDateRangeOverlapping(fa.startDate, fa.endDate, startDate, endDate)
      );
      if (conflict) {
        return {
          ok: false,
          code: 409,
          message: `Jadwal bertabrakan dengan penugasan ${conflict.startDate} s.d. ${conflict.endDate}.`,
        };
      }
      return { ok: true, message: "Tidak ada benturan jadwal penugasan." };
    },
    [db.fieldAssignments]
  );

  const addFieldAssignment = useCallback(
    (payload: {
      internId: string;
      locationId: string;
      startDate: string;
      endDate: string;
      note?: string;
    }): ActionResult => {
      const ip = db.internships.find((i) => i.internId === payload.internId);
      if (!ip) return { ok: false, code: 422, message: "Peserta tidak ditemukan." };
      if (payload.endDate < payload.startDate) {
        return {
          ok: false,
          code: 422,
          message: "Tanggal selesai harus sama atau sesudah tanggal mulai.",
        };
      }
      if (payload.startDate < ip.startDate || payload.endDate > ip.endDate) {
        return {
          ok: false,
          code: 422,
          message: "Tanggal tugas lapangan berada di luar periode magang.",
        };
      }
      const conflict = db.fieldAssignments.find(
        (fa) =>
          fa.internId === payload.internId &&
          isDateRangeOverlapping(
            fa.startDate,
            fa.endDate,
            payload.startDate,
            payload.endDate
          )
      );
      if (conflict) {
        return {
          ok: false,
          code: 409,
          message: `Jadwal bertabrakan dengan penugasan ${conflict.startDate} s.d. ${conflict.endDate}.`,
        };
      }

      const newAssignment: FieldAssignment = {
        id: `fa-${Date.now()}`,
        internshipId: ip.id,
        internId: payload.internId,
        locationId: payload.locationId,
        startDate: payload.startDate,
        endDate: payload.endDate,
        note: payload.note,
      };

      setDb((prev) => {
        const intern = prev.users.find((u) => u.id === payload.internId);
        const loc = prev.locations.find((l) => l.id === payload.locationId);
        return {
          ...prev,
          fieldAssignments: [newAssignment, ...prev.fieldAssignments],
          auditLogs: [
            makeAudit(
              session?.user ?? null,
              "Tugas lapangan",
              `${loc?.name ?? "-"} · ${intern?.internCode ?? "-"} (${payload.startDate}–${payload.endDate})`
            ),
            ...prev.auditLogs,
          ],
        };
      });
      return { ok: true, message: "Penugasan lapangan berhasil disimpan." };
    },
    [db.fieldAssignments, db.internships, session?.user]
  );

  const transferMentor = useCallback(
    (payload: {
      internId: string;
      newMentorId: string;
      effectiveDate: string;
      reason: string;
    }): ActionResult<{ movedCases: number }> => {
      if (!payload.reason.trim()) {
        return { ok: false, code: 422, message: "Alasan penggantian wajib diisi." };
      }
      const ip = db.internships.find((i) => i.internId === payload.internId);
      if (!ip) return { ok: false, code: 422, message: "Penempatan tidak ditemukan." };
      if (ip.mentorId === payload.newMentorId) {
        return {
          ok: false,
          code: 422,
          message: "Mentor pengganti harus berbeda dari mentor saat ini.",
        };
      }

      const movedReviews = db.reviewRequests.filter(
        (r) => r.internId === payload.internId && r.status === "pending"
      ).length;
      const movedLeaves = db.leaveRequests.filter(
        (l) => l.internId === payload.internId && l.status === "pending"
      ).length;
      const movedCases = movedReviews + movedLeaves;

      setDb((prev) => {
        const intern = prev.users.find((u) => u.id === payload.internId);
        const oldMentor = prev.users.find((u) => u.id === ip.mentorId);
        const newMentor = prev.users.find((u) => u.id === payload.newMentorId);
        return {
          ...prev,
          internships: prev.internships.map((i) =>
            i.internId === payload.internId
              ? { ...i, mentorId: payload.newMentorId }
              : i
          ),
          // Pemindahan atomik seluruh kasus terbuka (FR-07)
          reviewRequests: prev.reviewRequests.map((r) =>
            r.internId === payload.internId && r.status === "pending"
              ? { ...r, mentorId: payload.newMentorId }
              : r
          ),
          leaveRequests: prev.leaveRequests.map((l) =>
            l.internId === payload.internId && l.status === "pending"
              ? { ...l, mentorId: payload.newMentorId }
              : l
          ),
          auditLogs: [
            makeAudit(
              session?.user ?? null,
              "Ganti mentor",
              `${intern?.internCode ?? "-"} · ${oldMentor?.fullName ?? "-"} → ${newMentor?.fullName ?? "-"} (${movedCases} kasus dipindahkan)`
            ),
            ...prev.auditLogs,
          ],
        };
      });

      return {
        ok: true,
        data: { movedCases },
        message: "Pergantian mentor berhasil diterapkan secara atomik.",
      };
    },
    [db.internships, db.leaveRequests, db.reviewRequests, session?.user]
  );

  const saveLocation = useCallback(
    (
      payload: Omit<LocationItem, "id" | "unitId"> & { id?: string; unitId?: string }
    ): ActionResult<LocationItem> => {
      if (!payload.name.trim()) {
        return { ok: false, code: 422, message: "Nama lokasi wajib diisi." };
      }
      const err = validateCoordinates(payload.lat, payload.lng, payload.radiusMeters);
      if (err) return { ok: false, code: 422, message: err };

      const loc: LocationItem = {
        id: payload.id ?? `loc-${Date.now()}`,
        name: payload.name.trim(),
        region: payload.region.trim() || "Pangkalpinang",
        lat: payload.lat,
        lng: payload.lng,
        radiusMeters: payload.radiusMeters,
        isActive: payload.isActive,
        unitId: payload.unitId ?? "unit-hc",
      };

      setDb((prev) => {
        const exists = prev.locations.some((l) => l.id === loc.id);
        return {
          ...prev,
          locations: exists
            ? prev.locations.map((l) => (l.id === loc.id ? loc : l))
            : [...prev.locations, loc],
          auditLogs: [
            makeAudit(
              session?.user ?? null,
              exists ? "Ubah lokasi" : "Tambah lokasi",
              `${loc.name} · Radius ${loc.radiusMeters} m`
            ),
            ...prev.auditLogs,
          ],
        };
      });
      return { ok: true, data: loc, message: "Lokasi & radius berhasil disimpan." };
    },
    [session?.user]
  );

  const deleteLocation = useCallback(
    (locationId: string): ActionResult => {
      const target = db.locations.find((l) => l.id === locationId);
      if (!target) {
        return { ok: false, code: 422, message: "Lokasi tidak ditemukan." };
      }
      const usedByInternship = db.internships.filter(
        (i) => i.isActive && i.baseLocationId === locationId
      ).length;
      if (usedByInternship > 0) {
        return {
          ok: false,
          code: 409,
          message: `Lokasi ${target.name} masih digunakan sebagai lokasi dasar oleh ${usedByInternship} peserta aktif. Pindahkan penempatan peserta terlebih dahulu.`,
        };
      }
      const usedByField = db.fieldAssignments.filter(
        (fa) => fa.locationId === locationId
      ).length;
      if (usedByField > 0) {
        return {
          ok: false,
          code: 409,
          message: `Lokasi ${target.name} masih tercatat pada ${usedByField} penugasan lapangan.`,
        };
      }
      setDb((prev) => ({
        ...prev,
        locations: prev.locations.filter((l) => l.id !== locationId),
        auditLogs: [
          makeAudit(
            session?.user ?? null,
            "Hapus lokasi",
            `${target.name} (${target.region})`
          ),
          ...prev.auditLogs,
        ],
      }));
      return { ok: true, message: `Lokasi ${target.name} berhasil dihapus.` };
    },
    [db.fieldAssignments, db.internships, db.locations, session?.user]
  );

  const updateSchedule = useCallback(
    (payload: WorkSchedule): ActionResult => {
      const err = validateScheduleTimes(payload.checkInTime, payload.checkOutTime);
      if (err) return { ok: false, code: 422, message: err };
      if (payload.workDays.length === 0) {
        return { ok: false, code: 422, message: "Pilih minimal satu hari kerja." };
      }
      setDb((prev) => ({
        ...prev,
        schedules: prev.schedules.map((s) =>
          s.unitId === payload.unitId ? payload : s
        ),
        auditLogs: [
          makeAudit(
            session?.user ?? null,
            "Kalender kerja",
            `Jadwal ${payload.checkInTime}–${payload.checkOutTime} (toleransi ${payload.toleranceMinutes} mnt)`
          ),
          ...prev.auditLogs,
        ],
      }));
      return { ok: true, message: "Jadwal reguler berhasil diperbarui." };
    },
    [session?.user]
  );

  const addHoliday = useCallback(
    (payload: Omit<HolidayItem, "id">): ActionResult => {
      if (!payload.name.trim() || !payload.date) {
        return { ok: false, code: 422, message: "Nama dan tanggal libur wajib diisi." };
      }
      if (db.holidays.some((h) => h.date === payload.date)) {
        return { ok: false, code: 409, message: "Tanggal libur sudah terdaftar." };
      }
      const item: HolidayItem = {
        id: `hol-${Date.now()}`,
        name: payload.name.trim(),
        date: payload.date,
        unitId: payload.unitId,
      };
      setDb((prev) => ({
        ...prev,
        holidays: [...prev.holidays, item].sort((a, b) =>
          a.date.localeCompare(b.date)
        ),
        auditLogs: [
          makeAudit(
            session?.user ?? null,
            "Tambah hari libur",
            `${item.name} · ${formatTanggalPanjang(item.date)}`
          ),
          ...prev.auditLogs,
        ],
      }));
      return { ok: true, message: "Hari libur berhasil ditambahkan." };
    },
    [db.holidays, session?.user]
  );

  const deleteHoliday = useCallback(
    (holidayId: string): ActionResult => {
      setDb((prev) => {
        const target = prev.holidays.find((h) => h.id === holidayId);
        return {
          ...prev,
          holidays: prev.holidays.filter((h) => h.id !== holidayId),
          auditLogs: [
            makeAudit(
              session?.user ?? null,
              "Hapus hari libur",
              target ? `${target.name} · ${target.date}` : holidayId
            ),
            ...prev.auditLogs,
          ],
        };
      });
      return { ok: true, message: "Hari libur dihapus." };
    },
    [session?.user]
  );

  const recordAuditExport = useCallback(
    (target: string, rowCount: number) => {
      setDb((prev) => ({
        ...prev,
        auditLogs: [
          makeAudit(
            session?.user ?? null,
            "Unduh rekap",
            `${target} · ${rowCount} baris`
          ),
          ...prev.auditLogs,
        ],
      }));
    },
    [session?.user]
  );

  const recordEvidenceAccess = useCallback(
    (targetLabel: string) => {
      setDb((prev) => ({
        ...prev,
        auditLogs: [
          makeAudit(session?.user ?? null, "Akses bukti", targetLabel),
          ...prev.auditLogs,
        ],
      }));
    },
    [session?.user]
  );

  const decideReviewRequest = useCallback(
    (payload: {
      requestId: string;
      decision: "approved" | "rejected";
      reason: string;
    }): ActionResult => {
      if (!payload.reason.trim()) {
        return { ok: false, code: 422, message: "Alasan keputusan wajib diisi." };
      }
      const req = db.reviewRequests.find((r) => r.id === payload.requestId);
      if (!req) return { ok: false, code: 422, message: "Kasus tidak ditemukan." };
      if (req.status !== "pending") {
        return { ok: false, code: 409, message: "Kasus ini sudah diputus sebelumnya." };
      }

      const day = db.attendanceDays.find((d) => d.id === req.attendanceDayId);
      if (payload.decision === "approved" && day && req.type === "koreksi_pulang" && !day.hasJournal) {
        return {
          ok: false,
          code: 422,
          message: "Persetujuan koreksi pulang memerlukan jurnal yang sudah tersimpan.",
        };
      }

      const decidedAt = `${formatTanggalPanjang(APP_CONFIG.SIMULATION_TODAY_WIB)} · ${formatNowWibTime()} WIB`;

      setDb((prev) => {
        const intern = prev.users.find((u) => u.id === req.internId);
        const schedule = prev.schedules[0];

        const updatedDays = prev.attendanceDays.map((d) => {
          if (d.id !== req.attendanceDayId) return d;
          const next = { ...d };

          if (payload.decision === "approved") {
            if (req.type === "koreksi_masuk" && req.proposedTime) {
              next.originalInTime = d.effectiveInTime;
              next.effectiveInTime = req.proposedTime;
              next.isCorrected = true;
              next.inStatus = "sah";
              next.lateMinutes = calculateLateMinutes(
                req.proposedTime,
                schedule,
                d.date
              );
            } else if (req.type === "koreksi_pulang" && req.proposedTime) {
              next.originalOutTime = d.effectiveOutTime;
              next.effectiveOutTime = req.proposedTime;
              next.isCorrected = true;
              next.outStatus = "sah";
            } else {
              // GPS meragukan / mock gps disahkan
              if (next.outStatus === "menunggu_tinjauan") next.outStatus = "sah";
              if (next.inStatus === "menunggu_tinjauan") next.inStatus = "sah";
            }
            const hasOtherOpen = prev.reviewRequests.some(
              (other) =>
                other.id !== req.id &&
                other.attendanceDayId === d.id &&
                other.status === "pending"
            );
            if (hasOtherOpen) {
              next.dailyStatus = "menunggu_tinjauan";
            } else if (next.effectiveInTime && next.effectiveOutTime && next.hasJournal) {
              next.dailyStatus = "lengkap";
            } else if (next.effectiveInTime) {
              next.dailyStatus = "sudah_masuk";
            }
          } else {
            // Ditolak: pertahankan jam sah terdahulu, tandai perlu perbaikan (FR-18)
            next.dailyStatus = "perlu_perbaikan";
            if (req.type === "gps_meragukan" || req.type === "koreksi_pulang") {
              next.outStatus = "ditolak";
            } else {
              next.inStatus = "ditolak";
            }
          }
          return next;
        });

        return {
          ...prev,
          attendanceDays: updatedDays,
          reviewRequests: prev.reviewRequests.map((r) =>
            r.id === req.id
              ? {
                  ...r,
                  status: payload.decision,
                  version: r.version + 1,
                  decisionByName: session?.user.fullName ?? "Mentor",
                  decisionReason: payload.reason.trim(),
                  decisionAtWib: decidedAt,
                }
              : r
          ),
          auditLogs: [
            makeAudit(
              session?.user ?? null,
              payload.decision === "approved" ? "Persetujuan" : "Penolakan",
              `${req.typeLabel} · ${intern?.internCode ?? "-"}`
            ),
            ...prev.auditLogs,
          ],
        };
      });

      return {
        ok: true,
        message:
          payload.decision === "approved"
            ? "Pengajuan berhasil disetujui."
            : "Pengajuan berhasil ditolak.",
      };
    },
    [db.attendanceDays, db.reviewRequests, session?.user]
  );

  const decideLeaveRequest = useCallback(
    (payload: {
      leaveId: string;
      decision: "approved" | "rejected";
      reason: string;
    }): ActionResult => {
      if (!payload.reason.trim()) {
        return { ok: false, code: 422, message: "Alasan keputusan wajib diisi." };
      }
      const leave = db.leaveRequests.find((l) => l.id === payload.leaveId);
      if (!leave) return { ok: false, code: 422, message: "Pengajuan tidak ditemukan." };
      if (leave.status !== "pending") {
        return { ok: false, code: 409, message: "Pengajuan sudah diputus." };
      }

      const decidedAt = `${formatTanggalPanjang(APP_CONFIG.SIMULATION_TODAY_WIB)} · ${formatNowWibTime()} WIB`;

      setDb((prev) => {
        const intern = prev.users.find((u) => u.id === leave.internId);
        // Catatan FR-27: jangan membuat jam masuk fiktif saat menyetujui izin/sakit
        const updatedDays = prev.attendanceDays.map((d) => {
          if (
            d.internId === leave.internId &&
            d.date >= leave.startDate &&
            d.date <= leave.endDate
          ) {
            return {
              ...d,
              leaveRequestStatus: payload.decision,
              dailyStatus:
                payload.decision === "approved"
                  ? ("belum_tercatat" as const)
                  : ("perlu_perbaikan" as const),
            };
          }
          return d;
        });

        return {
          ...prev,
          attendanceDays: updatedDays,
          leaveRequests: prev.leaveRequests.map((l) =>
            l.id === leave.id
              ? {
                  ...l,
                  status: payload.decision,
                  version: l.version + 1,
                  decisionByName: session?.user.fullName ?? "Mentor",
                  decisionReason: payload.reason.trim(),
                  decisionAtWib: decidedAt,
                }
              : l
          ),
          auditLogs: [
            makeAudit(
              session?.user ?? null,
              payload.decision === "approved" ? "Persetujuan" : "Penolakan",
              `Pengajuan ${leave.leaveType} · ${intern?.internCode ?? "-"}`
            ),
            ...prev.auditLogs,
          ],
        };
      });

      return {
        ok: true,
        message:
          payload.decision === "approved"
            ? "Pengajuan izin/sakit disetujui."
            : "Pengajuan izin/sakit ditolak.",
      };
    },
    [db.leaveRequests, session?.user]
  );

  const addJournalComment = useCallback(
    (payload: { logId: string; content: string }): ActionResult => {
      const trimmed = payload.content.trim();
      if (!trimmed) {
        return { ok: false, code: 422, message: "Komentar tidak boleh kosong." };
      }
      const createdAtWib = `${formatTanggalPanjang(APP_CONFIG.SIMULATION_TODAY_WIB)} · ${formatNowWibTime()} WIB`;
      setDb((prev) => {
        const log = prev.dailyLogs.find((l) => l.id === payload.logId);
        const intern = prev.users.find((u) => u.id === log?.internId);
        return {
          ...prev,
          dailyLogs: prev.dailyLogs.map((l) =>
            l.id === payload.logId
              ? {
                  ...l,
                  comments: [
                    ...l.comments,
                    {
                      id: `cmt-${Date.now()}`,
                      logId: l.id,
                      authorId: session?.user.id ?? "usr-mentor-arif",
                      authorName: session?.user.fullName ?? "Arif Pratama",
                      content: trimmed,
                      createdAtWib,
                    },
                  ],
                }
              : l
          ),
          auditLogs: [
            makeAudit(
              session?.user ?? null,
              "Komentar jurnal",
              `Jurnal ${formatTanggalPanjang(log?.date ?? APP_CONFIG.SIMULATION_TODAY_WIB)} · ${intern?.internCode ?? "-"}`
            ),
            ...prev.auditLogs,
          ],
        };
      });
      return { ok: true, message: "Komentar berhasil dikirim." };
    },
    [session?.user]
  );

  const value = useMemo<AppStoreContextValue>(
    () => ({
      db,
      session,
      authReady,
      login,
      logout,
      markNotificationRead,
      markAllNotificationsRead,
      addIntern,
      updateIntern,
      deleteIntern,
      inviteMentor,
      updateMentor,
      deleteMentor,
      updateInternshipPeriod,
      updatePlacement,
      addFieldAssignment,
      checkFieldConflict,
      transferMentor,
      saveLocation,
      deleteLocation,
      updateSchedule,
      addHoliday,
      deleteHoliday,
      recordAuditExport,
      recordEvidenceAccess,
      decideReviewRequest,
      decideLeaveRequest,
      addJournalComment,
    }),
    [
      db,
      session,
      authReady,
      login,
      logout,
      markNotificationRead,
      markAllNotificationsRead,
      addIntern,
      updateIntern,
      deleteIntern,
      inviteMentor,
      updateMentor,
      deleteMentor,
      updateInternshipPeriod,
      updatePlacement,
      addFieldAssignment,
      checkFieldConflict,
      transferMentor,
      saveLocation,
      deleteLocation,
      updateSchedule,
      addHoliday,
      deleteHoliday,
      recordAuditExport,
      recordEvidenceAccess,
      decideReviewRequest,
      decideLeaveRequest,
      addJournalComment,
    ]
  );

  return (
    <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>
  );
}

export function useAppStore() {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error("useAppStore harus digunakan di dalam AppStoreProvider");
  }
  return ctx;
}
