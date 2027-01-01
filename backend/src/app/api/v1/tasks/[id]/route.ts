import { NextRequest } from "next/server";
import { z } from "zod";
import { getInternPlacementContext, requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";
import { createSafeNotification } from "@/lib/server/notifications";

const UpdateTaskSchema = z.object({
  status: z.enum(["todo", "in_progress", "submitted"]).optional(),
  linkedDailyLogId: z.string().uuid().optional().nullable(),
  title: z.string().transform((s) => s.trim()).optional(),
  description: z.string().optional().nullable(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable()
});

/**
 * PATCH /api/v1/tasks/{id}
 * - Peserta: memperbarui status progres ('todo' | 'in_progress' | 'submitted') & menautkan jurnal harian.
 * - Mentor: mengubah rincian tugas.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, {
    allowedRoles: ["intern", "mentor"],
    rateLimit: { scope: "tasks:update", maxRequests: 40 }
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

  const parsed = UpdateTaskSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data pembaruan tugas tidak valid.");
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
  if (!rel) {
    return apiError(422, "PLACEMENT_NOT_FOUND", "Penempatan tugas tidak valid.");
  }

  const patchData: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
    version: taskRow.version + 1
  };

  if (actor.role === "intern") {
    if (rel.intern_id !== actor.id) {
      return apiError(403, "FORBIDDEN", "Anda bukan pemilik tugas ini.");
    }
    const { ctx } = await getInternPlacementContext(actor.id, new Date());
    if (ctx?.accessMode === "frozen_view_only") {
      return apiError(403, "ACCOUNT_FROZEN_VIEW_ONLY", "Akun View-Only tidak dapat memperbarui status tugas.");
    }
    if (taskRow.status === "completed") {
      return apiError(409, "TASK_ALREADY_COMPLETED", "Tugas yang sudah disahkan selesai tidak dapat diubah lagi.");
    }
    if (input.status) patchData.status = input.status;
    if (input.linkedDailyLogId !== undefined) {
      if (input.linkedDailyLogId) {
        const { data: logRow } = await db
          .from("daily_logs")
          .select("id, attendance_day:attendance_days(internship_id)")
          .eq("id", input.linkedDailyLogId)
          .maybeSingle();
        const logIp = (logRow?.attendance_day as unknown as { internship_id?: string } | null)?.internship_id;
        if (!logRow || logIp !== taskRow.internship_id) {
          return apiError(422, "INVALID_DAILY_LOG", "Jurnal yang ditautkan bukan milik penempatan Anda.");
        }
      }
      patchData.linked_daily_log_id = input.linkedDailyLogId;
    }
  } else {
    if (rel.mentor_id !== actor.id) {
      return apiError(403, "FORBIDDEN", "Anda bukan pembimbing tugas ini.");
    }
    if (input.title !== undefined && input.title.length > 0) patchData.title = input.title;
    if (input.description !== undefined) patchData.description = input.description?.trim() || null;
    if (input.priority !== undefined) patchData.priority = input.priority;
    if (input.dueDate !== undefined) patchData.due_date = input.dueDate;
  }

  const { data: updated, error } = await db
    .from("tasks")
    .update(patchData)
    .eq("id", taskId)
    .select("*")
    .single();

  if (error || !updated) {
    return apiError(500, "TASK_UPDATE_FAILED", error?.message ?? "Gagal memperbarui tugas.");
  }

  await writeAuditLog({
    actorId: actor.id,
    action: "task_updated",
    targetType: "task",
    targetId: taskId,
    metadataSafe: { status: updated.status, role: actor.role }
  });

  if (actor.role === "intern" && updated.status === "submitted") {
    await createSafeNotification({
      userId: rel.mentor_id,
      role: "mentor",
      category: "task_submitted",
      title: "Tugas siap ditinjau",
      bodySafe: `Peserta menandai tugas "${updated.title}" sebagai selesai dikerjakan.`,
      dedupKey: `task_submitted:${updated.id}:${updated.version}`
    });
  }

  return apiSuccess({ task: updated });
}
