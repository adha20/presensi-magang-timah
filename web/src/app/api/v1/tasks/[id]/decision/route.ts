import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";
import { createSafeNotification } from "@/lib/server/notifications";

const TaskDecisionSchema = z.object({
  decision: z.enum(["completed", "revision"]),
  version: z.number().int().positive(),
  feedback: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length > 0, { message: "Catatan keputusan Mentor wajib diisi." })
});

/** POST /api/v1/tasks/{id}/decision — Mentor mengesahkan selesai atau mengembalikan untuk revisi (L-01). */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, {
    allowedRoles: ["mentor"],
    rateLimit: { scope: "tasks:decision", maxRequests: 30 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const { id: taskId } = await context.params;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = TaskDecisionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data keputusan tugas tidak valid.");
  }
  const input = parsed.data;
  const db = getSupabaseAdmin();

  const { data: taskRow } = await db
    .from("tasks")
    .select("*, internship:internships(intern_id, mentor_id)")
    .eq("id", taskId)
    .maybeSingle();

  if (!taskRow) {
    return apiError(404, "TASK_NOT_FOUND", "Tugas tidak ditemukan.");
  }
  const rel = taskRow.internship as unknown as { intern_id: string; mentor_id: string } | null;
  if (!rel || rel.mentor_id !== actor.id) {
    return apiError(403, "FORBIDDEN", "Anda bukan pembimbing tugas ini.");
  }
  if (taskRow.version !== input.version) {
    return apiError(409, "VERSION_CONFLICT", "Tugas telah diperbarui sebelumnya. Muat ulang data.");
  }

  const { data: updated, error } = await db
    .from("tasks")
    .update({
      status: input.decision,
      mentor_feedback: input.feedback,
      version: taskRow.version + 1,
      updated_at: new Date().toISOString()
    })
    .eq("id", taskId)
    .eq("version", input.version)
    .select("*")
    .maybeSingle();

  if (error || !updated) {
    return apiError(409, "CONCURRENT_DECISION_CONFLICT", "Gagal memperbarui status tugas karena pembaruan bersamaan.");
  }

  await writeAuditLog({
    actorId: actor.id,
    action: "mentor_task_decided",
    targetType: "task",
    targetId: taskId,
    metadataSafe: { decision: input.decision }
  });

  await createSafeNotification({
    userId: rel.intern_id,
    role: "intern",
    category: "task_decided",
    title: input.decision === "completed" ? "Tugas dinyatakan selesai" : "Tugas perlu revisi",
    bodySafe: `Mentor memberikan tinjauan pada tugas "${taskRow.title}".`,
    dedupKey: `task_decided:${taskId}:${updated.version}`
  });

  return apiSuccess({ task: updated });
}
