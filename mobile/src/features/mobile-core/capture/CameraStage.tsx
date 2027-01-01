import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView } from "expo-camera";
import { COLORS } from "@/theme/tokens";
import { formatUtcToWibTime } from "@/utils/format";
import { CaptureNotice, CapturePage, PhotoFrame, s } from "./CaptureUi";
import { readPhoto } from "./photo";
import { withDeadline } from "./deadline";

function selectSafePictureSize(sizes: string[]): string | undefined {
  const parsed = sizes
    .map((label) => {
      const match = /^(\d+)x(\d+)$/i.exec(label.trim());
      if (!match) return null;
      const w = Number(match[1]);
      const h = Number(match[2]);
      return { label, w, h, maxDim: Math.max(w, h), minDim: Math.min(w, h) };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .filter((item) => item.minDim >= 480 && item.maxDim <= 2048);

  if (parsed.length === 0) return undefined;
  parsed.sort((a, b) => Math.abs(a.maxDim - 1280) - Math.abs(b.maxDim - 1280));
  return parsed[0]?.label;
}

export type Photo = Awaited<ReturnType<typeof readPhoto>> & { time: string };

export function CameraStage({ mode, active, back, onPhoto, banner }: {
  mode: "in" | "out";
  active: boolean;
  back: () => void;
  onPhoto: (photo: Photo) => void;
  banner?: React.ReactNode;
}) {
  const cameraRef = useRef<CameraView | null>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState("");
  const [pictureSize, setPictureSize] = useState<string>();
  async function cameraReady() {
    const camera = cameraRef.current;
    if (!camera) return;
    if (!pictureSize) {
      try {
        const sizes = await withDeadline(camera.getAvailablePictureSizesAsync(), 3000);
        if (cameraRef.current === camera) setPictureSize(selectSafePictureSize(sizes));
      } catch {
        // Some devices only support the default capture size.
      }
    }
    if (cameraRef.current === camera) setReady(true);
  }
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => {
    if (!active) { setReady(false); setFailed(false); }
  }, [active]);

  async function capture() {
    if (!ready || !active || !cameraRef.current || lock.current) return;
    lock.current = true;
    setBusy("Mengambil foto...");
    setInvalid(false);
    try {
      const time = formatUtcToWibTime(new Date().toISOString());
      const pic = await withDeadline(cameraRef.current.takePictureAsync({
        quality: 0.45, skipProcessing: false
      }), 15000);
      if (!pic?.uri) throw new Error();
      const uri = /^(file|content):/.test(pic.uri) ? pic.uri : "file://" + pic.uri;
      const file = await readPhoto(uri);
      onPhoto({ ...file, time });
    } catch {
      setInvalid(true);
    } finally {
      lock.current = false;
      setBusy("");
    }
  }

  return (
    <CapturePage title={mode === "in" ? "Foto masuk" : "Foto pulang"} camera back={busy ? undefined : back}>
      {banner}
      <PhotoFrame camera>
        {active && <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="front" mirror
          pictureSize={pictureSize} onCameraReady={cameraReady}
          onMountError={() => {
            setReady(false);
            setFailed(true);
          }} />}
      </PhotoFrame>
      <Text style={s.heading}>Posisikan wajah di dalam oval</Text>
      <Text style={s.hint}>Wajah harus jelas. Ukuran foto maksimal 2 MB.</Text>
      {invalid && <CaptureNotice kind="invalid" />}
      {failed && <Text style={s.detail}>Kamera tidak dapat dibuka. Tutup aplikasi lain yang memakai kamera dan coba kembali.</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel="Ambil foto" style={s.shutter}
        disabled={!active || !ready || !!busy} onPress={capture}>
        <View style={s.disk}>{((!ready && !failed) || !!busy) && <ActivityIndicator color={COLORS.navy} />}</View>
      </Pressable>
      <Text style={s.detail}>{busy || "Ambil foto"}</Text>
    </CapturePage>
  );

}

export function PhotoPreview({ photo, location, caption, busy, back, onLoad, onError, banner, feedback, children }: React.PropsWithChildren<{
  feedback?: React.ReactNode;
  photo: Photo;
  location?: string;
  caption: string;
  busy: boolean;
  back: () => void;
  onLoad: () => void;
  onError: () => void;
  banner?: React.ReactNode;
}>) {
  const size = photo.bytes < 1048576 ? (photo.bytes / 1024).toFixed(1) + " KB" : (photo.bytes / 1048576).toFixed(2) + " MB";
  return (
    <CapturePage title="Periksa foto" back={busy ? undefined : back}>
      {banner}
      <PhotoFrame>
        <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} resizeMode="cover"
          onLoad={onLoad} onError={onError} />
      </PhotoFrame>
      {feedback ?? <Text style={s.heading}>Wajah sudah terlihat jelas?</Text>}
      {!feedback && <Text style={s.detail}>{location ?? "Lokasi belum tersedia"} / {photo.time} WIB</Text>}
      {!feedback && <Text style={s.hint}>Foto {size.replace(".", ",")} · {caption}</Text>}
      {children}
    </CapturePage>
  );
}
