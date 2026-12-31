"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  apiDownloadResponse,
  apiRequest,
  ApiClientError,
  EMPTY_DB_STATE,
  fetchFullDatabaseState,
  type ServerMePayload,
} from "@/lib/web-api-adapter";
import { signInWithSupabase, signOutSupabase } from "@/services/auth.service";
import { isDateRangeOverlapping } from "@/lib/attendance-rules";
import type {
  AccountAccessStatus,
  DatabaseState,
  HolidayItem,
  LocationItem,
  SessionState,
  UserProfile,
  WorkSchedule,
} from "@/types/domain";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; code?: number; message: string };

interface AppStoreContextValue {
  db: DatabaseState;
  session: SessionState | null;
  authReady: boolean;
  loadingData: boolean;
  isProcessing: boolean;
  todayWib: string;
  refreshData: () => Promise<void>;
  login: (email: string, password: string) => Promise<ActionResult<SessionState>>;
  logout: () => Promise<void>;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (role: "admin" | "mentor") => void;
  addIntern: (payload: {
    fullName: string;
    email: string;
    password: string;
    unitId: string;
    internCode: string;
    mentorId?: string;
    baseLocationId?: string;
    startDate: string;
    endDate: string;
  }) => Promise<ActionResult<{ internId: string }>>;
  updateIntern: (payload: {
    internId: string;
    fullName: string;
    email: string;
    unitId: string;
    internCode: string;
    accessStatus?: AccountAccessStatus;
    newPassword?: string;
  }) => Promise<ActionResult>;
  deleteIntern: (internId: string) => Promise<ActionResult>;
  inviteMentor: (payload: {
    fullName: string;
    email: string;
    password: string;
    unitId: string;
  }) => Promise<ActionResult>;
  updateMentor: (payload: {
    mentorId: string;
    fullName: string;
    email: string;
    unitId: string;
    accessStatus?: AccountAccessStatus;
    newPassword?: string;
  }) => Promise<ActionResult>;
  deleteMentor: (mentorId: string) => Promise<ActionResult>;
  updateInternshipPeriod: (
    internshipId: string,
    startDate: string,
    endDate: string
  ) => Promise<ActionResult>;
  updatePlacement: (payload: {
    internId: string;
    unitId: string;
    mentorId: string;
    baseLocationId: string;
    startDate: string;
    endDate: string;
  }) => Promise<ActionResult>;
  addFieldAssignment: (payload: {
    internId: string;
    locationId: string;
    startDate: string;
    endDate: string;
    note?: string;
  }) => Promise<ActionResult>;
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
  }) => Promise<ActionResult<{ movedCases: number }>>;
  saveLocation: (
    payload: Omit<LocationItem, "id" | "unitId"> & { id?: string; unitId?: string }
  ) => Promise<ActionResult<LocationItem>>;
  deleteLocation: (locationId: string) => Promise<ActionResult>;
  updateSchedule: (payload: WorkSchedule) => Promise<ActionResult>;
  addHoliday: (payload: Omit<HolidayItem, "id">) => Promise<ActionResult>;
  deleteHoliday: (holidayId: string) => Promise<ActionResult>;
  getSignedEvidenceUrl: (
    evidenceId: string
  ) => Promise<ActionResult<{ signedUrl: string; mimeType: string; expiresInSeconds: number }>>;
  downloadAttendanceXlsx: (params: {
    dateFrom?: string;
    dateTo?: string;
    unitId?: string;
    mentorId?: string;
    locationId?: string;
    status?: string;
    filename?: string;
  }) => Promise<ActionResult<{ filename: string }>>;
  downloadAttendancePdf: (params: {
    dateFrom?: string;
    dateTo?: string;
    unitId?: string;
    mentorId?: string;
    locationId?: string;
    status?: string;
    filename?: string;
  }) => Promise<ActionResult<{ filename: string }>>;
  decideReviewRequest: (payload: {
    requestId: string;
    decision: "approved" | "rejected";
    reason: string;
  }) => Promise<ActionResult>;
  decideLeaveRequest: (payload: {
    leaveId: string;
    decision: "approved" | "rejected";
    reason: string;
  }) => Promise<ActionResult>;
  addJournalComment: (payload: {
    logId: string;
    content: string;
  }) => Promise<ActionResult>;
  recordEvidenceAccess: (targetLabel: string) => void;
  recordAuditExport: (targetLabel: string, rowCount: number) => void;
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

function toErrorResult(err: unknown): { ok: false; code?: number; message: string } {
  if (err instanceof ApiClientError) {
    return { ok: false, code: err.status, message: err.message };
  }
  return { ok: false, code: 500, message: (err as Error).message || "Terjadi kesalahan." };
}

export function AppStoreProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DatabaseState>(EMPTY_DB_STATE);
  const [session, setSession] = useState<SessionState | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [activeMutations, setActiveMutations] = useState(0);
  const [readNotifIds, setReadNotifIds] = useState<Set<string>>(() => new Set());
  const lastSyncMsRef = React.useRef<number>(0);
  const inFlightHydrationRef = React.useRef<Promise<ServerMePayload | null> | null>(null);

  const runMutation = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setActiveMutations((c) => c + 1);
    try {
      return await fn();
    } finally {
      setActiveMutations((c) => Math.max(0, c - 1));
    }
  }, []);

  const isProcessing = activeMutations > 0;

  const hydrateFromServer = useCallback(
    async (options?: { silent?: boolean; accessToken?: string }): Promise<ServerMePayload | null> => {
      if (inFlightHydrationRef.current) {
        return inFlightHydrationRef.current;
      }

      const promise = (async (): Promise<ServerMePayload | null> => {
        try {
          if (!options?.silent) setLoadingData(true);
          const me = await apiRequest<ServerMePayload>("/api/v1/me", {
            accessToken: options?.accessToken,
          });
          if (me.actor.role === "intern") {
            await signOutSupabase();
            setSession(null);
            setDb(EMPTY_DB_STATE);
            return null;
          }
          const user: UserProfile = {
            id: me.actor.id,
            fullName: me.actor.fullName,
            email: me.actor.email,
            role: me.actor.role,
            unitId: me.actor.unitId ?? "",
            internCode: me.actor.internCode ?? undefined,
            isActive: me.actor.isActive,
            accessStatus: "aktif",
          };
          setSession({ user, loggedInAt: me.serverTimeUtc });
          const nextDb = await fetchFullDatabaseState(me, options?.accessToken);
          setDb(nextDb);
          lastSyncMsRef.current = Date.now();
          return me;
        } catch {
          if (!options?.silent) {
            setSession(null);
            setDb(EMPTY_DB_STATE);
          }
          return null;
        } finally {
          inFlightHydrationRef.current = null;
          if (!options?.silent) setLoadingData(false);
        }
      })();

      inFlightHydrationRef.current = promise;
      return promise;
    },
    []
  );

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const supabase = getSupabaseBrowserClient();
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (active && token) {
          await hydrateFromServer({ accessToken: token });
        }
      } catch {
        // Abaikan jika env belum diatur
      } finally {
        if (active) setAuthReady(true);
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, [hydrateFromServer]);

  useEffect(() => {
    if (!session) return;

    const triggerSilentSync = () => {
      if (document.visibilityState !== "visible") return;
      if (activeMutations > 0) return;
      if (Date.now() - lastSyncMsRef.current < 20_000) return;
      void hydrateFromServer({ silent: true });
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") triggerSilentSync();
    };

    window.addEventListener("focus", triggerSilentSync);
    document.addEventListener("visibilitychange", onVisibility);
    const intervalId = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        activeMutations === 0 &&
        Date.now() - lastSyncMsRef.current >= 45_000
      ) {
        void hydrateFromServer({ silent: true });
      }
    }, 60_000);

    return () => {
      window.removeEventListener("focus", triggerSilentSync);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(intervalId);
    };
  }, [session, activeMutations, hydrateFromServer]);

  const refreshData = useCallback(async () => {
    await hydrateFromServer();
  }, [hydrateFromServer]);

  /** Refresh ringan hanya untuk daftar pengguna & penempatan (tanpa menarik 500 baris presensi). */
  const refreshDirectory = useCallback(async () => {
    try {
      const [usersRes, internshipsRes] = await Promise.all([
        apiRequest<{
          items: Array<{
            id: string;
            full_name: string;
            email: string;
            role: "intern" | "mentor" | "admin";
            unit_id: string | null;
            intern_code: string | null;
            is_active: boolean;
          }>;
        }>("/api/v1/admin/users"),
        apiRequest<{
          items: Array<{
            id: string;
            intern_id: string;
            mentor_id: string;
            unit_id: string;
            base_location_id: string;
            start_date: string;
            end_date: string;
          }>;
        }>("/api/v1/admin/internships"),
      ]);

      setDb((prev) => {
        const defaultUnitId = prev.units[0]?.id ?? "";
        const nextInternships = internshipsRes.items.map((i) => ({
          id: i.id,
          internId: i.intern_id,
          mentorId: i.mentor_id,
          unitId: i.unit_id,
          baseLocationId: i.base_location_id,
          startDate: i.start_date,
          endDate: i.end_date,
          isActive: true,
        }));
        const nextUsers: UserProfile[] = usersRes.items.map((row) => ({
          id: row.id,
          fullName: row.full_name,
          email: row.email,
          role: row.role,
          unitId: row.unit_id ?? defaultUnitId,
          internCode: row.intern_code ?? undefined,
          isActive: row.is_active,
          accessStatus:
            prev.users.find((u) => u.id === row.id)?.accessStatus ?? "aktif",
        }));
        return {
          ...prev,
          users: nextUsers,
          internships: nextInternships,
        };
      });
    } catch {
      // Fallback ke refresh penuh hanya jika refresh ringan gagal
      await hydrateFromServer();
    }
  }, [hydrateFromServer]);

  /** Refresh ringan hanya untuk daftar tugas lapangan. */
  const refreshAssignments = useCallback(async () => {
    try {
      const assignmentsRes = await apiRequest<{
        items: Array<{
          id: string;
          internship_id: string;
          location_id: string;
          start_date: string;
          end_date: string;
        }>;
      }>("/api/v1/admin/assignments");

      setDb((prev) => {
        const ipMap = new Map(prev.internships.map((i) => [i.id, i]));
        const nextAssignments = assignmentsRes.items
          .map((a) => {
            const ip = ipMap.get(a.internship_id);
            if (!ip) return null;
            return {
              id: a.id,
              internshipId: a.internship_id,
              internId: ip.internId,
              locationId: a.location_id,
              startDate: a.start_date,
              endDate: a.end_date,
            };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));
        return { ...prev, fieldAssignments: nextAssignments };
      });
    } catch {
      await hydrateFromServer();
    }
  }, [hydrateFromServer]);

  /** Refresh ringan hanya untuk daftar lokasi & radius. */
  const refreshLocations = useCallback(async () => {
    try {
      const locationsRes = await apiRequest<{
        items: Array<{
          id: string;
          unit_id: string;
          name: string;
          latitude: number;
          longitude: number;
          radius_meters: number;
          is_active: boolean;
        }>;
      }>("/api/v1/admin/locations");

      setDb((prev) => {
        const unitNameMap = new Map(prev.units.map((u) => [u.id, u.name]));
        const prevRegionMap = new Map(prev.locations.map((l) => [l.id, l.region]));
        const nextLocations: LocationItem[] = locationsRes.items.map((l) => ({
          id: l.id,
          name: l.name,
          region: prevRegionMap.get(l.id) ?? unitNameMap.get(l.unit_id) ?? "Pangkalpinang",
          lat: l.latitude,
          lng: l.longitude,
          radiusMeters: l.radius_meters,
          isActive: l.is_active,
          unitId: l.unit_id,
        }));
        return { ...prev, locations: nextLocations };
      });
    } catch {
      await hydrateFromServer();
    }
  }, [hydrateFromServer]);

  /** Refresh ringan hanya untuk jadwal kerja & hari libur. */
  const refreshSchedulesAndHolidays = useCallback(async () => {
    try {
      const [schedulesRes, holidaysRes] = await Promise.all([
        apiRequest<{
          items: Array<{
            unit_id: string;
            day_of_week: number;
            is_working_day: boolean;
            check_in_time: string;
            check_out_time: string;
            late_tolerance_minutes: number;
          }>;
        }>("/api/v1/admin/schedules"),
        apiRequest<{
          items: Array<{ id: string; unit_id: string; holiday_date: string; description: string }>;
        }>("/api/v1/admin/holidays"),
      ]);

      setDb((prev) => {
        const holidaySeen = new Set<string>();
        const nextHolidays: HolidayItem[] = [];
        for (const h of holidaysRes.items) {
          const dedupKey = `${h.holiday_date}::${h.description}`;
          if (holidaySeen.has(dedupKey)) {
            continue;
          }
          holidaySeen.add(dedupKey);
          nextHolidays.push({
            id: h.id,
            date: h.holiday_date,
            name: h.description,
            unitId: h.unit_id,
          });
        }
        const scheduleByUnit = new Map<string, typeof schedulesRes.items>();
        for (const s of schedulesRes.items) {
          const arr = scheduleByUnit.get(s.unit_id) ?? [];
          arr.push(s);
          scheduleByUnit.set(s.unit_id, arr);
        }
        const nextSchedules: WorkSchedule[] = prev.units.map((u) => {
          const unitRows = scheduleByUnit.get(u.id) ?? [];
          const working = unitRows.filter((r) => r.is_working_day);
          const ref = working[0] ?? unitRows[0];
          return {
            unitId: u.id,
            workDays:
              working.length > 0
                ? working.map((r) => r.day_of_week).sort((a, b) => a - b)
                : [1, 2, 3, 4, 5],
            checkInTime: (ref?.check_in_time ?? "08:00:00").slice(0, 5),
            checkOutTime: (ref?.check_out_time ?? "17:00:00").slice(0, 5),
            toleranceMinutes: ref?.late_tolerance_minutes ?? 10,
          };
        });
        return {
          ...prev,
          schedules: nextSchedules,
          holidays: nextHolidays,
        };
      });
    } catch {
      await hydrateFromServer();
    }
  }, [hydrateFromServer]);

  const login = useCallback(
    async (email: string, password: string): Promise<ActionResult<SessionState>> => {
      const authRes = await signInWithSupabase(email, password);
      if (!authRes.ok) {
        return { ok: false, code: 401, message: authRes.message };
      }
      try {
        const me = await apiRequest<ServerMePayload>("/api/v1/me", {
          accessToken: authRes.accessToken,
        });
        if (me.actor.role === "intern") {
          await signOutSupabase();
          return {
            ok: false,
            code: 403,
            message: "Akun peserta hanya dapat masuk melalui Aplikasi Mobile Expo.",
          };
        }
        const user: UserProfile = {
          id: me.actor.id,
          fullName: me.actor.fullName,
          email: me.actor.email,
          role: me.actor.role,
          unitId: me.actor.unitId ?? "",
          internCode: me.actor.internCode ?? undefined,
          isActive: me.actor.isActive,
          accessStatus: "aktif",
        };
        const nextSession: SessionState = { user, loggedInAt: me.serverTimeUtc };
        setSession(nextSession);
        const nextDb = await fetchFullDatabaseState(me, authRes.accessToken);
        setDb(nextDb);
        lastSyncMsRef.current = Date.now();
        return { ok: true, data: nextSession };
      } catch (err) {
        await signOutSupabase();
        return toErrorResult(err);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    await signOutSupabase();
    setSession(null);
    setDb(EMPTY_DB_STATE);
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setReadNotifIds((prev) => new Set(prev).add(id));
    if (!id.startsWith("notif-")) {
      void apiRequest(`/api/v1/notifications/${id}/read`, { method: "PATCH" }).catch(() => {});
    }
  }, []);

  const markAllNotificationsRead = useCallback(
    (role: "admin" | "mentor") => {
      let hasPersisted = false;
      setReadNotifIds((prev) => {
        const next = new Set(prev);
        for (const n of db.notifications) {
          if (n.role === role) {
            next.add(n.id);
            if (!n.id.startsWith("notif-")) hasPersisted = true;
          }
        }
        return next;
      });
      if (hasPersisted) {
        void apiRequest("/api/v1/notifications/read-all", { method: "POST" }).catch(() => {});
      }
    },
    [db.notifications]
  );

  const addIntern = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      unitId: string;
      internCode: string;
      mentorId?: string;
      baseLocationId?: string;
      startDate: string;
      endDate: string;
    }): Promise<ActionResult<{ internId: string }>> =>
      runMutation(async () => {
        try {
          const created = await apiRequest<{ user: { id: string } }>("/api/v1/admin/users", {
            method: "POST",
            body: {
              email: payload.email.trim().toLowerCase(),
              password: payload.password,
              fullName: payload.fullName.trim(),
              role: "intern",
              unitId: payload.unitId,
              internCode: payload.internCode.trim().toUpperCase(),
            },
          });
          if (payload.mentorId && payload.baseLocationId) {
            await apiRequest("/api/v1/admin/internships", {
              method: "POST",
              body: {
                internId: created.user.id,
                mentorId: payload.mentorId,
                unitId: payload.unitId,
                baseLocationId: payload.baseLocationId,
                startDate: payload.startDate,
                endDate: payload.endDate,
              },
            });
          }
          await refreshDirectory();
          return {
            ok: true,
            data: { internId: created.user.id },
            message: "Akun peserta berhasil dibuat.",
          };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [refreshDirectory, runMutation]
  );

  const updateIntern = useCallback(
    async (payload: {
      internId: string;
      fullName: string;
      email: string;
      unitId: string;
      internCode: string;
      accessStatus?: AccountAccessStatus;
      newPassword?: string;
    }): Promise<ActionResult> =>
      runMutation(async () => {
        try {
          await apiRequest(`/api/v1/admin/users/${payload.internId}`, {
            method: "PATCH",
            body: {
              fullName: payload.fullName.trim(),
              email: payload.email.trim().toLowerCase(),
              unitId: payload.unitId,
              internCode: payload.internCode.trim().toUpperCase(),
              ...(payload.newPassword && payload.newPassword.trim()
                ? { password: payload.newPassword.trim() }
                : {}),
            },
          });
          await refreshDirectory();
          return {
            ok: true,
            message:
              payload.newPassword && payload.newPassword.trim()
                ? "Data dan kata sandi peserta berhasil diperbarui."
                : "Data peserta berhasil diperbarui.",
          };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [refreshDirectory, runMutation]
  );

  const deleteIntern = useCallback(
    async (internId: string): Promise<ActionResult> =>
      runMutation(async () => {
        try {
          await apiRequest(`/api/v1/admin/users/${internId}`, {
            method: "DELETE",
          });
          await refreshDirectory();
          return { ok: true, message: "Akun peserta berhasil dihapus." };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [refreshDirectory, runMutation]
  );

  const inviteMentor = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      unitId: string;
    }): Promise<ActionResult> =>
      runMutation(async () => {
        try {
          await apiRequest("/api/v1/admin/users", {
            method: "POST",
            body: {
              email: payload.email.trim().toLowerCase(),
              password: payload.password,
              fullName: payload.fullName.trim(),
              role: "mentor",
              unitId: payload.unitId,
            },
          });
          await refreshDirectory();
          return { ok: true, message: "Akun mentor berhasil dibuat." };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [refreshDirectory, runMutation]
  );

  const updateMentor = useCallback(
    async (payload: {
      mentorId: string;
      fullName: string;
      email: string;
      unitId: string;
      accessStatus?: AccountAccessStatus;
      newPassword?: string;
    }): Promise<ActionResult> =>
      runMutation(async () => {
        try {
          await apiRequest(`/api/v1/admin/users/${payload.mentorId}`, {
            method: "PATCH",
            body: {
              fullName: payload.fullName.trim(),
              email: payload.email.trim().toLowerCase(),
              unitId: payload.unitId,
              ...(payload.newPassword && payload.newPassword.trim()
                ? { password: payload.newPassword.trim() }
                : {}),
            },
          });
          await refreshDirectory();
          return {
            ok: true,
            message:
              payload.newPassword && payload.newPassword.trim()
                ? "Data dan kata sandi mentor berhasil diperbarui."
                : "Data mentor berhasil diperbarui.",
          };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [refreshDirectory, runMutation]
  );

  const deleteMentor = useCallback(
    async (mentorId: string): Promise<ActionResult> =>
      runMutation(async () => {
        try {
          await apiRequest(`/api/v1/admin/users/${mentorId}`, {
            method: "DELETE",
          });
          await refreshDirectory();
          return { ok: true, message: "Akun mentor berhasil dihapus." };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [refreshDirectory, runMutation]
  );

  const updateInternshipPeriod = useCallback(
    async (internshipId: string, startDate: string, endDate: string): Promise<ActionResult> =>
      runMutation(async () => {
        try {
          await apiRequest(`/api/v1/admin/internships/${internshipId}`, {
            method: "PATCH",
            body: { startDate, endDate },
          });
          await refreshDirectory();
          return { ok: true, message: "Periode magang berhasil diperbarui." };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [refreshDirectory, runMutation]
  );

  const updatePlacement = useCallback(
    async (payload: {
      internId: string;
      unitId: string;
      mentorId: string;
      baseLocationId: string;
      startDate: string;
      endDate: string;
    }): Promise<ActionResult> =>
      runMutation(async () => {
        try {
          const ip = db.internships.find((i) => i.internId === payload.internId);
          if (ip) {
            await apiRequest(`/api/v1/admin/internships/${ip.id}`, {
              method: "PATCH",
              body: {
                unitId: payload.unitId,
                mentorId: payload.mentorId,
                baseLocationId: payload.baseLocationId,
                startDate: payload.startDate,
                endDate: payload.endDate,
              },
            });
            if (ip.unitId !== payload.unitId) {
              await apiRequest(`/api/v1/admin/users/${payload.internId}`, {
                method: "PATCH",
                body: { unitId: payload.unitId },
              });
            }
          } else {
            await apiRequest("/api/v1/admin/internships", {
              method: "POST",
              body: {
                internId: payload.internId,
                mentorId: payload.mentorId,
                unitId: payload.unitId,
                baseLocationId: payload.baseLocationId,
                startDate: payload.startDate,
                endDate: payload.endDate,
              },
            });
          }
          await refreshDirectory();
          return { ok: true, message: "Data penempatan peserta tersimpan." };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [db.internships, refreshDirectory, runMutation]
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
    async (payload: {
      internId: string;
      locationId: string;
      startDate: string;
      endDate: string;
      note?: string;
    }): Promise<ActionResult> => {
      const ip = db.internships.find((i) => i.internId === payload.internId);
      if (!ip) {
        return { ok: false, code: 422, message: "Peserta belum memiliki penempatan utama." };
      }
      return runMutation(async () => {
        try {
          await apiRequest("/api/v1/admin/assignments", {
            method: "POST",
            body: {
              internshipId: ip.id,
              locationId: payload.locationId,
              startDate: payload.startDate,
              endDate: payload.endDate,
            },
          });
          await refreshAssignments();
          return { ok: true, message: "Penugasan lapangan berhasil disimpan." };
        } catch (err) {
          return toErrorResult(err);
        }
      });
    },
    [db.internships, refreshAssignments, runMutation]
  );

  const transferMentor = useCallback(
    async (payload: {
      internId: string;
      newMentorId: string;
      effectiveDate: string;
      reason: string;
    }): Promise<ActionResult<{ movedCases: number }>> => {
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
      return runMutation(async () => {
        try {
          const res = await apiRequest<{ movedCases?: number }>(
            `/api/v1/admin/internships/${ip.id}`,
            {
              method: "PATCH",
              body: {
                mentorId: payload.newMentorId,
                reason: payload.reason.trim(),
              },
            }
          );
          await refreshDirectory();
          setDb((prev) => ({
            ...prev,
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
          }));
          return {
            ok: true,
            data: { movedCases: res.movedCases ?? 0 },
            message: "Pergantian mentor berhasil diterapkan secara atomik.",
          };
        } catch (err) {
          return toErrorResult(err);
        }
      });
    },
    [db.internships, refreshDirectory, runMutation]
  );

  const saveLocation = useCallback(
    async (
      payload: Omit<LocationItem, "id" | "unitId"> & { id?: string; unitId?: string }
    ): Promise<ActionResult<LocationItem>> =>
      runMutation(async () => {
        try {
          const unitId = payload.unitId ?? session?.user.unitId ?? db.units[0]?.id;
          if (payload.id) {
            const res = await apiRequest<{
              location: {
                id: string;
                unit_id: string;
                name: string;
                latitude: number;
                longitude: number;
                radius_meters: number;
                is_active: boolean;
              };
            }>(`/api/v1/admin/locations/${payload.id}`, {
              method: "PATCH",
              body: {
                name: payload.name,
                latitude: payload.lat,
                longitude: payload.lng,
                radiusMeters: payload.radiusMeters,
                isActive: payload.isActive,
              },
            });
            await refreshLocations();
            return {
              ok: true,
              data: {
                id: res.location.id,
                unitId: res.location.unit_id,
                name: res.location.name,
                region: payload.region || "Pangkalpinang",
                lat: res.location.latitude,
                lng: res.location.longitude,
                radiusMeters: res.location.radius_meters,
                isActive: res.location.is_active,
              },
              message: "Lokasi & radius berhasil diperbarui.",
            };
          }
          const res = await apiRequest<{
            location: {
              id: string;
              unit_id: string;
              name: string;
              latitude: number;
              longitude: number;
              radius_meters: number;
              is_active: boolean;
            };
          }>("/api/v1/admin/locations", {
            method: "POST",
            body: {
              unitId,
              name: payload.name,
              latitude: payload.lat,
              longitude: payload.lng,
              radiusMeters: payload.radiusMeters,
              isActive: payload.isActive,
            },
          });
          await refreshLocations();
          return {
            ok: true,
            data: {
              id: res.location.id,
              unitId: res.location.unit_id,
              name: res.location.name,
              region: payload.region || "Pangkalpinang",
              lat: res.location.latitude,
              lng: res.location.longitude,
              radiusMeters: res.location.radius_meters,
              isActive: res.location.is_active,
            },
            message: "Lokasi & radius berhasil disimpan.",
          };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [db.units, refreshLocations, runMutation, session?.user.unitId]
  );

  const deleteLocation = useCallback(
    async (locationId: string): Promise<ActionResult> =>
      runMutation(async () => {
        try {
          await apiRequest(`/api/v1/admin/locations/${locationId}`, {
            method: "DELETE",
          });
          await refreshLocations();
          return { ok: true, message: "Lokasi berhasil dihapus." };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [refreshLocations, runMutation]
  );

  const updateSchedule = useCallback(
    async (payload: WorkSchedule): Promise<ActionResult> => {
      if (payload.workDays.length === 0) {
        return { ok: false, code: 422, message: "Pilih minimal satu hari kerja." };
      }
      return runMutation(async () => {
        try {
          const items = [1, 2, 3, 4, 5, 6, 7].map((dayOfWeek) => ({
            dayOfWeek,
            isWorkingDay: payload.workDays.includes(dayOfWeek),
            checkInTime: dayOfWeek === 5 ? "08:00" : payload.checkInTime,
            checkOutTime: dayOfWeek === 5 ? "17:00" : payload.checkOutTime,
            lateToleranceMinutes: payload.toleranceMinutes,
          }));
          await apiRequest("/api/v1/admin/schedules", {
            method: "PATCH",
            body: {
              unitId: payload.unitId,
              applyToAllUnits: true,
              items,
            },
          });
          await refreshSchedulesAndHolidays();
          return { ok: true, message: "Jadwal reguler berhasil diperbarui." };
        } catch (err) {
          return toErrorResult(err);
        }
      });
    },
    [refreshSchedulesAndHolidays, runMutation]
  );

  const addHoliday = useCallback(
    async (payload: Omit<HolidayItem, "id">): Promise<ActionResult> =>
      runMutation(async () => {
        try {
          await apiRequest("/api/v1/admin/holidays", {
            method: "POST",
            body: {
              unitId: payload.unitId ?? session?.user.unitId ?? db.units[0]?.id,
              applyToAllUnits: !payload.unitId,
              holidayDate: payload.date,
              description: payload.name,
            },
          });
          await refreshSchedulesAndHolidays();
          return { ok: true, message: "Hari libur berhasil ditambahkan." };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [db.units, refreshSchedulesAndHolidays, runMutation, session?.user.unitId]
  );

  const deleteHoliday = useCallback(
    async (holidayId: string): Promise<ActionResult> =>
      runMutation(async () => {
        try {
          await apiRequest(`/api/v1/admin/holidays?id=${encodeURIComponent(holidayId)}&scope=all`, {
            method: "DELETE",
          });
          await refreshSchedulesAndHolidays();
          return { ok: true, message: "Hari libur dihapus." };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [refreshSchedulesAndHolidays, runMutation]
  );

  const getSignedEvidenceUrl = useCallback(
    async (
      evidenceId: string
    ): Promise<ActionResult<{ signedUrl: string; mimeType: string; expiresInSeconds: number }>> => {
      try {
        const res = await apiRequest<{
          signedUrl: string;
          mimeType: string;
          expiresInSeconds: number;
        }>(`/api/v1/evidence/${encodeURIComponent(evidenceId)}/signed-url`);
        return { ok: true, data: res };
      } catch (err) {
        return toErrorResult(err);
      }
    },
    []
  );

  const downloadAttendanceReportFile = useCallback(
    async (
      format: "xlsx" | "pdf",
      params: {
        dateFrom?: string;
        dateTo?: string;
        unitId?: string;
        mentorId?: string;
        locationId?: string;
        status?: string;
        filename?: string;
      }
    ): Promise<ActionResult<{ filename: string }>> =>
      runMutation(async () => {
        try {
          const sp = new URLSearchParams();
          sp.set("format", format);
          if (params.dateFrom) sp.set("dateFrom", params.dateFrom);
          if (params.dateTo) sp.set("dateTo", params.dateTo);
          if (params.unitId && params.unitId !== "all") sp.set("unitId", params.unitId);
          if (params.mentorId && params.mentorId !== "all") sp.set("mentorId", params.mentorId);
          if (params.locationId && params.locationId !== "all") sp.set("locationId", params.locationId);
          if (
            params.status &&
            params.status !== "all" &&
            params.status !== "hadir" &&
            params.status !== "terlambat" &&
            params.status !== "izin_sakit"
          ) {
            sp.set("status", params.status);
          }

          const res = await apiDownloadResponse(
            `/api/v1/reports/attendance?${sp.toString()}`
          );
          if (!res.ok) {
            const json = await res.json().catch(() => null);
            return {
              ok: false,
              code: res.status,
              message: json?.error?.message ?? `Gagal mengunduh file ${format.toUpperCase()}.`,
            };
          }
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const filename = params.filename ?? `rekap-presensi-${params.dateFrom ?? db.todayWib ?? "export"}.${format}`;
          const a = document.createElement("a");
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          await hydrateFromServer();
          return { ok: true, data: { filename } };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [db.todayWib, hydrateFromServer, runMutation]
  );

  const downloadAttendanceXlsx = useCallback(
    (params: {
      dateFrom?: string;
      dateTo?: string;
      unitId?: string;
      mentorId?: string;
      locationId?: string;
      status?: string;
      filename?: string;
    }) => downloadAttendanceReportFile("xlsx", params),
    [downloadAttendanceReportFile]
  );

  const downloadAttendancePdf = useCallback(
    (params: {
      dateFrom?: string;
      dateTo?: string;
      unitId?: string;
      mentorId?: string;
      locationId?: string;
      status?: string;
      filename?: string;
    }) => downloadAttendanceReportFile("pdf", params),
    [downloadAttendanceReportFile]
  );

  const decideReviewRequest = useCallback(
    async (payload: {
      requestId: string;
      decision: "approved" | "rejected";
      reason: string;
    }): Promise<ActionResult> => {
      const req = db.reviewRequests.find((r) => r.id === payload.requestId);
      if (!req) return { ok: false, code: 404, message: "Pengajuan tidak ditemukan." };
      return runMutation(async () => {
        try {
          await apiRequest(`/api/v1/reviews/${payload.requestId}/decision`, {
            method: "POST",
            body: {
              decision: payload.decision,
              version: req.version,
              reason: payload.reason.trim(),
            },
          });
          await hydrateFromServer();
          return {
            ok: true,
            message:
              payload.decision === "approved"
                ? "Pengajuan berhasil disetujui."
                : "Pengajuan berhasil ditolak.",
          };
        } catch (err) {
          return toErrorResult(err);
        }
      });
    },
    [db.reviewRequests, hydrateFromServer, runMutation]
  );

  const decideLeaveRequest = useCallback(
    async (payload: {
      leaveId: string;
      decision: "approved" | "rejected";
      reason: string;
    }): Promise<ActionResult> => {
      const lv = db.leaveRequests.find((l) => l.id === payload.leaveId);
      if (!lv) return { ok: false, code: 404, message: "Pengajuan izin/sakit tidak ditemukan." };
      return runMutation(async () => {
        try {
          await apiRequest(`/api/v1/leaves/${payload.leaveId}/decision`, {
            method: "POST",
            body: {
              decision: payload.decision,
              version: lv.version,
              reason: payload.reason.trim(),
            },
          });
          await hydrateFromServer();
          return {
            ok: true,
            message:
              payload.decision === "approved"
                ? "Pengajuan izin/sakit disetujui."
                : "Pengajuan izin/sakit ditolak.",
          };
        } catch (err) {
          return toErrorResult(err);
        }
      });
    },
    [db.leaveRequests, hydrateFromServer, runMutation]
  );

  const addJournalComment = useCallback(
    async (payload: { logId: string; content: string }): Promise<ActionResult> =>
      runMutation(async () => {
        try {
          await apiRequest(`/api/v1/logs/${payload.logId}/comments`, {
            method: "POST",
            body: { commentText: payload.content.trim() },
          });
          await hydrateFromServer();
          return { ok: true, message: "Komentar berhasil dikirim." };
        } catch (err) {
          return toErrorResult(err);
        }
      }),
    [hydrateFromServer, runMutation]
  );

  const recordEvidenceAccess = useCallback(() => {
    // Audit dicatat otomatis di server saat memanggil /api/v1/evidence/[id]/signed-url
  }, []);

  const recordAuditExport = useCallback(() => {
    // Audit dicatat otomatis di server saat memanggil /api/v1/reports/attendance?format=xlsx
  }, []);

  const effectiveDb = useMemo<DatabaseState>(() => {
    if (readNotifIds.size === 0) return db;
    return {
      ...db,
      notifications: db.notifications.map((n) =>
        readNotifIds.has(n.id) ? { ...n, isRead: true } : n
      ),
    };
  }, [db, readNotifIds]);

  const todayWib = db.todayWib ?? EMPTY_DB_STATE.todayWib!;

  const value = useMemo<AppStoreContextValue>(
    () => ({
      db: effectiveDb,
      session,
      authReady,
      loadingData,
      isProcessing,
      todayWib,
      refreshData,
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
      getSignedEvidenceUrl,
      downloadAttendanceXlsx,
      downloadAttendancePdf,
      decideReviewRequest,
      decideLeaveRequest,
      addJournalComment,
      recordEvidenceAccess,
      recordAuditExport,
    }),
    [
      effectiveDb,
      session,
      authReady,
      loadingData,
      isProcessing,
      todayWib,
      refreshData,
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
      getSignedEvidenceUrl,
      downloadAttendanceXlsx,
      downloadAttendancePdf,
      decideReviewRequest,
      decideLeaveRequest,
      addJournalComment,
      recordEvidenceAccess,
      recordAuditExport,
    ]
  );

  return (
    <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>
  );
}

export function useAppStore() {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error("useAppStore harus digunakan di dalam AppStoreProvider.");
  }
  return ctx;
}
