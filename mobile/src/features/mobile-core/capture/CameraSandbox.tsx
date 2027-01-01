import React, { useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { CameraStage, PhotoPreview, type Photo } from "./CameraStage";
import { Action, CaptureNotice, CapturePage, s, type NoticeKind } from "./CaptureUi";
import { useCapturePermission } from "./useCapturePermission";
import { readPhoto } from "./photo";

type Props = {
  close: () => void;
  home: () => void;
  scenario?: NoticeKind;
  initial: Photo | null;
  remember: (photo: Photo | null) => void;
};

export function CameraSandbox(props: Props) {
  const { authenticated } = useAuth();
  if (!__DEV__ || !authenticated) return null;
  return <LocalCamera {...props} />;
}

function LocalCamera({ close, home, scenario, initial, remember }: Props) {
  const permission = useCapturePermission(true);
  const [photo, setPhoto] = useState<Photo | null>(initial ?? null);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<"idle" | "busy" | "valid" | NoticeKind>(scenario ?? "idle");
  const lock = useRef(false);
  const busy = status === "busy";
  const banner = <Text style={[s.hint, { marginTop: 0, marginBottom: 8 }]}>Foto uji tidak diunggah.</Text>;

  async function simulate() {
    if (!photo || !loaded || lock.current) return;
    lock.current = true;
    setStatus("busy");
    try {
      const file = await readPhoto(photo.uri);
      setStatus(file.base64 === photo.base64 ? "valid" : "invalid");
    } catch {
      setStatus("invalid");
    } finally {
      lock.current = false;
    }
  }

  if (permission.state !== "camera") {
    const blocked = permission.state === "blocked";
    return (
      <CapturePage>
        {banner}
        <Text style={s.heading}>Uji Kamera & Preview Foto</Text>
        <Text style={s.detail}>Izinkan kamera untuk mengambil foto uji di perangkat ini.</Text>
        {!!permission.message && <Text style={s.detail}>{permission.message}</Text>}
        {permission.state === "checking" ? <ActivityIndicator color="white" /> :
          <Action light title={blocked ? "Buka pengaturan" : "Izinkan kamera"}
            busy={permission.asking} press={blocked ? permission.settings : permission.request} />}
        <Action secondary light title="Kembali ke Beranda" press={close} />
      </CapturePage>
    );
  }
  if (!photo) return <CameraStage mode="in" active={permission.active} banner={banner} back={close} onPhoto={file => { remember(file); setPhoto(file); }} />;

  const notice = status === "idle" || status === "busy" || status === "valid" ? null : status;
  const leave = notice === "service" || notice === "enrollment" || notice === "received";
  const check = notice === "offline" || notice === "unknown";
  function retake() {
    remember(null);
    setStatus("idle");
    setLoaded(false);
    setPhoto(null);
  }

  return (
    <PhotoPreview photo={photo} location="Uji lokal" caption="Tanpa GPS"
      feedback={notice && <CaptureNotice kind={notice} time={photo.time} />}
      busy={busy} back={close} onLoad={() => setLoaded(true)} onError={() => setStatus("invalid")}>
      {status === "valid" && <Text accessibilityRole="alert" style={s.detail}>Foto valid. Tidak ada data yang dikirim.</Text>}
      <View style={{ marginTop: 18 }}>
        {leave ? <Action light hideCheck={notice !== "received"} title="Kembali ke beranda" press={home} /> :
          check ? <Action light title="Cek status pengiriman" press={() => setStatus("received")} /> :
          <>
            {!notice && <Action light title={busy ? "Memeriksa foto?" : "Simulasi lokal ? Periksa foto"}
              busy={busy} press={loaded ? simulate : undefined} />}
            <Action secondary light title={notice === "restart" ? "Ulangi presensi" : "Ambil ulang"}
              press={busy ? undefined : retake} />
          </>}
      </View>
    </PhotoPreview>
  );
}
