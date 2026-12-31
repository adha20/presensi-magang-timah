import React, { useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { CameraStage, PhotoPreview, type Photo } from "./CameraStage";
import { Action, CaptureNotice, CapturePage, s } from "./CaptureUi";
import { useCapturePermission } from "./useCapturePermission";
import { readPhoto } from "./photo";

export function CameraSandbox({ close }: { close: () => void }) {
  const { authenticated } = useAuth();
  if (!__DEV__ || !authenticated) return null;
  return <LocalCamera close={close} />;
}

function LocalCamera({ close }: { close: () => void }) {
  const permission = useCapturePermission(true);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<"idle" | "busy" | "valid" | "invalid">("idle");
  const lock = useRef(false);
  const busy = status === "busy";
  const banner = <Text style={[s.hint, { marginTop: 0, marginBottom: 8 }]}>UJI LOKAL · Tanpa GPS dan unggahan</Text>;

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
  if (!photo) return <CameraStage mode="in" active={permission.active} banner={banner} back={close} onPhoto={setPhoto} />;

  return (
    <PhotoPreview photo={photo} location="Uji lokal" caption="Tanpa GPS" banner={banner}
      busy={busy} back={close} onLoad={() => setLoaded(true)}
      onError={() => { setLoaded(false); setStatus("invalid"); }}>
      {status === "invalid" && <CaptureNotice kind="invalid" />}
      {status === "valid" && <Text accessibilityRole="alert" style={s.detail}>Foto valid. Tidak ada data yang dikirim.</Text>}
      <View style={{ marginTop: 18 }}>
        <Action light title={busy ? "Memeriksa foto…" : "Simulasi lokal · Periksa foto"}
          busy={busy} press={loaded && status !== "invalid" ? simulate : undefined} />
        <Action secondary light title="Ambil ulang" press={busy ? undefined : () => {
          setStatus("idle");
          setLoaded(false);
          setPhoto(null);
        }} />
      </View>
    </PhotoPreview>
  );
}
