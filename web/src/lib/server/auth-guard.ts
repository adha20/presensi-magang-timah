import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseAdmin, getSupabaseAnonClient } from "./supabase-admin";
import { apiError } from "./http";
import { enforceRateLimit } from "./rate-limit";
import {
  resolveAccountAccessMode,
  type AccountAccessMode,
  type UnitScheduleDay
} from "../domain/time-wib";

export type UserRole = "intern" | "mentor" | "admin";

export interface AuthenticatedActor {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  unitId: string | null;
  internCode: string | null;
  isActive: boolean;
}

export interface ActiveInternshipContext {
  id: string;
  internId: string;
  mentorId: string;
  unitId: string;
  baseLocationId: string;
  startDate: string;
  endDate: string;
  accessMode: AccountAccessMode;
  graceUntilWib: string;
  schedules: UnitScheduleDay[];
  holidayDates: Set<string>;
}

/** Ekstrak token Bearer (Mobile Expo) atau sesi cookie Supabase (Web Next.js). */
async function resolveSupabaseAuthUser(request: NextRequest) {
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (!token) {
      return null;
    }
    const { data, error } = await getSupabaseAnonClient().auth.getUser(token);
    if (error || !data.user) {
      return null;
    }
    return data.user;
  }

  // Fallback untuk Web Dashboard berbasis cookie Supabase SSR
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return null;
  }
  const ssr = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll() {
        // Read-only inside route handlers
      }
    }
  });
  const { data, error } = await ssr.auth.getUser();
  if (error || !data.user) {
    return null;
  }
  return data.user;
}

export async function requireActor(
  request: NextRequest,
  options?: {
    allowedRoles?: UserRole[];
    rateLimit?: { scope: string; maxRequests?: number; windowMs?: number };
  }
): Promise<{ actor: AuthenticatedActor } | { response: ReturnType<typeof apiError> }> {
  const authUser = await resolveSupabaseAuthUser(request);
  if (!authUser) {
    return {
      response: apiError(401, "UNAUTHORIZED", "Sesi tidak sah atau sudah berakhir. Silakan login kembali.")
    };
  }

  if (options?.rateLimit) {
    const blocked = await enforceRateLimit({
      request,
      scope: options.rateLimit.scope,
      actorId: authUser.id,
      maxRequests: options.rateLimit.maxRequests,
      windowMs: options.rateLimit.windowMs
    });
    if (blocked) {
      return { response: blocked };
    }
  }

  const db = getSupabaseAdmin();
  const { data: profile, error } = await db
    .from("profiles")
    .select("id, email, full_name, role, unit_id, intern_code, is_active")
    .eq("id", authUser.id)
    .maybeSingle();

  if (error || !profile) {
    return {
      response: apiError(403, "PROFILE_NOT_FOUND", "Profil akun tidak terdaftar pada sistem.")
    };
  }

  if (!profile.is_active) {
    return {
      response: apiError(403, "ACCOUNT_INACTIVE", "Akun Anda berstatus nonaktif. Hubungi Admin.")
    };
  }

  if (options?.allowedRoles && !options.allowedRoles.includes(profile.role as UserRole)) {
    return {
      response: apiError(403, "FORBIDDEN", "Anda tidak memiliki izin mengakses fitur ini.")
    };
  }

  return {
    actor: {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      role: profile.role as UserRole,
      unitId: profile.unit_id,
      internCode: profile.intern_code,
      isActive: profile.is_active
    }
  };
}

/**
 * Mengambil penempatan magang relevan milik peserta serta mengevaluasi status pembekuan (+1 hari kerja).
 */
export async function getInternPlacementContext(
  internId: string,
  nowUtc: Date
): Promise<{ ctx: ActiveInternshipContext | null }> {
  const db = getSupabaseAdmin();
  const { data: placements } = await db
    .from("internships")
    .select("id, intern_id, mentor_id, unit_id, base_location_id, start_date, end_date")
    .eq("intern_id", internId)
    .order("end_date", { ascending: false });

  if (!placements || placements.length === 0) {
    return { ctx: null };
  }

  // Pilih periode yang sedang aktif atau terakhir berakhir
  const placement = placements[0];

  const [{ data: scheduleRows }, { data: holidayRows }] = await Promise.all([
    db
      .from("schedules")
      .select("day_of_week, is_working_day, check_in_time, check_out_time, late_tolerance_minutes")
      .eq("unit_id", placement.unit_id),
    db
      .from("holidays")
      .select("holiday_date")
      .eq("unit_id", placement.unit_id)
  ]);

  const schedules: UnitScheduleDay[] = (scheduleRows ?? []) as UnitScheduleDay[];
  const holidayDates = new Set<string>(
    (holidayRows ?? []).map((h: { holiday_date: string }) => h.holiday_date)
  );

  const access = resolveAccountAccessMode({
    nowUtc,
    startDate: placement.start_date,
    endDate: placement.end_date,
    schedules,
    holidayDates
  });

  return {
    ctx: {
      id: placement.id,
      internId: placement.intern_id,
      mentorId: placement.mentor_id,
      unitId: placement.unit_id,
      baseLocationId: placement.base_location_id,
      startDate: placement.start_date,
      endDate: placement.end_date,
      accessMode: access.mode,
      graceUntilWib: access.graceUntilWib,
      schedules,
      holidayDates
    }
  };
}
