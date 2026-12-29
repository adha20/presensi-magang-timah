import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getEvidenceBucketName, getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";

const PurgeSchema = z.object({
  dryRun: z.boolean().optional().default(false),
  purgeBeforeIso: z.string().datetime().optional()
});

/** GET /api/v1/admin/retention/purge — Melihat ringkasan bukti kedaluwarsa siap hapus (S-06). */
export async function GET(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["admin"],
    rateLimit: { scope: "admin:retention_read", maxRequests: 30 }
  });
  if ("response" in auth) {
    return auth.response;
  }

  const nowIso = new Date().toISOString();
  const db = getSupabaseAdmin();
  const { data: expiredRows, error } = await db
    .from("evidence")
    .select("id, kind, file_size_bytes, retention_expires_at")
    .is("deleted_at", null)
    .not("retention_expires_at", "is", null)
    .lte("retention_expires_at", nowIso);

  if (error) {
    return apiError(500, "RETENTION_QUERY_FAILED", error.message);
  }

  const items = expiredRows ?? [];
  return apiSuccess({
    asOfUtc: nowIso,
    expiredCount: items.length,
    expiredTotalBytes: items.reduce((acc, r) => acc + (r.file_size_bytes ?? 0), 0),
    items
  });
}

/**
 * POST /api/v1/admin/retention/purge
 * Menghapus berkas bukti dari Private Storage yang melewati tenggat retensi S-06
 * dan menandai deleted_at pada tabel evidence (tautan lama otomatis tidak berlaku).
 */
export async function POST(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["admin"],
    rateLimit: { scope: "admin:retention_purge", maxRequests: 10 }
  });
  if ("response" in auth) {
    return auth.response;
  }

  let bodyRaw: unknown = {};
  const text = await request.text();
  if (text.trim().length > 0) {
    try {
      bodyRaw = JSON.parse(text);
    } catch {
      return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
    }
  }

  const parsed = PurgeSchema.safeParse(bodyRaw);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Parameter purge tidak valid.");
  }

  const cutoffIso = parsed.data.purgeBeforeIso ?? new Date().toISOString();
  const db = getSupabaseAdmin();

  const { data: candidates, error: qErr } = await db
    .from("evidence")
    .select("id, storage_bucket, storage_key, retention_expires_at")
    .is("deleted_at", null)
    .not("retention_expires_at", "is", null)
    .lte("retention_expires_at", cutoffIso);

  if (qErr) {
    return apiError(500, "RETENTION_QUERY_FAILED", qErr.message);
  }

  const list = candidates ?? [];
  if (parsed.data.dryRun || list.length === 0) {
    return apiSuccess({
      dryRun: parsed.data.dryRun,
      cutoffUtc: cutoffIso,
      purgedCount: 0,
      candidateCount: list.length
    });
  }

  const byBucket = new Map<string, string[]>();
  const defaultBucket = getEvidenceBucketName();
  for (const row of list) {
    const b = row.storage_bucket || defaultBucket;
    const keys = byBucket.get(b) ?? [];
    keys.push(row.storage_key);
    byBucket.set(b, keys);
  }

  for (const [bucket, keys] of byBucket.entries()) {
    if (keys.length > 0) {
      await db.storage.from(bucket).remove(keys);
    }
  }

  const nowIso = new Date().toISOString();
  const ids = list.map((r) => r.id);
  const { error: updErr } = await db
    .from("evidence")
    .update({ deleted_at: nowIso })
    .in("id", ids);

  if (updErr) {
    return apiError(500, "RETENTION_UPDATE_FAILED", updErr.message);
  }

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "evidence_retention_purged",
    targetType: "evidence_batch",
    targetId: cutoffIso,
    metadataSafe: {
      purgedCount: ids.length,
      cutoffUtc: cutoffIso
    }
  });

  return apiSuccess({
    dryRun: false,
    cutoffUtc: cutoffIso,
    purgedCount: ids.length,
    purgedIds: ids
  });
}
