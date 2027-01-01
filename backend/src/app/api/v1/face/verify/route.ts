import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { validateAndStripJpegExif } from "@/lib/domain/image-jpeg";
import {
  getFaceServiceCapabilities,
  verifyFaceWithProvider
} from "@/lib/server/face-service";

/** POST /api/v1/face/verify — Endpoint uji verifikasi wajah 1:1 + liveness P2. */
export async function POST(request: NextRequest) {
  const auth = await requireActor(request, {
    rateLimit: { scope: "face:verify", maxRequests: 25 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return apiError(422, "INVALID_FORM_DATA", "Permintaan harus berupa multipart/form-data.");
  }

  const targetInternId =
    actor.role === "intern"
      ? actor.id
      : String(form.get("internId") ?? actor.id).trim();
  const photo = form.get("photo");
  if (!(photo instanceof File)) {
    return apiError(422, "PHOTO_REQUIRED", "Foto JPEG wajib diunggah.");
  }

  let cleanJpeg;
  try {
    cleanJpeg = validateAndStripJpegExif(Buffer.from(await photo.arrayBuffer()));
  } catch (err) {
    return apiError(422, "INVALID_PHOTO", (err as Error).message);
  }

  const db = getSupabaseAdmin();
  const { data: enrollment, error } = await db
    .from("face_enrollments")
    .select("*")
    .eq("intern_id", targetInternId)
    .eq("status", "active")
    .maybeSingle();

  if (error && error.code === "42P01") {
    return apiSuccess({
      capabilities: getFaceServiceCapabilities(),
      migrationPending: true,
      decision: "skipped_non_biometric"
    });
  }

  if (!enrollment?.face_token) {
    return apiError(404, "FACE_NOT_ENROLLED", "Peserta belum memiliki pendaftaran wajah aktif.");
  }

  const result = await verifyFaceWithProvider({
    photoBuffer: cleanJpeg.buffer,
    enrolledFaceToken: enrollment.face_token
  });

  return apiSuccess({
    internId: targetInternId,
    capabilities: getFaceServiceCapabilities(),
    verification: result
  });
}
