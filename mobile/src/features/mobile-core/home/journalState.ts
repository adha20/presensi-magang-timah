import type { AttendanceDayItem, MeTodayResponse } from "@/types/api";

export function needsJournal(data: MeTodayResponse) {
  return data.internship.accessMode === "active" && data.primaryAction === "fill_journal"
    && data.today.hasCheckedIn && !data.today.hasJournal && !data.today.hasCheckedOut;
}

export function entryUnderReview(day: Pick<AttendanceDayItem, "attendance_events" | "effective_in_event_id">) {
  const entries = day.attendance_events.filter(event =>
    event.event_type === "in" && event.validation_status !== "rejected"
  );
  const effective = entries.find(event => event.id === day.effective_in_event_id);
  if (effective) return effective.validation_status === "pending_review";
  return entries.length > 0 && entries.every(event => event.validation_status === "pending_review");
}

// Temporary UI trigger at scheduled checkout, pending SRS/backend confirmation. The server remains responsible for checkout eligibility.
export function reachedCheckout(time: string, scheduled: string) {
  const minutes = (value: string) => {
    const match = /^([01]?\d|2[0-3])[:.]([0-5]\d)(?::[0-5]\d)?$/.exec(value);
    return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  };
  return minutes(time) >= minutes(scheduled);
}

export function readyForCheckout(data: MeTodayResponse) {
  return data.internship.accessMode === "active" && data.primaryAction === "check_out"
    && data.today.hasCheckedIn && data.today.hasJournal && !data.today.hasCheckedOut;
}

export type JournalReceipt = {
  dailyLogId: string;
  attendanceDayId: string;
  workDateWib: string;
  checkoutUnlocked: boolean;
};

// Only the mounted live home listens. Never replay a receipt after logout or remount.
const listeners = new Set<(receipt: JournalReceipt) => void>();

export function onJournalSaved(listener: (receipt: JournalReceipt) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function notifyJournalSaved(receipt: JournalReceipt) {
  if (receipt?.dailyLogId && receipt.attendanceDayId && receipt.checkoutUnlocked === true) {
    listeners.forEach(listener => listener(receipt));
  }
}

export function finishedToday(data: MeTodayResponse) {
  return data.internship.accessMode === "active" && data.primaryAction === "completed"
    && data.today.hasCheckedIn && data.today.hasJournal && data.today.hasCheckedOut;
}

export function closure(data: MeTodayResponse) {
  if (data.primaryAction !== "unavailable") return null;
  const mode = data.internship.accessMode;
  if (mode === "grace_period") return "grace";
  if (mode === "not_started") return "upcoming";
  if (mode !== "active" || data.schedule.isWorkingDay) return null;
  return data.schedule.isHoliday ? "holiday" : "unscheduled";
}
