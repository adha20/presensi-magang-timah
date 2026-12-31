import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "./supabase-admin";
import { apiError } from "./http";

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = canonicalizeValue(record[key]);
    }
    return sorted;
  }
  return value;
}

export function hashRequestPayload(payload: unknown): string {
  const normalized = JSON.stringify(canonicalizeValue(payload));
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

export interface IdempotencyCheckResult {
  key: string;
  requestHash: string;
  cachedResponse?: NextResponse;
}

/**
 * Memeriksa Idempotency-Key sebelum menjalankan operasi tulis (FR-26):
 * - Bila kunci belum ada (atau kedaluwarsa > 24 jam): lanjut eksekusi.
 * - Bila kunci ada & request_hash identik: kembalikan respons tersimpan.
 * - Bila kunci ada & request_hash berbeda: kembalikan 409 Conflict.
 */
export async function checkIdempotencyKey(params: {
  actorId: string;
  operation: string;
  rawKey: string | null;
  requestHash: string;
}): Promise<IdempotencyCheckResult | { errorResponse: NextResponse }> {
  const key = (params.rawKey ?? "").trim();
  if (!key) {
    return {
      errorResponse: apiError(
        422,
        "IDEMPOTENCY_KEY_REQUIRED",
        "Header Idempotency-Key wajib dikirim untuk mencegah duplikasi transaksi."
      )
    };
  }

  const db = getSupabaseAdmin();
  const { data: existing } = await db
    .from("request_keys")
    .select("request_hash, status_code, response_snapshot, expires_at")
    .eq("actor_id", params.actorId)
    .eq("operation", params.operation)
    .eq("idempotency_key", key)
    .maybeSingle();

  if (existing) {
    const expired = new Date(existing.expires_at).getTime() < Date.now();
    if (!expired) {
      if (existing.request_hash !== params.requestHash) {
        return {
          errorResponse: apiError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "Idempotency-Key sudah pernah digunakan dengan muatan permintaan yang berbeda."
          )
        };
      }
      return {
        key,
        requestHash: params.requestHash,
        cachedResponse: NextResponse.json(existing.response_snapshot, {
          status: existing.status_code,
          headers: { "Cache-Control": "no-store", "X-Idempotent-Replay": "true" }
        })
      };
    }

    // Bersihkan kunci kedaluwarsa agar dapat diganti kunci baru
    await db
      .from("request_keys")
      .delete()
      .eq("actor_id", params.actorId)
      .eq("operation", params.operation)
      .eq("idempotency_key", key);
  }

  return { key, requestHash: params.requestHash };
}

export async function saveIdempotencyResponse(params: {
  actorId: string;
  operation: string;
  key: string;
  requestHash: string;
  statusCode: number;
  responseBody: unknown;
}): Promise<void> {
  const db = getSupabaseAdmin();
  const expiresAt = new Date(Date.now() + IDEMPOTENCY_TTL_MS).toISOString();
  await db.from("request_keys").upsert(
    {
      actor_id: params.actorId,
      operation: params.operation,
      idempotency_key: params.key,
      request_hash: params.requestHash,
      status_code: params.statusCode,
      response_snapshot: params.responseBody,
      expires_at: expiresAt
    },
    { onConflict: "actor_id,operation,idempotency_key" }
  );
}
