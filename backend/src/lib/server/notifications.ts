import { getSupabaseAdmin } from "./supabase-admin";

/**
 * Layanan notifikasi P1 (L-03):
 * - Idempoten satu kali per kejadian menggunakan unique key (user_id, dedup_key).
 * - Selalu aman untuk layar terkunci: tidak pernah memuat foto, URL privat, atau alasan pribadi izin/sakit.
 */
export async function createSafeNotification(params: {
  userId: string | null | undefined;
  role: "intern" | "mentor" | "admin";
  category: string;
  title: string;
  bodySafe: string;
  href?: string | null;
  dedupKey: string;
}): Promise<void> {
  if (!params.userId) {
    return;
  }

  try {
    const db = getSupabaseAdmin();
    const { error } = await db.from("notifications").upsert(
      {
        user_id: params.userId,
        role: params.role,
        category: params.category,
        title: params.title.slice(0, 140),
        body_safe: params.bodySafe.slice(0, 240),
        href: params.href ?? null,
        dedup_key: params.dedupKey
      },
      { onConflict: "user_id,dedup_key", ignoreDuplicates: true }
    );

    if (error && error.code !== "42P01") {
      console.error("Gagal menyimpan notifikasi:", error.code, error.message);
    }
  } catch {
    // Non-blocking: tidak menggagalkan transaksi utama jika tabel L-03 belum dimigrasi
  }
}
