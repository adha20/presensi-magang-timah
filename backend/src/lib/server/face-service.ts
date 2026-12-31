import crypto from "node:crypto";

/**
 * Bridge P2 (11.2 Verifikasi wajah & deteksi pemalsuan):
 * Urutan eksekusi:
 * 1. Bila FACE_FASTAPI_URL aktif -> panggil microservice Python FastAPI (/v1/face/*).
 * 2. Bila FastAPI belum berjalan namun FACEPP_API_KEY & FACEPP_API_SECRET tersedia -> panggil Face++ REST API langsung.
 * 3. Bila kredensial/service belum tersedia -> kembalikan service_unavailable / skipped_non_biometric sesuai status konfigurasi.
 */

export type FaceProvider = "fastapi_facepp" | "facepp" | "simulation";
export type FaceVerificationDecision =
  | "passed"
  | "pending_review"
  | "skipped_non_biometric"
  | "service_unavailable";

export interface FaceEnrollmentProviderResult {
  provider: FaceProvider;
  faceToken: string;
  qualityScore: number | null;
  reason: string;
}

export interface FaceVerificationProviderResult {
  provider: FaceProvider;
  decision: FaceVerificationDecision;
  matchConfidence: number | null;
  livenessScore: number | null;
  isLive: boolean | null;
  thresholdUsed: number;
  reason: string;
}

export function isFaceVerificationEnabled(): boolean {
  return String(process.env.FACE_VERIFICATION_ENABLED ?? "false").toLowerCase() === "true";
}

export function getFaceMatchThreshold(): number {
  const parsed = Number(process.env.FACE_MATCH_THRESHOLD || "75");
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) {
    return 75;
  }
  return parsed;
}

function getFastApiConfig() {
  const url = (process.env.FACE_FASTAPI_URL || "").trim().replace(/\/$/, "");
  const secret = (process.env.FACE_FASTAPI_SECRET || "").trim();
  return { url, secret };
}

function getFacePpDirectConfig() {
  const apiKey = (process.env.FACEPP_API_KEY || "").trim();
  const apiSecret = (process.env.FACEPP_API_SECRET || "").trim();
  const baseUrl = (process.env.FACEPP_BASE_URL || "https://api-us.faceplusplus.com/facepp/v3")
    .trim()
    .replace(/\/$/, "");
  return { apiKey, apiSecret, baseUrl, configured: Boolean(apiKey && apiSecret) };
}

export function getFaceServiceCapabilities() {
  const fastapi = getFastApiConfig();
  const facepp = getFacePpDirectConfig();
  return {
    enabled: isFaceVerificationEnabled(),
    fastApiConfigured: Boolean(fastapi.url),
    faceppConfigured: facepp.configured,
    matchThreshold: getFaceMatchThreshold()
  };
}

export async function enrollFaceWithProvider(params: {
  internId: string;
  photoBuffer: Buffer | null;
}): Promise<FaceEnrollmentProviderResult> {
  const fastapi = getFastApiConfig();
  const facepp = getFacePpDirectConfig();

  if (!params.photoBuffer) {
    const simDigest = crypto.createHash("sha256").update(params.internId).digest("hex").slice(0, 16);
    return {
      provider: "simulation",
      faceToken: `sim_${simDigest}`,
      qualityScore: null,
      reason: "Pendaftaran wajah simulasi tanpa sampel gambar (tahap pra-biometrik)."
    };
  }

  // 1. Coba Python FastAPI microservice terlebih dahulu
  if (fastapi.url) {
    try {
      const form = new FormData();
      form.append("intern_id", params.internId);
      form.append(
        "photo",
        new Blob([new Uint8Array(params.photoBuffer)], { type: "image/jpeg" }),
        "enroll.jpg"
      );
      const headers: Record<string, string> = {};
      if (fastapi.secret) headers["X-Face-Service-Secret"] = fastapi.secret;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(`${fastapi.url}/v1/face/enroll`, {
          method: "POST",
          headers,
          body: form,
          signal: controller.signal
        });
        if (res.ok) {
          const json = (await res.json()) as {
            provider: FaceProvider;
            faceToken: string;
            qualityScore?: number | null;
            reason?: string;
          };
          return {
            provider: json.provider ?? "fastapi_facepp",
            faceToken: json.faceToken,
            qualityScore: json.qualityScore ?? null,
            reason: json.reason ?? "Terdaftar melalui service FastAPI."
          };
        }
        if (res.status === 422) {
          const errJson = (await res.json().catch(() => null)) as { detail?: string } | null;
          throw new Error(errJson?.detail ?? "Foto pendaftaran wajah tidak memenuhi kualitas.");
        }
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      if (err instanceof Error && !err.message.includes("fetch") && !err.name.includes("Abort")) {
        throw err;
      }
      // Lanjut ke fallback Face++ direct / simulasi bila FastAPI tidak menyala
    }
  }

  // 2. Fallback langsung ke Face++ Detect REST API bila kredensial tersedia
  if (facepp.configured) {
    const form = new FormData();
    form.append("api_key", facepp.apiKey);
    form.append("api_secret", facepp.apiSecret);
    form.append("return_attributes", "facequality,blur,headpose");
    form.append(
      "image_file",
      new Blob([new Uint8Array(params.photoBuffer)], { type: "image/jpeg" }),
      "enroll.jpg"
    );

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    let res: Response;
    try {
      res = await fetch(`${facepp.baseUrl}/detect`, {
        method: "POST",
        body: form,
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      throw new Error(`Face++ /detect gagal (${res.status}).`);
    }
    const data = (await res.json()) as {
      faces?: Array<{
        face_token: string;
        attributes?: { facequality?: { value?: number } };
      }>;
    };
    const faces = data.faces ?? [];
    if (faces.length === 0) {
      throw new Error("Wajah tidak terdeteksi pada foto pendaftaran.");
    }
    if (faces.length > 1) {
      throw new Error("Terdeteksi lebih dari satu wajah pada foto pendaftaran.");
    }
    return {
      provider: "facepp",
      faceToken: faces[0].face_token,
      qualityScore: Number(faces[0].attributes?.facequality?.value ?? 0),
      reason: "Template wajah diekstrak melalui Face++ Detect REST API."
    };
  }

  // 3. Fallback aman bila FastAPI & Face++ key belum dikonfigurasi
  const digest = crypto.createHash("sha256").update(params.photoBuffer).digest("hex").slice(0, 16);
  return {
    provider: "simulation",
    faceToken: `sim_${digest}`,
    qualityScore: 100,
    reason: "Kredensial Face++ belum diatur; token wajah dibuat pada mode simulasi aman."
  };
}

const FACEPP_IMAGE_ERROR_TOKENS = [
  "INVALID_IMAGE_SIZE",
  "IMAGE_FILE_TOO_LARGE",
  "IMAGE_ERROR_UNSUPPORTED_FORMAT"
];

function classifyFacePpCompareError(
  status: number,
  errText: string,
  threshold: number
): FaceVerificationProviderResult {
  const isPhotoRejection =
    status === 400 && FACEPP_IMAGE_ERROR_TOKENS.some((token) => errText.includes(token));
  if (isPhotoRejection) {
    return {
      provider: "facepp",
      decision: "pending_review",
      matchConfidence: 0,
      livenessScore: null,
      isLive: false,
      thresholdUsed: threshold,
      reason:
        "Ukuran atau resolusi foto presensi tidak valid untuk verifikasi wajah (minimal 320x320 px, maksimal 4096x4096 px & 2 MB). Silakan ambil ulang foto wajah."
    };
  }
  return {
    provider: "facepp",
    decision: "service_unavailable",
    matchConfidence: null,
    livenessScore: null,
    isLive: null,
    thresholdUsed: threshold,
    reason: `Layanan verifikasi wajah Face++ gagal memproses (HTTP ${status}${errText ? ` · ${errText}` : ""}). Silakan coba ambil ulang foto.`
  };
}

export async function verifyFaceWithProvider(params: {
  photoBuffer: Buffer;
  enrolledFaceToken: string;
  enrolledPhotoBuffer?: Buffer | null;
}): Promise<FaceVerificationProviderResult> {
  const threshold = getFaceMatchThreshold();
  const fastapi = getFastApiConfig();
  const facepp = getFacePpDirectConfig();

  if (params.enrolledFaceToken.startsWith("sim_") && !params.enrolledPhotoBuffer) {
    return {
      provider: "simulation",
      decision: "skipped_non_biometric",
      matchConfidence: null,
      livenessScore: null,
      isLive: null,
      thresholdUsed: threshold,
      reason: "Peserta terdaftar pada mode simulasi non-biometrik."
    };
  }

  if (fastapi.url) {
    try {
      const form = new FormData();
      form.append("enrolled_face_token", params.enrolledFaceToken);
      form.append(
        "photo",
        new Blob([new Uint8Array(params.photoBuffer)], { type: "image/jpeg" }),
        "verify.jpg"
      );
      if (params.enrolledPhotoBuffer) {
        form.append(
          "enrolled_photo",
          new Blob([new Uint8Array(params.enrolledPhotoBuffer)], { type: "image/jpeg" }),
          "enroll.jpg"
        );
      }
      const headers: Record<string, string> = {};
      if (fastapi.secret) headers["X-Face-Service-Secret"] = fastapi.secret;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(`${fastapi.url}/v1/face/verify`, {
          method: "POST",
          headers,
          body: form,
          signal: controller.signal
        });
        if (res.ok) {
          const fastapiResult = (await res.json()) as FaceVerificationProviderResult;
          // Jika FastAPI merespons service_unavailable atau simulation sementara Face++ direct siap, lanjutkan fallback ke Face++ direct
          const shouldFallbackDirect =
            facepp.configured &&
            (fastapiResult.decision === "service_unavailable" ||
              fastapiResult.decision === "skipped_non_biometric");
          if (!shouldFallbackDirect) {
            return fastapiResult;
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Fall back to direct Face++ API or service_unavailable
    }
  }

  if (facepp.configured) {
    try {
      const runCompare = async (usePhotoFallback: boolean) => {
        const form = new FormData();
        form.append("api_key", facepp.apiKey);
        form.append("api_secret", facepp.apiSecret);
        if (usePhotoFallback && params.enrolledPhotoBuffer) {
          form.append(
            "image_file1",
            new Blob([new Uint8Array(params.enrolledPhotoBuffer)], { type: "image/jpeg" }),
            "enroll.jpg"
          );
        } else {
          form.append("face_token1", params.enrolledFaceToken);
        }
        form.append(
          "image_file2",
          new Blob([new Uint8Array(params.photoBuffer)], { type: "image/jpeg" }),
          "verify.jpg"
        );
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12_000);
        try {
          return await fetch(`${facepp.baseUrl}/compare`, {
            method: "POST",
            body: form,
            signal: controller.signal
          });
        } finally {
          clearTimeout(timer);
        }
      };

      let res = await runCompare(Boolean(params.enrolledPhotoBuffer && params.enrolledFaceToken.startsWith("sim_")));
      let errText = "";

      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error_message?: string } | null;
        errText = errJson?.error_message ?? "";

        // Token /detect Face++ kedaluwarsa setelah 72 jam — fallback otomatis pakai foto pendaftaran tersimpan
        if (
          res.status === 400 &&
          params.enrolledPhotoBuffer &&
          (errText.includes("INVALID_FACE_TOKEN") || errText.includes("face_token1"))
        ) {
          res = await runCompare(true);
          if (!res.ok) {
            const retryErr = (await res.json().catch(() => null)) as { error_message?: string } | null;
            errText = retryErr?.error_message ?? errText;
          }
        }
      }

      if (!res.ok) {
        return classifyFacePpCompareError(res.status, errText, threshold);
      }
      const data = (await res.json()) as {
        confidence?: number;
        thresholds?: { "1e-3"?: number; "1e-4"?: number; "1e-5"?: number };
        faces1?: unknown[];
        faces2?: unknown[];
      };
      if (Array.isArray(data.faces2) && data.faces2.length === 0) {
        return {
          provider: "facepp",
          decision: "pending_review",
          matchConfidence: 0,
          livenessScore: null,
          isLive: false,
          thresholdUsed: threshold,
          reason: "Wajah tidak terdeteksi jelas pada foto presensi. Pastikan wajah menghadap kamera dengan pencahayaan cukup."
        };
      }
      const confidence = Number(data.confidence ?? 0);
      const strict1e5 = Number(data.thresholds?.["1e-5"] ?? 0);
      const effectiveThreshold = Number.isFinite(strict1e5)
        ? Math.round(Math.max(threshold, strict1e5) * 100) / 100
        : threshold;
      const passed = confidence >= effectiveThreshold;
      return {
        provider: "facepp",
        decision: passed ? "passed" : "pending_review",
        matchConfidence: Math.round(confidence * 100) / 100,
        livenessScore: null,
        isLive: null,
        thresholdUsed: effectiveThreshold,
        reason: passed
          ? "Pencocokan wajah 1:1 Face++ lulus."
          : `Wajah tidak cocok dengan data terdaftar (skor ${confidence.toFixed(1)} < ambang ${effectiveThreshold}).`
      };
    } catch {
      return {
        provider: "facepp",
        decision: "service_unavailable",
        matchConfidence: null,
        livenessScore: null,
        isLive: null,
        thresholdUsed: threshold,
        reason: "Layanan Face++ tidak dapat dihubungi saat ini. Periksa koneksi server lalu coba ulang presensi."
      };
    }
  }

  return {
    provider: "simulation",
    decision: "service_unavailable",
    matchConfidence: null,
    livenessScore: null,
    isLive: null,
    thresholdUsed: threshold,
    reason: "Layanan verifikasi wajah & kredensial Face++ belum tersedia di server."
  };
}
