import React from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Svg, { Ellipse, Path } from "react-native-svg";
import { COLORS as c } from "@/theme/tokens";

const paths = {
  camera: "M3 6h4l2-3h6l2 3h4q2 0 2 2v11q0 2-2 2H3q-2 0-2-2V8q0-2 2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  pin: "M21 10q0 4-9 13Q3 14 3 10a9 9 0 1 1 18 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  shield: "M12 2 3 7q1 12 9 15 8-3 9-15ZM8 12l3 3 5-6",
  settings: "M10 2h4l1 3 3 1 3-1 2 4-3 3 2 4-3 3-4-1-1 4h-4l-1-4-4 1-3-3 2-4-3-3 2-4 4 1 2-1ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  close: "M5 5l14 14M19 5 5 19",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.2",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6h5",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 7v6m0 4v.2",
  check: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM8 12l3 3 5-6"
};

function Icon({ name, color = c.slate, size = 20 }: { name: keyof typeof paths; color?: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d={paths[name]} stroke={color} strokeWidth={1.7} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

export type NoticeKind = "mismatch" | "enrollment" | "service" | "restart" | "invalid" | "offline" | "received" | "unknown";
export function CaptureNotice({ kind, mode = "in", time }: { kind: NoticeKind; mode?: "in" | "out"; time?: string }) {
  const action = mode === "in" ? "masuk" : "pulang";
  const [title, body] = {
    mismatch: ["Wajah belum terverifikasi", "Ambil ulang foto dengan satu wajah terlihat jelas."],
    enrollment: ["Pendaftaran wajah diperlukan", "Hubungi admin PT TIMAH untuk mendaftarkan wajah Anda."],
    service: ["Layanan verifikasi wajah terganggu", "Presensi belum tercatat. Coba lagi nanti."],
    restart: ["Foto dan lokasi tidak valid", "Ulangi presensi dengan foto dan pengukuran lokasi baru."],
    invalid: ["Foto tidak valid", "Foto lebih dari 2 MB, terlalu kecil, atau tidak terbaca. Silakan ambil foto JPEG minimal 320 × 320 piksel."],
    offline: ["Koneksi terputus", "Sambungkan kembali ke internet, lalu cek status pengiriman."],
    received: ["Presensi " + action + " sudah diterima", "Presensi " + action + (time ? " pukul " + time + " WIB" : "") + " sudah tercatat. Tidak perlu kirim ulang."],
    unknown: ["Status pengiriman belum diketahui", "Cek status pengiriman. Kirim ulang hanya jika presensi belum diterima."]
  }[kind];
  const danger = ["invalid", "mismatch", "restart"].includes(kind);
  const color = danger ? "#FFB7B8" : kind === "received" ? "#72DED7" : "#F1D587";
  return (
    <View accessibilityRole="alert" style={[s.row, s.notice]}>
      <View style={s.noticeIcon}>
        <Icon name={danger ? "info" : kind === "received" ? "check" : "clock"} color={color} size={17} />
      </View>
      <View style={s.flex}>
        <Text style={s.noticeTitle}>{title}</Text>
        <Text style={s.noticeBody}>{body}</Text>
      </View>
    </View>
  );
}

type ButtonProps = { title: string; press?: () => void; light?: boolean; busy?: boolean; secondary?: boolean; hideCheck?: boolean };
export function Action({ title, press, light, busy, secondary, hideCheck }: ButtonProps) {
  const color = secondary ? (light ? c.white : c.navy) : (light ? c.navy : c.white);
  return (
    <Pressable accessibilityRole="button" disabled={!press || busy} onPress={press}
      style={({ pressed }) => [s.row, s.button, { opacity: pressed ? 0.8 : 1,
        backgroundColor: secondary ? "transparent" : light ? c.white : c.navy }]}>
      {busy ? <ActivityIndicator color={color} /> : light && !secondary && !hideCheck && <Icon name="check" color={color} />}
      <Text style={[s.strong, { color, textAlign: "center", flexShrink: 1 }]}>{title}</Text>
    </Pressable>
  );
}

export function PermissionPanel({ denied, retry, primary, back, busy, message }: {
  denied: boolean; retry?: () => void; primary?: () => void; back?: () => void; busy?: boolean; message?: string;
}) {
  return (
    <View style={[s.panel, !denied && { borderColor: c.gold }]}>
      {denied ? (
        <View style={s.row}><Icon name="info" color={c.red} /><Text style={[s.title, { color: c.red }]}>Izin ditolak</Text></View>
      ) : (
        <>
          <View style={[s.row, { justifyContent: "center", gap: 20 }]}><Icon name="camera" size={24} /><Icon name="pin" size={24} /></View>
          <Text style={[s.title, { textAlign: "center", marginTop: 16 }]}>Izin saat presensi</Text>
        </>
      )}
      <Text style={[s.body, { marginTop: 10, textAlign: denied ? "left" : "center" }]}>
        {denied ? "Izin kamera dan lokasi wajib diaktifkan untuk melakukan presensi." : "Aktifkan kamera dan lokasi untuk mencatat bukti kehadiran Anda."}
      </Text>
      <View style={s.info}>
        {denied ? <>
          <View style={s.row}><Icon name="settings" /><Text style={[s.strong, s.flex]}>Cara mengaktifkan izin</Text></View>
          <Text style={s.body}>Buka Pengaturan HP, pilih Magang TIMAH atau Expo Go, lalu aktifkan Kamera dan Lokasi Saat Aplikasi Digunakan.</Text>
        </> : <View style={s.row}><Icon name="shield" /><Text style={[s.body, s.flex]}>Kamera dan lokasi digunakan untuk keperluan presensi saat aplikasi digunakan.</Text></View>}
      </View>
      {message && <Text style={[s.body, { color: c.danger }]}>{message}</Text>}
      <Action title={denied ? "Buka pengaturan" : "Izinkan & lanjutkan"} press={primary} busy={busy} />
      {retry && <Action secondary title="Minta izin lagi" press={retry} busy={busy} />}
      <Action secondary title={denied ? "Kembali" : "Nanti saja"} press={busy ? undefined : back} />
    </View>
  );
}

export function CapturePage({ title, back, camera, children }: React.PropsWithChildren<{
  title?: string; back?: () => void; camera?: boolean;
}>) {
  return (
    <SafeAreaView style={s.safe}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={[s.page, !title && { justifyContent: "center" }]}>
        {title && <View style={[s.row, { marginHorizontal: -12, marginBottom: 18 }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Tutup" disabled={!back} onPress={back} style={s.hit}><Icon name="close" color={c.white} /></Pressable>
          <Text style={[s.heading, s.flex]}>{title}</Text>
          {camera ? <Pressable accessibilityRole="button" accessibilityLabel="Bantuan foto" style={s.hit}
            onPress={() => Alert.alert("Ambil foto", "Hadap kamera di tempat terang. Posisikan wajah di dalam oval, lalu tekan tombol putih. Oval hanya panduan posisi.")}>
            <Icon name="help" color={c.white} size={24} />
          </Pressable> : <View style={s.hit} />}
        </View>}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function PhotoFrame({ camera, children }: React.PropsWithChildren<{camera?: boolean}>) {
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const available = height - insets.top - insets.bottom;
  return (
    <View style={[s.frame, { height: Math.max(206, Math.min((width - insets.left - insets.right - 40) * 1.27, available - 322, 620)) }]}>
      {children}
      {camera && <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Ellipse cx="50%" cy="50%" rx="35.5%" ry="40%" stroke={c.white} strokeWidth={2} fill="none" />
      </Svg>}
    </View>
  );
}

export const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.navy },
  page: { backgroundColor: c.navy, flexGrow: 1, width: "100%", alignSelf: "center", maxWidth: 560, paddingHorizontal: 20, paddingVertical: 14 },
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  hit: { width: 48, height: 48, justifyContent: "center", alignItems: "center" },
  heading: { fontFamily: "InterSemiBold", color: c.white, textAlign: "center", fontSize: 17, lineHeight: 23 },
  detail: { fontFamily: "InterRegular", color: c.white, textAlign: "center", fontSize: 14, lineHeight: 20, marginTop: 8 },
  hint: { fontFamily: "InterRegular", fontSize: 12, lineHeight: 18, textAlign: "center", color: "#DDE3EF", marginTop: 8 },
  frame: { width: "100%", overflow: "hidden", backgroundColor: "#101931", borderRadius: 20, marginBottom: 22 },
  shutter: { borderRadius: 42, borderColor: c.white, borderWidth: 3, padding: 4, marginTop: 34, alignSelf: "center" },
  disk: { width: 66, height: 66, borderRadius: 33, backgroundColor: c.white, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: "InterBold", fontSize: 20, lineHeight: 26, color: c.navy },
  strong: { fontFamily: "InterSemiBold", fontSize: 15, lineHeight: 21, color: c.navy },
  body: { fontFamily: "InterRegular", fontSize: 14, lineHeight: 20, color: c.slate },
  button: { minHeight: 48, padding: 12, borderRadius: 25, justifyContent: "center", marginTop: 6 },
  panel: { backgroundColor: c.white, borderRadius: 20, borderColor: c.border, borderWidth: 1, padding: 20, alignSelf: "center", width: "100%", maxWidth: 366 },
  info: { backgroundColor: c.surface, borderRadius: 12, padding: 15, gap: 10, marginVertical: 16 },
  notice: { alignItems: "flex-start", gap: 8, marginVertical: 5, paddingHorizontal: 4 },
  noticeIcon: { paddingTop: 2 },
  noticeTitle: { fontFamily: "InterSemiBold", fontSize: 14, lineHeight: 20, color: c.white },
  noticeBody: { fontFamily: "InterRegular", fontSize: 13, lineHeight: 19, marginTop: 4, color: "#DDE3EF" }
});
