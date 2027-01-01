import type { AttendanceSubmitResponse, MeTodayResponse } from "@/types/api";

type Permission = { granted: boolean; status: string; canAskAgain: boolean };

export function permissionState(...permissions: Permission[]) {
  const missing = permissions.filter(p => !p.granted);
  if (!missing.length) return "camera";
  if (missing.some(p => !p.canAskAgain)) return "blocked";
  return missing.some(p => p.status === "denied") ? "denied" : "permission";
}

export function validPhoto(bytes: number, width: number, height: number, jpeg: boolean) {
  return jpeg && bytes > 0 && bytes <= 2 * 1024 * 1024 && width >= 320 && height >= 320;
}

export function confirmed(res: AttendanceSubmitResponse | null, mode: "in" | "out") {
  return !!res?.eventId && !!res.attendanceDayId && res.eventType === mode &&
    (res.validationStatus === "approved" || res.validationStatus === "pending_review") &&
    !!res.timeWib;
}

export function checkRecording(data: MeTodayResponse | null, date: string, mode: "in" | "out") {
  if (!date || data?.todayWib !== date || !data.today) return "unknown";
  const recorded = mode === "in" ? data.today.hasCheckedIn : data.today.hasCheckedOut;
  if (recorded === true) return "received";
  if (recorded === false && data.primaryAction === (mode === "in" ? "check_in" : "check_out")) return "retry";
  return "unknown";
}

export const gpsErrors = new Set([
  "INVALID_COORDINATES", "GPS_ACCURACY_TOO_POOR", "INVALID_SAMPLE_TIME",
  "GPS_SAMPLE_EXPIRED", "GPS_SAMPLE_FUTURE_TIMESTAMP", "OUT_OF_RADIUS"
]);

export function captureRejection(code: string, status: number) {
  if (status === 413) return "invalid";
  if (status !== 422) return null;
  if (gpsErrors.has(code)) return "location";
  switch (code) {
    case "FACE_MISMATCH": return "mismatch";
    case "INVALID_PHOTO": return "invalid";
    case "PHOTO_REQUIRED": return "camera";
    case "FACE_ENROLLMENT_REQUIRED": return "enrollment";
    case "FACE_VERIFICATION_UNAVAILABLE": return "service";
    default: return null;
  }
}
