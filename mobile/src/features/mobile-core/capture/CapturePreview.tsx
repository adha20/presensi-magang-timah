import React from "react";
import { CaptureNotice, CapturePage, PermissionPanel } from "./CaptureUi";

export const captureOptions = {
  permission: "Izin saat presensi",
  denied: "Izin ditolak",
  invalid: "Foto tidak valid",
  offline: "Koneksi terputus",
  received: "Presensi sudah diterima",
  unknown: "Status pengiriman belum diketahui"
};

export function CapturePreview({ mode }: { mode: keyof typeof captureOptions }) {
  if (!__DEV__) return null;
  return (
    <CapturePage>
      {mode === "permission" || mode === "denied"
        ? <PermissionPanel denied={mode === "denied"} />
        : <CaptureNotice kind={mode} time="07.26" />}
    </CapturePage>
  );
}
