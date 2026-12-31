import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";
import { createSafeNotification } from "@/lib/server/notifications";

const CreateTaskSchema = z.object({
  internshipId: z.string().uuid("ID penempatan harus valid."),
  title: z.string().transform((s) => s.trim()).refine((s) => s.length > 0, {
    message: "Judul tugas wajib diisi."
  }),
  description: z.string().optional().nullable(),
  priority: z.enum(["low", "medium", "high"]).optional().default("medium"),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tenggat harus YYYY-MM-DD.").optional().nullable()
});

/** GET /api/v1/tasks — Daftar penugasan terstruktur sesuai cakupan peran (L-01). */
export async function GET(request: NextRequest) {
  const auth = await requireActor(request, {
    rateLimit: { scope: "tasks:list", maxRequests: 60 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const db = getSupabaseAdmin();
  const statusFilter = new URL(request.url).searchParams.get("status");
  const internshipIdFilter = new URL(request.url).searchParams.get("internshipId");

  let ipQuery = db.from("internships").select("id, intern_id, mentor_id, unit_id");
  if (actor.role === "intern") {
    ipQuery = ipQuery.eq("intern_id", actor.id);
  } else if (actor.role === "mentor") {
    ipQuery = ipQuery.eq("mentor_id", actor.id);
  }

  const { data: ips, error: ipErr } = await ipQuery;
  if (ipErr) {
    return apiError(500, "TASKS_SCOPE_FAILED", ipErr.message);
  }
  const allowedIds = (ips ?? []).map((p) => p.id);
  if (allowedIds.length === 0) {
    return apiSuccess({ items: [] });
  }

  let q = db
    .from("tasks")
    .select(
      "*, internship:internships(id, intern_id, mentor_id, intern:profiles!internships_intern_id_fkey(id, full_name, intern_code)), linked_log:daily_logs(id, progress_summary, progress_percent)"
    )
    .in("internship_id", allowedIds)
    .order("created_at", { ascending: false });

  if (statusFilter && statusFilter !== "all") {
    q = q.eq("status", statusFilter);
  }
  if (internshipIdFilter) {
    q = q.eq("internship_id", internshipIdFilter);
  }

  const { data, error } = await q;
  if (error) {
    if (error.code === "42P01") {
      return apiSuccess({ items: [], migrationPending: true });
    }
    return apiError(500, "TASKS_FETCH_FAILED", error.message);
  }

  return apiSuccess({ items: data ?? [] });
}

/** POST /api/v1/tasks — Mentor membuat tugas terstruktur untuk peserta bimbingannya (L-01). */
export async function POST(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["mentor"],
    rateLimit: { scope: "tasks:create", maxRequests: 30 }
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

  const parsed = CreateTaskSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data tugas tidak valid.");
  }
  const input = parsed.data;
  const db = getSupabaseAdmin();

  const { data: ip } = await db
    .from("internships")
    .select("id, intern_id, mentor_id")
    .eq("id", input.internshipId)
    .maybeSingle();

  if (!ip) {
    return apiError(404, "PLACEMENT_NOT_FOUND", "Penempatan peserta tidak ditemukan.");
  }
  if (ip.mentor_id !== actor.id) {
    return apiError(403, "FORBIDDEN", "Anda bukan pembimbing peserta penempatan ini.");
  }

  const { data: created, error } = await db
    .from("tasks")
    .insert({
      internship_id: ip.id,
      created_by: actor.id,
      title: input.title,
      description: input.description?.trim() || null,
      priority: input.priority,
      due_date: input.dueDate ?? null,
      status: "todo"
    })
    .select("*")
    .single();

  if (error || !created) {
    return apiError(500, "TASK_CREATE_FAILED", error?.message ?? "Gagal membuat penugasan.");
  }

  await Promise.all([
    writeAuditLog({
      actorId: actor.id,
      action: "mentor_task_created",
      targetType: "task",
      targetId: created.id,
      metadataSafe: {
        internshipId: ip.id,
        priority: input.priority,
        dueDate: input.dueDate ?? null
      }
    }),
    createSafeNotification({
      userId: ip.intern_id,
      role: "intern",
      category: "task_assigned",
      title: "Penugasan baru dari Mentor",
      bodySafe: `Tugas "${input.title}" telah ditetapkan${input.dueDate ? ` (tenggat ${input.dueDate})` : ""}.`,
      dedupKey: `task_assigned:${created.id}`
    })
  ]);

  return apiSuccess({ task: created }, 201);
}
