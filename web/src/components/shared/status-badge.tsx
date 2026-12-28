import React from "react";
import { cn } from "@/lib/utils";
import {
  DAILY_STATUS_STYLES,
  REQUEST_STATUS_STYLES,
} from "@/lib/constants";
import type {
  AccountAccessStatus,
  DailyStatus,
  LeaveType,
  RequestStatus,
} from "@/types/domain";

interface PillBadgeProps {
  label: string;
  bg: string;
  text: string;
  dot: string;
  className?: string;
}

export function DotPillBadge({ label, bg, text, dot, className }: PillBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold leading-none whitespace-nowrap",
        className
      )}
      style={{ backgroundColor: bg, color: text }}
    >
      <span
        className="h-[6px] w-[6px] rounded-full shrink-0"
        style={{ backgroundColor: dot }}
      />
      {label}
    </span>
  );
}

export function DailyStatusBadge({
  status,
  leaveStatus,
  leaveRequestStatus,
  isCorrected,
}: {
  status: DailyStatus;
  leaveStatus?: LeaveType | null;
  leaveRequestStatus?: RequestStatus | null;
  isCorrected?: boolean;
}) {
  if (leaveStatus && leaveRequestStatus === "pending") {
    return (
      <DotPillBadge
        label="Ditinjau"
        bg="#FFF3DB"
        text="#915609"
        dot="#E49B29"
      />
    );
  }
  if (leaveStatus && leaveRequestStatus === "approved") {
    return (
      <DotPillBadge
        label={leaveStatus === "sakit" ? "Sakit" : "Izin"}
        bg="#E2F7F9"
        text="#087180"
        dot="#039AA7"
      />
    );
  }

  const s = DAILY_STATUS_STYLES[status];
  return (
    <span className="inline-flex items-center gap-1.5">
      <DotPillBadge label={s.label} bg={s.bg} text={s.text} dot={s.dot} />
      {isCorrected && (
        <span
          className="rounded-[5px] bg-highlight px-1.5 py-0.5 text-[10px] font-semibold text-action-blue"
          title="Jam efektif diperbarui melalui koreksi yang disetujui"
        >
          [Koreksi]
        </span>
      )}
    </span>
  );
}

export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  const s = REQUEST_STATUS_STYLES[status];
  return <DotPillBadge label={s.label} bg={s.bg} text={s.text} dot={s.dot} />;
}

export function AccessStatusBadge({ status }: { status: AccountAccessStatus }) {
  if (status === "aktif") {
    return (
      <DotPillBadge
        label="Aktif"
        bg="#E1F5EB"
        text="#11735F"
        dot="#169672"
      />
    );
  }
  if (status === "kelonggaran") {
    return (
      <DotPillBadge
        label="Kelonggaran"
        bg="#FFF3DB"
        text="#915609"
        dot="#E49B29"
      />
    );
  }
  return (
    <DotPillBadge
      label="Hanya baca"
      bg="#E9EDF3"
      text="#566680"
      dot="#8090A7"
    />
  );
}

export function ActiveFlagBadge({ isActive }: { isActive: boolean }) {
  return isActive ? (
    <DotPillBadge
      label="Aktif"
      bg="#E1F5EB"
      text="#11735F"
      dot="#169672"
    />
  ) : (
    <DotPillBadge
      label="Nonaktif"
      bg="#E9EDF3"
      text="#566680"
      dot="#8090A7"
    />
  );
}

