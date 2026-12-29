import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import {
  getSignedUrlTtlSeconds,
  getSupabaseAdmin
} from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";

/**
 * GET /api/v1/evidence/{id}/signed-url
 * Sesuai Bagian 1.2 & S-03: hanya pemilik (peserta) atau mentor yang sedang membimbing
 * kasus tersebut yang berhak memperoleh tautan baca sementara berumur pendek (default 60 detik).
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, {
    allowedRoles: ["intern", "mentor"],
    rateLimit: { scope: "evidence:signed_url", maxRequests: 60 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const { id: evidenceId } = await context.params;
  const db = getSupabaseAdmin();

  const { data: ev } = await db
    .from("evidence")
    .select("*")
    .eq("id", evidenceId)
    .maybeSingle();

  if (!ev || ev.deleted_at) {
    return apiError(404, "EVIDENCE_NOT_FOUND", "Bukti foto/lampiran tidak ditemukan atau sudah dihapus.");
  }

  let authorized = false;
  if (actor.role === "intern" && ev.owner_id === actor.id) {
    authorized = true;
  } else if (actor.role === "mentor") {
    const { data: mentoring } = await db
      .from("internships")
      .select("id")
      .eq("intern_id", ev.owner_id)
      .eq("mentor_id", actor.id)
      .limit(1);
    authorized = (mentoring?.length ?? 0) > 0;
  }

  if (!authorized) {
    return apiError(403, "FORBIDDEN", "Anda tidak memiliki izin mengakses bukti privat ini.");
  }

  const ttlSeconds = getSignedUrlTtlSeconds();
  const { data: signed, error: signErr } = await db.storage
    .from(ev.storage_bucket)
    .createSignedUrl(ev.storage_key, ttlSeconds);

  if (signErr || !signed?.signedUrl) {
    return apiError(500, "SIGNED_URL_FAILED", signErr?.message ?? "Gagal menerbitkan tautan bukti.");
  }

  await writeAuditLog({
    actorId: actor.id,
    action: "evidence_accessed",
    targetType: "evidence",
    targetId: evidenceId,
    metadataSafe: {
      kind: ev.kind,
      ttlSeconds
    }
  });

  return apiSuccess({
    evidenceId,
    mimeType: ev.mime_type,
    expiresInSeconds: ttlSeconds,
    signedUrl: signed.signedUrl
  });
}
