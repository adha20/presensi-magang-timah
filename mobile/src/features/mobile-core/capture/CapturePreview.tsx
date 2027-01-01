import React from "react";
import { Alert } from "react-native";
import { CameraSandbox } from "./CameraSandbox";
import { CapturePage, PermissionPanel, type NoticeKind } from "./CaptureUi";
import type { Photo } from "./CameraStage";

export const captureOptions = {
  camera: "Kamera depan dan validasi foto",
  permission: "Izin saat presensi",
  denied: "Izin ditolak",
  invalid: "Foto tidak valid",
  mismatch: "Wajah belum terverifikasi",
  enrollment: "Pendaftaran wajah diperlukan",
  service: "Gangguan verifikasi wajah",
  restart: "Foto dan GPS tidak valid",
  offline: "Koneksi terputus",
  received: "Presensi sudah diterima",
  unknown: "Status pengiriman belum diketahui"
} satisfies Record<NoticeKind | "camera" | "permission" | "denied", string>;

export type CaptureChoice = keyof typeof captureOptions;

export function CapturePreview({ mode, close, home, photo, remember }: {
  mode: CaptureChoice; close: () => void; home: () => void;
  photo: Photo | null; remember: (photo: Photo | null) => void;
}) {
  if (!__DEV__) return null;
  if (mode === "permission" || mode === "denied") {
    return (
      <CapturePage>
        <PermissionPanel denied={mode === "denied"} back={close}
          message="Simulasi izin. Pengaturan perangkat tidak berubah."
          primary={() => Alert.alert("Simulasi izin", mode === "denied"
            ? "Di aplikasi, tindakan ini membuka pengaturan perangkat."
            : "Di aplikasi, sistem akan meminta izin kamera dan lokasi.")} />
      </CapturePage>
    );
  }
  return <CameraSandbox close={close} home={home} scenario={mode === "camera" ? undefined : mode}
    initial={mode === "camera" ? null : photo} remember={remember} />;
}
