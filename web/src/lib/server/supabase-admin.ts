import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cachedAdminClient: SupabaseClient | null = null;
let cachedAuthClient: SupabaseClient | null = null;

function readEnvOrThrow(key: string): string {
  const val = process.env[key];
  if (!val || val.trim() === "") {
    throw new Error(`Variabel lingkungan ${key} belum diatur di .env.local.`);
  }
  return val.trim();
}

export function getEvidenceBucketName(): string {
  return (process.env.SUPABASE_EVIDENCE_BUCKET || "attendance-evidence").trim();
}

export function getEvidenceRetentionDays(): number {
  const parsed = Number(process.env.EVIDENCE_RETENTION_DAYS || "90");
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 3650) {
    return 90;
  }
  return Math.floor(parsed);
}

export function getSignedUrlTtlSeconds(): number {
  const parsed = Number(process.env.EVIDENCE_SIGNED_URL_TTL_SECONDS || "60");
  if (!Number.isFinite(parsed) || parsed < 15 || parsed > 600) {
    return 60;
  }
  return Math.floor(parsed);
}

/**
 * Client admin berbasis SUPABASE_SERVICE_ROLE_KEY (KHUSUS SERVER).
 * Mem-bypass RLS sehingga setiap route wajib melakukan pemeriksaan peran & cakupan terlebih dahulu.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (cachedAdminClient) {
    return cachedAdminClient;
  }
  const url = readEnvOrThrow("NEXT_PUBLIC_SUPABASE_URL");
  const serviceKey = readEnvOrThrow("SUPABASE_SERVICE_ROLE_KEY");
  cachedAdminClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
  return cachedAdminClient;
}

/** Client publik untuk memverifikasi JWT user dari Mobile Expo atau cookie browser. */
export function getSupabaseAnonClient(): SupabaseClient {
  if (cachedAuthClient) {
    return cachedAuthClient;
  }
  const url = readEnvOrThrow("NEXT_PUBLIC_SUPABASE_URL");
  const anonKey = readEnvOrThrow("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  cachedAuthClient = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  });
  return cachedAuthClient;
}
