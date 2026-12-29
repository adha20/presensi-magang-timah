import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { validateAndStripJpegExif } from "@/lib/domain/image-jpeg";
import { rollbackEvidence, storeEvidenceFile } from "@/lib/server/attendance-service";
import { writeAuditLog } from "@/lib/server/audit";
import { toWibDateString } from "@/lib/domain/time-wib";
import {
  enrollFaceWithProvider,
  getFaceServiceCapabilities
} from "@/lib/server/face-service";

/** GET /api/v1/admin/face-enrollment — Daftar status pendaftaran wajah peserta P2 (Admin). */
export async function GET(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["admin"],
    rateLimit: { scope: "admin:face_enrollment_list", maxRequests: 40 }
  });
  if ("response" in auth) {
    return auth.response;
  }

  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("face_enrollments")
    .select(
      "*, intern:profiles!face_enrollments_intern_id_fkey(id, full_name, intern_code, unit_id)"
    )
    .order("updated_at", { ascending: false });

  if (error) {
    if (error.code === "42P01") {
      return apiSuccess({
        items: [],
        capabilities: getFaceServiceCapabilities(),
        migrationPending: true
      });
    }
    return apiError(500, "FACE_ENROLLMENT_QUERY_FAILED", error.message);
  }

  return apiSuccess({
    items: data ?? [],
    capabilities: getFaceServiceCapabilities()
  });
}

/**
 * POST /api/v1/admin/face-enrollment (P2 11.2)
 * Mendukung unggahan foto JPEG asli (diekstrak melalui FastAPI/Face++ & strip EXIF)
 * ataupun pendaftaran mode simulasi dengan persetujuan privasi wajib (consentRecorded: true).
 */
export async function POST(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["admin"],
    rateLimit: { scope: "admin:face_enrollment_write", maxRequests: 20 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();

  let internId = "";
  let consentRecorded = false;
  let consentNote = "";
  let rawPhotoBytes: Buffer | null = null;

  if (contentType.includes("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return apiError(422, "INVALID_FORM_DATA", "Permintaan multipart tidak valid.");
    }
    internId = String(form.get("internId") ?? "").trim();
    consentRecorded = String(form.get("consentRecorded") ?? "false").toLowerCase() === "true";
    consentNote = String(form.get("consentNote") ?? "").trim();
    const photoFile = form.get("photo");
    if (photoFile instanceof File) {
      rawPhotoBytes = Buffer.from(await photoFile.arrayBuffer());
    }
  } else {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
    }
    internId = String(body.internId ?? "").trim();
    consentRecorded = body.consentRecorded === true;
    consentNote = String(body.consentNote ?? "").trim();
    const rawB64 = String(body.photoBase64 ?? "").replace(/^data:image\/jpeg;base64,/i, "").trim();
    if (rawB64) {
      rawPhotoBytes = Buffer.from(rawB64, "base64");
    }
  }

  if (!internId) {
    return apiError(422, "INTERN_ID_REQUIRED", "Peserta wajib dipilih.");
  }
  if (!consentRecorded) {
    return apiError(
      422,
      "CONSENT_REQUIRED",
      "Persetujuan privasi & pemrosesan biometrik peserta wajib dikonfirmasi sebelum pendaftaran wajah."
    );
  }

  const db = getSupabaseAdmin();
  const { data: internProfile } = await db
    .from("profiles")
    .select("id, full_name, role, unit_id")
    .eq("id", internId)
    .eq("role", "intern")
    .maybeSingle();

  if (!internProfile) {
    return apiError(404, "INTERN_NOT_FOUND", "Peserta magang tidak ditemukan.");
  }

  let cleanPhotoBuffer: Buffer | null = null;
  let storedEvidence: { evidenceId: string; storageKey: string } | null = null;

  if (rawPhotoBytes) {
    let cleanJpeg;
    try {
      cleanJpeg = validateAndStripJpegExif(rawPhotoBytes);
    } catch (err) {
      return apiError(422, "INVALID_PHOTO", (err as Error).message);
    }
    cleanPhotoBuffer = cleanJpeg.buffer;
    storedEvidence = await storeEvidenceFile({
      ownerId: internId,
      kind: "face_enrollment",
      buffer: cleanJpeg.buffer,
      mimeType: "image/jpeg",
      widthPx: cleanJpeg.width,
      heightPx: cleanJpeg.height,
      sha256: cleanJpeg.sha256,
      workDateWib: toWibDateString(new Date())
    });
  }

  try {
    const providerResult = await enrollFaceWithProvider({
      internId,
      photoBuffer: cleanPhotoBuffer
    });

    const nowIso = new Date().toISOString();
    const { data: enrollment, error: upErr } = await db
      .from("face_enrollments")
      .upsert(
        {
          intern_id: internId,
          enrolled_by: actor.id,
          evidence_id: storedEvidence?.evidenceId ?? null,
          face_token: providerResult.faceToken,
          provider: providerResult.provider,
          quality_score: providerResult.qualityScore,
          status: "active",
          consent_recorded: true,
          consent_note: consentNote || "Persetujuan pemrosesan wajah dicatat oleh Admin.",
          enrolled_at: nowIso,
          updated_at: nowIso
        },
        { onConflict: "intern_id" }
      )
      .select("*")
      .single();

    if (upErr || !enrollment) {
      throw new Error(upErr?.message ?? "Gagal menyimpan pendaftaran wajah.");
    }

    await writeAuditLog({
      actorId: actor.id,
      action: "face_enrollment_saved",
      targetType: "face_enrollment",
      targetId: enrollment.id,
      metadataSafe: {
        internId,
        provider: providerResult.provider,
        hasPhoto: Boolean(storedEvidence)
      }
    });

    return apiSuccess(
      {
        enrollment,
        message: providerResult.reason
      },
      201
    );
  } catch (err) {
    if (storedEvidence) {
      await rollbackEvidence(storedEvidence.evidenceId, storedEvidence.storageKey);
    }
    return apiError(422, "FACE_ENROLLMENT_FAILED", (err as Error).message);
  }
}

/** DELETE /api/v1/admin/face-enrollment?internId=... — Cabut status biometrik peserta. */
export async function DELETE(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["admin"],
    rateLimit: { scope: "admin:face_enrollment_revoke", maxRequests: 20 }
  });
  if ("response" in auth) {
    return auth.response;
  }

  const internId = new URL(request.url).searchParams.get("internId")?.trim();
  if (!internId) {
    return apiError(422, "INTERN_ID_REQUIRED", "Parameter query internId wajib diisi.");
  }

  const db = getSupabaseAdmin();
  const { data: updated, error } = await db
    .from("face_enrollments")
    .update({ status: "revoked", updated_at: new Date().toISOString() })
    .eq("intern_id", internId)
    .select("*")
    .maybeSingle();

  if (error) {
    return apiError(500, "FACE_REVOKE_FAILED", error.message);
  }
  if (!updated) {
    return apiError(404, "FACE_ENROLLMENT_NOT_FOUND", "Data pendaftaran wajah tidak ditemukan.");
  }

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "face_enrollment_revoked",
    targetType: "face_enrollment",
    targetId: updated.id,
    metadataSafe: { internId }
  });

  return apiSuccess({ enrollment: updated });
}
