/**
 * Implementasi jarak Haversine & evaluasi GPS Bagian 4 SRS PT TIMAH:
 * - Jarak garis lurus permukaan bumi dalam meter.
 * - Validasi usia sampel <= 60 detik & toleransi clock skew masa depan <= 30 detik.
 * - Deteksi Mock GPS -> wajib ditinjau Mentor.
 * - Urutan keputusan d + a <= R vs d - a > R vs zona irisan dekat batas.
 */

const EARTH_RADIUS_METERS = 6_371_000;
export const MAX_GPS_SAMPLE_AGE_SECONDS = 60;
export const MAX_GPS_FUTURE_SKEW_SECONDS = 30;
export const DEFAULT_MAX_GPS_ACCURACY_METERS = 50;

export interface GpsEvaluationInput {
  lat: number;
  lng: number;
  accuracy: number;
  sampledAtUtc: Date;
  serverNowUtc: Date;
  isMockGps: boolean;
  targetLat: number;
  targetLng: number;
  radiusMeters: number;
  maxAccuracyMeters?: number;
}

export interface GpsEvaluationResult {
  outcome: "approved" | "pending_review" | "rejected";
  httpStatus: 200 | 422;
  distanceMeters: number;
  reasonCode: string;
  message: string;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Menghitung jarak Haversine dalam meter (dibulatkan 2 desimal). */
export function calculateHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);
  const dPhi = toRadians(lat2 - lat1);
  const dLambda = toRadians(lng2 - lng1);

  const sinHalfPhi = Math.sin(dPhi / 2);
  const sinHalfLambda = Math.sin(dLambda / 2);

  const h =
    sinHalfPhi * sinHalfPhi +
    Math.cos(phi1) * Math.cos(phi2) * sinHalfLambda * sinHalfLambda;

  // Clamp [0, 1] untuk menghindari galat floating-point > 1
  const clampedH = Math.min(1, Math.max(0, h));
  const c = 2 * Math.atan2(Math.sqrt(clampedH), Math.sqrt(1 - clampedH));
  return Math.round(EARTH_RADIUS_METERS * c * 100) / 100;
}

export function evaluateGpsCheck(input: GpsEvaluationInput): GpsEvaluationResult {
  const maxAccuracy = input.maxAccuracyMeters ?? DEFAULT_MAX_GPS_ACCURACY_METERS;

  if (
    !Number.isFinite(input.lat) ||
    !Number.isFinite(input.lng) ||
    input.lat < -90 ||
    input.lat > 90 ||
    input.lng < -180 ||
    input.lng > 180
  ) {
    return {
      outcome: "rejected",
      httpStatus: 422,
      distanceMeters: 0,
      reasonCode: "INVALID_COORDINATES",
      message: "Koordinat GPS tidak valid. Silakan ambil ulang lokasi."
    };
  }

  if (!Number.isFinite(input.accuracy) || input.accuracy <= 0 || input.accuracy > maxAccuracy) {
    return {
      outcome: "rejected",
      httpStatus: 422,
      distanceMeters: 0,
      reasonCode: "GPS_ACCURACY_TOO_POOR",
      message: `Akurasi GPS belum memenuhi syarat (maksimum ${maxAccuracy} m). Silakan ukur ulang atau ajukan koreksi.`
    };
  }

  if (Number.isNaN(input.sampledAtUtc.getTime())) {
    return {
      outcome: "rejected",
      httpStatus: 422,
      distanceMeters: 0,
      reasonCode: "INVALID_SAMPLE_TIME",
      message: "Waktu pengambilan sampel GPS tidak valid."
    };
  }

  const diffSeconds = (input.serverNowUtc.getTime() - input.sampledAtUtc.getTime()) / 1000;
  if (diffSeconds > MAX_GPS_SAMPLE_AGE_SECONDS) {
    return {
      outcome: "rejected",
      httpStatus: 422,
      distanceMeters: 0,
      reasonCode: "GPS_SAMPLE_EXPIRED",
      message: `Sampel GPS sudah kedaluwarsa (> ${MAX_GPS_SAMPLE_AGE_SECONDS} detik). Silakan ukur ulang lokasi.`
    };
  }
  if (diffSeconds < -MAX_GPS_FUTURE_SKEW_SECONDS) {
    return {
      outcome: "rejected",
      httpStatus: 422,
      distanceMeters: 0,
      reasonCode: "GPS_SAMPLE_FUTURE_TIMESTAMP",
      message: "Waktu sampel GPS perangkat tidak wajar dibanding waktu server. Periksa sinkronisasi jam perangkat."
    };
  }

  const distance = calculateHaversineMeters(
    input.lat,
    input.lng,
    input.targetLat,
    input.targetLng
  );

  // Urutan 3: Deteksi lokasi simulasi (Mock GPS)
  if (input.isMockGps) {
    return {
      outcome: "pending_review",
      httpStatus: 200,
      distanceMeters: distance,
      reasonCode: "MOCK_GPS_DETECTED",
      message: "Terdeteksi sinyal lokasi simulasi; presensi dicatat dengan status Menunggu tinjauan Mentor."
    };
  }

  // Urutan 4: Pasti berada di dalam radius (d + a <= R)
  if (distance + input.accuracy <= input.radiusMeters) {
    return {
      outcome: "approved",
      httpStatus: 200,
      distanceMeters: distance,
      reasonCode: "WITHIN_RADIUS",
      message: "Lokasi valid di dalam radius penempatan."
    };
  }

  // Urutan 5: Pasti berada di luar radius (d - a > R)
  if (distance - input.accuracy > input.radiusMeters) {
    return {
      outcome: "rejected",
      httpStatus: 422,
      distanceMeters: distance,
      reasonCode: "OUT_OF_RADIUS",
      message: `Lokasi Anda di luar area penempatan (${Math.round(distance)} m dari titik acuan, radius ${input.radiusMeters} m). Silakan ukur ulang atau ajukan koreksi.`
    };
  }

  // Urutan 6: Irisan batas radius (d - a <= R < d + a)
  return {
    outcome: "pending_review",
    httpStatus: 200,
    distanceMeters: distance,
    reasonCode: "BORDERLINE_GPS",
    message: `Posisi dekat batas radius (${Math.round(distance)} m ± ${Math.round(input.accuracy)} m); dikirim sebagai Menunggu tinjauan Mentor.`
  };
}
