import React from "react";
import { useAuth } from "@/context/AuthContext";
import { AttendanceReceipt } from "./AttendanceReceipt";
import type { ReceiptData } from "./receipt";

const entry: ReceiptData = {
  name: "Nara", date: "2026-12-22", office: "Kantor Pusat", timeWib: "07:27:00",
  eventType: "in", validationStatus: "approved", dailyStatus: "sudah_masuk", lateMinutes: 0,
  radius: 100, distanceMeters: 35, accuracy: 10, reasonCode: "WITHIN_RADIUS"
};
export const receiptChoices: [string, ReceiptData][] = [
  ["Bukti Masuk — Tepat waktu", entry],
  ["Bukti Masuk — Menunggu tinjauan Mentor", {
    ...entry, validationStatus: "pending_review", dailyStatus: "menunggu_tinjauan",
    reasonCode: "BORDERLINE_GPS", distanceMeters: 98
  }],
  ["Bukti Pulang — Lengkap", {
    ...entry, eventType: "out", dailyStatus: "lengkap", timeWib: "16:32:00", distanceMeters: 42
  }]
];

export function ReceiptSandbox({ index, close }: { index: number; close: () => void }) {
  const { authenticated } = useAuth();
  if (!__DEV__ || !authenticated) return null;
  return <AttendanceReceipt data={receiptChoices[index][1]} home={close} />;
}
