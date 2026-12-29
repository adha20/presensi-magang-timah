import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";
import { createSafeNotification } from "@/lib/server/notifications";
import { toWibDateString, toWibTimeString } from "@/lib/domain/time-wib";

const CommentSchema = z.object({
  commentText: z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length > 0, { message: "Komentar tidak boleh kosong." })
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, { allowedRoles: ["mentor"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const { id: logId } = await context.params;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = CommentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Komentar tidak valid.");
  }

  const db = getSupabaseAdmin();
  const { data: logRow } = await db
    .from("daily_logs")
    .select("id, attendance_day:attendance_days(work_date_wib, internship:internships(intern_id, mentor_id))")
    .eq("id", logId)
    .maybeSingle();

  if (!logRow) {
    return apiError(404, "DAILY_LOG_NOT_FOUND", "Jurnal harian tidak ditemukan.");
  }

  const dayJoin = logRow.attendance_day as unknown as {
    work_date_wib?: string;
    internship?: { intern_id?: string; mentor_id?: string };
  } | null;
  if (dayJoin?.internship?.mentor_id !== actor.id) {
    return apiError(403, "FORBIDDEN", "Anda bukan pembimbing peserta jurnal ini.");
  }

  const now = new Date();
  const { data: commentRow, error } = await db
    .from("log_comments")
    .insert({
      daily_log_id: logId,
      mentor_id: actor.id,
      comment_text: parsed.data.commentText,
      created_at: now.toISOString()
    })
    .select("*")
    .single();

  if (error || !commentRow) {
    return apiError(500, "COMMENT_SAVE_FAILED", error?.message ?? "Gagal menyimpan komentar.");
  }

  await writeAuditLog({
    actorId: actor.id,
    action: "daily_log_commented",
    targetType: "daily_log",
    targetId: logId,
    metadataSafe: { commentId: commentRow.id }
  });

  await createSafeNotification({
    userId: dayJoin?.internship?.intern_id,
    role: "intern",
    category: "journal_comment",
    title: "Komentar baru dari Mentor",
    bodySafe: `Mentor menambahkan komentar pada jurnal tanggal ${dayJoin?.work_date_wib ?? "terkait"}.`,
    dedupKey: `log_comment:${commentRow.id}`
  });

  return apiSuccess(
    {
      commentId: commentRow.id,
      dailyLogId: logId,
      authorName: actor.fullName,
      createdAtUtc: commentRow.created_at,
      dateWib: toWibDateString(now),
      timeWib: toWibTimeString(now)
    },
    201
  );
}
