import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";

const EvaluationUpsertSchema = z.object({
  internshipId: z.string().uuid(),
  disciplineScore: z.number().int().min(0).max(100),
  workQualityScore: z.number().int().min(0).max(100),
  initiativeScore: z.number().int().min(0).max(100),
  collaborationScore: z.number().int().min(0).max(100),
  rubricJson: z.record(z.unknown()).optional().default({}),
  summaryNotes: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length > 0, { message: "Catatan evaluasi akhir wajib diisi." })
});

/**
 * GET /api/v1/evaluations (L-05)
 * Peserta hanya melihat evaluasi berstatus 'published'; Mentor melihat bimbingannya; Admin melihat unitnya.
 */
export async function GET(request: NextRequest) {
  const auth = await requireActor(request, {
    rateLimit: { scope: "evaluations:read", maxRequests: 60 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const db = getSupabaseAdmin();

  let ipQuery = db.from("internships").select("id, intern_id, mentor_id, unit_id");
  if (actor.role === "intern") {
    ipQuery = ipQuery.eq("intern_id", actor.id);
  } else if (actor.role === "mentor") {
    ipQuery = ipQuery.eq("mentor_id", actor.id);
  }

  const { data: ips } = await ipQuery;
  const allowedIds = (ips ?? []).map((p) => p.id);
  if (allowedIds.length === 0) {
    return apiSuccess({ items: [] });
  }

  let q = db
    .from("final_evaluations")
    .select(
      "*, internship:internships(id, intern_id, start_date, end_date, intern:profiles!internships_intern_id_fkey(id, full_name, intern_code)), mentor:profiles!final_evaluations_mentor_id_fkey(id, full_name)"
    )
    .in("internship_id", allowedIds)
    .order("updated_at", { ascending: false });

  if (actor.role === "intern") {
    q = q.eq("status", "published");
  }

  const { data, error } = await q;
  if (error) {
    if (error.code === "42P01") {
      return apiSuccess({ items: [], migrationPending: true });
    }
    return apiError(500, "EVALUATIONS_FETCH_FAILED", error.message);
  }

  return apiSuccess({ items: data ?? [] });
}

/** POST /api/v1/evaluations — Mentor menyimpan/memperbarui draf evaluasi akhir (L-05). */
export async function POST(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["mentor"],
    rateLimit: { scope: "evaluations:write", maxRequests: 30 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = EvaluationUpsertSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data evaluasi tidak valid.");
  }
  const input = parsed.data;
  const db = getSupabaseAdmin();

  const { data: ip } = await db
    .from("internships")
    .select("id, mentor_id")
    .eq("id", input.internshipId)
    .maybeSingle();

  if (!ip) {
    return apiError(404, "PLACEMENT_NOT_FOUND", "Penempatan magang tidak ditemukan.");
  }
  if (ip.mentor_id !== actor.id) {
    return apiError(403, "FORBIDDEN", "Anda bukan mentor peserta penempatan ini.");
  }

  const { data: existing } = await db
    .from("final_evaluations")
    .select("id, status")
    .eq("internship_id", ip.id)
    .maybeSingle();

  if (existing?.status === "published") {
    return apiError(409, "EVALUATION_ALREADY_PUBLISHED", "Evaluasi yang sudah diterbitkan bersifat final.");
  }

  const finalScore = Math.round(
    (input.disciplineScore +
      input.workQualityScore +
      input.initiativeScore +
      input.collaborationScore) /
      4
  );

  const { data: saved, error } = await db
    .from("final_evaluations")
    .upsert(
      {
        internship_id: ip.id,
        mentor_id: actor.id,
        discipline_score: input.disciplineScore,
        work_quality_score: input.workQualityScore,
        initiative_score: input.initiativeScore,
        collaboration_score: input.collaborationScore,
        final_score: finalScore,
        rubric_json: input.rubricJson,
        summary_notes: input.summaryNotes,
        status: "draft",
        updated_at: new Date().toISOString()
      },
      { onConflict: "internship_id" }
    )
    .select("*")
    .single();

  if (error || !saved) {
    return apiError(500, "EVALUATION_SAVE_FAILED", error?.message ?? "Gagal menyimpan evaluasi.");
  }

  await writeAuditLog({
    actorId: actor.id,
    action: "final_evaluation_saved",
    targetType: "final_evaluation",
    targetId: saved.id,
    metadataSafe: { internshipId: ip.id, finalScore, status: saved.status }
  });

  return apiSuccess({ evaluation: saved });
}
