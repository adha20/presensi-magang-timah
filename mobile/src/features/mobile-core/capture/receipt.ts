import type { AttendanceDayItem, AttendanceSubmitResponse } from "@/types/api";
import { formatWibDateLong, getDailyStatusBadge } from "@/utils/format";

export type ReceiptData = Pick<AttendanceSubmitResponse,
  "eventType" | "validationStatus" | "lateMinutes" | "dailyStatus" | "timeWib" | "distanceMeters" | "reasonCode"
> & {
  date: string;
  name?: string;
  office?: string;
  radius: number | null;
  accuracy: number | null;
};

export function receiptDate(utc: string) {
  const time = Date.parse(utc);
  return Number.isFinite(time) ? new Date(time + 7 * 3600000).toISOString().slice(0, 10) : "";
}

export function recordedLocation(days: AttendanceDayItem[], result: AttendanceSubmitResponse) {
  const day = days.find(d => d.id === result.attendanceDayId);
  const event = day?.attendance_events?.find(e => e.id === result.eventId && e.event_type === result.eventType);
  if (!day || !event) return null;
  const radius = "location_snapshot_radius" in day ? Number(day.location_snapshot_radius) : NaN;
  return {
    office: day.location_snapshot_name?.trim(),
    radius: Number.isFinite(radius) && radius > 0 ? radius : null,
    accuracy: event.accuracy_m != null && Number.isFinite(event.accuracy_m) ? event.accuracy_m : null
  };
}

export function receiptLabels(data: ReceiptData) {
  const incoming = data.eventType === "in";
  const pending = data.validationStatus === "pending_review" || data.dailyStatus === "menunggu_tinjauan";
  const approved = data.validationStatus === "approved" && !pending;
  const complete = approved && !incoming && data.dailyStatus === "lengkap";
  const timed = approved && incoming && Number.isFinite(data.lateMinutes) && data.lateMinutes >= 0;
  const time = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(data.timeWib);
  const first = data.name?.trim().split(/\s+/)[0];
  const status = pending ? "Menunggu tinjauan Mentor"
    : complete ? "Lengkap"
    : timed ? data.lateMinutes === 0 ? "Tepat waktu" : "Terlambat " + data.lateMinutes + " menit"
    : approved && data.dailyStatus && data.dailyStatus !== "lengkap" ? getDailyStatusBadge(data.dailyStatus).label
    : "—";
  return {
    kind: incoming ? "masuk" : "pulang",
    greeting: (incoming ? "Selamat bekerja" : "Terima kasih") + (first ? ", " + first : "") + "!",
    date: data.date ? formatWibDateLong(data.date).replace(/^.*?, /, "") : "—",
    time: time ? time[1] + "." + time[2] + " WIB" : "—",
    pending, status, accent: complete || (timed && data.lateMinutes === 0)
  };
}
