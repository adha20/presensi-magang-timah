import { getSupabaseAdmin } from "./supabase-admin";

/**
 * Pencatat log audit (FR-25, S-05):
 * Hanya mencatat ID target dan ringkasan aman—tidak pernah menyimpan token,
 * bukti foto, koordinat GPS mentah, maupun teks isi penuh jurnal.
 */
export async function writeAuditLog(params: {
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  metadataSafe?: Record<string, string | number | boolean | null>;
}): Promise<void> {
  const db = getSupabaseAdmin();
  const { error } = await db.from("audit_logs").insert({
    actor_id: params.actorId,
    action: params.action,
    target_type: params.targetType,
    target_id: params.targetId,
    metadata_safe: params.metadataSafe ?? {}
  });
  if (error) {
    console.error("Gagal menulis audit_logs:", error.code, error.message);
  }
}
