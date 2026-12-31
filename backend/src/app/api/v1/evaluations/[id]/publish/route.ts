import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";
import { createSafeNotification } from "@/lib/server/notifications";

/** POST /api/v1/evaluations/{id}/publish — Mentor menerbitkan evaluasi akhir kepada peserta (L-05). */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, {
    allowedRoles: ["mentor"],
    rateLimit: { scope: "evaluations:publish", maxRequests: 20 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const { id: evalId } = await context.params;
  const db = getSupabaseAdmin();

  const { data: ev } = await db
    .from("final_evaluations")
    .select("*, internship:internships(intern_id, mentor_id)")
    .eq("id", evalId)
    .maybeSingle();

  if (!ev) {
    return apiError(404, "EVALUATION_NOT_FOUND", "Evaluasi akhir tidak ditemukan.");
  }
  const rel = ev.internship as unknown as { intern_id: string; mentor_id: string } | null;
  if (!rel || rel.mentor_id !== actor.id) {
    return apiError(403, "FORBIDDEN", "Anda bukan mentor evaluasi ini.");
  }
  if (ev.status === "published") {
    return apiSuccess({ evaluation: ev });
  }

  const nowIso = new Date().toISOString();
  const { data: published, error } = await db
    .from("final_evaluations")
    .update({ status: "published", published_at: nowIso, updated_at: nowIso })
    .eq("id", evalId)
    .select("*")
    .single();

  if (error || !published) {
    return apiError(500, "EVALUATION_PUBLISH_FAILED", error?.message ?? "Gagal menerbitkan evaluasi.");
  }

  await writeAuditLog({
    actorId: actor.id,
    action: "final_evaluation_published",
    targetType: "final_evaluation",
    targetId: evalId,
    metadataSafe: { finalScore: published.final_score }
  });

  await createSafeNotification({
    userId: rel.intern_id,
    role: "intern",
    category: "evaluation_published",
    title: "Evaluasi akhir telah diterbitkan",
    bodySafe: "Mentor Anda telah menerbitkan hasil evaluasi akhir magang.",
    dedupKey: `evaluation_published:${evalId}`
  });

  return apiSuccess({ evaluation: published });
}
