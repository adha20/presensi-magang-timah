import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseAdmin, getSupabaseAnonClient } from "./supabase-admin";
import { apiError } from "./http";
import { enforceRateLimit } from "./rate-limit";
import {
  clearAllServerCaches,
  getOrLoadWithCache,
  invalidateCacheByPrefix,
  invalidateCacheKey
} from "./server-cache";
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

const AUTH_ACTOR_CACHE_TTL_MS = 15_000;
const UNIT_META_CACHE_TTL_MS = 45_000;
const PLACEMENT_CACHE_TTL_MS = 30_000;
const GLOBAL_USER_INDEX_KEY = "__timah_auth_user_tokens_v1__";

type CachedActorResolution =
  | { status: "ok"; actor: AuthenticatedActor; expiresAtMs: number }
  | { status: "unauthorized" }
  | { status: "profile_not_found"; userId: string }
  | { status: "inactive"; userId: string };

function getUserTokenIndex(): Map<string, Set<string>> {
  const g = globalThis as unknown as Record<string, Map<string, Set<string>> | undefined>;
  if (!g[GLOBAL_USER_INDEX_KEY]) {
    g[GLOBAL_USER_INDEX_KEY] = new Map<string, Set<string>>();
  }
  return g[GLOBAL_USER_INDEX_KEY];
}

function registerUserTokenKey(userId: string, cacheKey: string): void {
  const index = getUserTokenIndex();
  let set = index.get(userId);
  if (!set) {
    set = new Set<string>();
    index.set(userId, set);
  }
  if (set.size > 20) {
    set.clear();
  }
  set.add(cacheKey);
}

/** Menghapus cache sesi aktor seketika saat Admin menonaktifkan/mengubah/menghapus pengguna. */
export function invalidateActorCache(userId?: string): void {
  if (!userId) {
    getUserTokenIndex().clear();
    invalidateCacheByPrefix("auth:actor:");
    invalidateCacheByPrefix("intern:placement:");
    invalidateCacheByPrefix("actor:unit-scope:");
    return;
  }
  const index = getUserTokenIndex();
  const keys = index.get(userId);
  if (keys) {
    for (const k of keys) {
      invalidateCacheKey(k);
    }
    index.delete(userId);
  }
  invalidateCacheKey(`intern:placement:${userId}`);
  invalidateCacheKey(`actor:unit-scope:intern:${userId}`);
  invalidateCacheKey(`actor:unit-scope:mentor:${userId}`);
}

export function resetAuthGuardCaches(): void {
  getUserTokenIndex().clear();
  clearAllServerCaches();
}

/**
 * Mengambil timestamp kedaluwarsa (ms) dari JWT hanya untuk membatasi TTL cache lokal.
 * Identitas dan keabsahan token tetap diverifikasi ke Supabase Auth pada cache miss.
 */
function readUnverifiedJwtExpiryMs(jwt: string): number | null {
  try {
    const parts = jwt.split(".");
    if (parts.length !== 3 || !parts[1]) {
      return null;
    }
    const payloadJson = Buffer.from(parts[1], "base64url").toString("utf8");
    const parsed = JSON.parse(payloadJson) as { exp?: unknown };
    if (typeof parsed.exp === "number" && Number.isFinite(parsed.exp)) {
      return parsed.exp * 1000;
    }
    return null;
  } catch {
    return null;
  }
}

function extractJwtExpFromCookieValue(rawCookiePayload: string): number | null {
  try {
    let text = rawCookiePayload;
    if (text.startsWith("base64-")) {
      text = Buffer.from(text.slice(7), "base64url").toString("utf8");
    }
    const parsed = JSON.parse(text) as { access_token?: unknown };
    if (typeof parsed.access_token === "string") {
      return readUnverifiedJwtExpiryMs(parsed.access_token);
    }
    return null;
  } catch {
    return null;
  }
}

function sha256Hex(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

/** Ekstrak token Bearer (Mobile Expo) atau sesi cookie Supabase (Web Next.js) beserta fingerprint cache. */
async function resolveCredentialDescriptor(request: NextRequest): Promise<{
  cacheKey: string;
  tokenExpiryMs: number | null;
  resolveAuthUser: () => Promise<{ id: string } | null>;
} | null> {
  const authHeader = request.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (!token) {
      return null;
    }
    return {
      cacheKey: `auth:actor:bearer:${sha256Hex(token)}`,
      tokenExpiryMs: readUnverifiedJwtExpiryMs(token),
      resolveAuthUser: async () => {
        const { data, error } = await getSupabaseAnonClient().auth.getUser(token);
        if (error || !data.user) {
          return null;
        }
        return { id: data.user.id };
      }
    };
  }

  const cookieStore = await cookies();
  const allCookies = cookieStore.getAll();
  if (allCookies.length === 0) {
    return null;
  }

  const authCookies = allCookies
    .filter((c) => c.name.includes("auth-token"))
    .sort((a, b) => a.name.localeCompare(b.name));

  if (authCookies.length === 0) {
    return null;
  }

  const cookieFingerprintSource = authCookies.map((c) => `${c.name}=${c.value}`).join("&");
  const combinedCookieValue = authCookies.map((c) => c.value).join("");

  return {
    cacheKey: `auth:actor:cookie:${sha256Hex(cookieFingerprintSource)}`,
    tokenExpiryMs: extractJwtExpFromCookieValue(combinedCookieValue),
    resolveAuthUser: async () => {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!url || !anonKey) {
        return null;
      }
      const ssr = createServerClient(url, anonKey, {
        cookies: {
          getAll() {
            return allCookies;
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
      return { id: data.user.id };
    }
  };
}

export async function requireActor(
  request: NextRequest,
  options?: {
    allowedRoles?: UserRole[];
    rateLimit?: { scope: string; maxRequests?: number; windowMs?: number };
  }
): Promise<{ actor: AuthenticatedActor } | { response: ReturnType<typeof apiError> }> {
  const descriptor = await resolveCredentialDescriptor(request);
  if (!descriptor) {
    return {
      response: apiError(401, "UNAUTHORIZED", "Sesi tidak sah atau sudah berakhir. Silakan login kembali.")
    };
  }

  const nowMs = Date.now();
  const maxAllowedTtlMs =
    descriptor.tokenExpiryMs !== null
      ? Math.max(0, Math.min(AUTH_ACTOR_CACHE_TTL_MS, descriptor.tokenExpiryMs - nowMs - 2_000))
      : AUTH_ACTOR_CACHE_TTL_MS;

  const resolution = await getOrLoadWithCache<CachedActorResolution>({
    key: descriptor.cacheKey,
    ttlMs: maxAllowedTtlMs,
    shouldCache: (val) => val.status === "ok" && val.expiresAtMs > Date.now(),
    loader: async () => {
      const authUser = await descriptor.resolveAuthUser();
      if (!authUser) {
        return { status: "unauthorized" };
      }

      const db = getSupabaseAdmin();
      const { data: profile, error } = await db
        .from("profiles")
        .select("id, email, full_name, role, unit_id, intern_code, is_active")
        .eq("id", authUser.id)
        .maybeSingle();

      if (error || !profile) {
        return { status: "profile_not_found", userId: authUser.id };
      }

      if (!profile.is_active) {
        return { status: "inactive", userId: authUser.id };
      }

      const actor: AuthenticatedActor = {
        id: profile.id,
        email: profile.email,
        fullName: profile.full_name,
        role: profile.role as UserRole,
        unitId: profile.unit_id,
        internCode: profile.intern_code,
        isActive: profile.is_active
      };

      registerUserTokenKey(actor.id, descriptor.cacheKey);
      return {
        status: "ok",
        actor,
        expiresAtMs: Date.now() + maxAllowedTtlMs
      };
    }
  });

  if (resolution.status === "unauthorized") {
    return {
      response: apiError(401, "UNAUTHORIZED", "Sesi tidak sah atau sudah berakhir. Silakan login kembali.")
    };
  }

  const userIdForRateLimit = resolution.status === "ok" ? resolution.actor.id : resolution.userId;
  if (options?.rateLimit) {
    const blocked = await enforceRateLimit({
      request,
      scope: options.rateLimit.scope,
      actorId: userIdForRateLimit,
      maxRequests: options.rateLimit.maxRequests,
      windowMs: options.rateLimit.windowMs
    });
    if (blocked) {
      return { response: blocked };
    }
  }

  if (resolution.status === "profile_not_found") {
    return {
      response: apiError(403, "PROFILE_NOT_FOUND", "Profil akun tidak terdaftar pada sistem.")
    };
  }

  if (resolution.status === "inactive" || !resolution.actor.isActive) {
    return {
      response: apiError(403, "ACCOUNT_INACTIVE", "Akun Anda berstatus nonaktif. Hubungi Admin.")
    };
  }

  if (options?.allowedRoles && !options.allowedRoles.includes(resolution.actor.role)) {
    return {
      response: apiError(403, "FORBIDDEN", "Anda tidak memiliki izin mengakses fitur ini.")
    };
  }

  return { actor: resolution.actor };
}

interface UnitCalendarMeta {
  schedules: UnitScheduleDay[];
  holidayDatesList: string[];
}

/**
 * Mengambil penempatan magang relevan milik peserta serta mengevaluasi status pembekuan (+1 hari kerja).
 * Jadwal dan hari libur per unit di-cache singkat (45 dtk + singleflight) untuk memangkas query DB.
 */
export async function getInternPlacementContext(
  internId: string,
  nowUtc: Date
): Promise<{ ctx: ActiveInternshipContext | null }> {
  const db = getSupabaseAdmin();
  const placement = await getOrLoadWithCache({
    key: `intern:placement:${internId}`,
    ttlMs: PLACEMENT_CACHE_TTL_MS,
    shouldCache: (val) => val !== null,
    loader: async () => {
      const { data: placements } = await db
        .from("internships")
        .select("id, intern_id, mentor_id, unit_id, base_location_id, start_date, end_date")
        .eq("intern_id", internId)
        .order("end_date", { ascending: false })
        .limit(1);

      return placements && placements.length > 0 ? placements[0] : null;
    }
  });

  if (!placement) {
    return { ctx: null };
  }

  const unitMeta = await getOrLoadWithCache<UnitCalendarMeta>({
    key: `unit:ctx-meta:${placement.unit_id}`,
    ttlMs: UNIT_META_CACHE_TTL_MS,
    loader: async () => {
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
      return {
        schedules: (scheduleRows ?? []) as UnitScheduleDay[],
        holidayDatesList: (holidayRows ?? []).map((h: { holiday_date: string }) => h.holiday_date)
      };
    }
  });

  const schedules = unitMeta.schedules;
  const holidayDates = new Set<string>(unitMeta.holidayDatesList);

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
