import React from "react";
import { Alert, Linking, Platform, ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Svg, { Circle, Path } from "react-native-svg";
import type { locationMetrics } from "./gps";

const navy = "#19265A", teal = "#039AA7", red = "#E51D27", slate = "#405F79", line = "#DAE3EA";
const messages: Record<string, [string, string]> = {
  OUT_OF_RADIUS: ["Di luar area presensi", "Lokasi Anda berada di luar radius presensi kantor."],
  BORDERLINE_GPS: ["Dekat batas radius", "Lokasi Anda berada di dekat batas radius presensi dan memerlukan tinjauan Mentor."],
  GPS_SAMPLE_EXPIRED: ["GPS kedaluwarsa", "Data lokasi lebih dari 60 detik. Silakan ukur ulang lokasi Anda."],
  MOCK_GPS_DETECTED: ["Indikasi lokasi simulasi", "Periksa pengaturan lokasi perangkat Anda sebelum melakukan presensi."],
  GPS_ACCURACY_TOO_POOR: ["GPS kurang akurat", "Pindah ke tempat terbuka, lalu ukur ulang lokasi Anda."],
  INVALID_COORDINATES: ["Koordinat tidak valid", "Ukur ulang lokasi di tempat terbuka."],
  INVALID_SAMPLE_TIME: ["Waktu GPS tidak valid", "Periksa waktu perangkat, lalu ukur ulang lokasi."],
  GPS_SAMPLE_FUTURE_TIMESTAMP: ["Waktu GPS tidak sesuai", "Periksa waktu perangkat, lalu ukur ulang lokasi Anda."],
  MEASURING: ["Sedang mengukur lokasi", "Tunggu hingga lokasi perangkat terbaca."],
  WITHIN_RADIUS: ["Di dalam radius", "Estimasi lokal saja. Tidak ada presensi yang dikirim."],
  NO_REFERENCE: ["Lokasi berhasil diukur", "Data acuan kantor belum tersedia."]
};

export function LocationNotice({ code, message }: { code: string; message?: string }) {
  const [title, body] = messages[code] ?? ["Lokasi belum dapat dipastikan", message || "Silakan ukur ulang lokasi Anda."];
  const warning = code === "BORDERLINE_GPS" || code === "GPS_SAMPLE_EXPIRED";
  const neutral = ["MEASURING", "WITHIN_RADIUS", "NO_REFERENCE"].includes(code);
  const color = neutral ? teal : warning ? "#926E00" : red;
  return (
    <View accessibilityLiveRegion="polite" style={[s.alert, { borderColor: neutral ? line : warning ? "#D6C99E" : "#FFB7BA",
      backgroundColor: code === "OUT_OF_RADIUS" ? "#FDEDEF" : "white" }]}>
      {code === "MEASURING" ? <ActivityIndicator color={teal} /> :
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round">
          <Circle cx={12} cy={12} r={9.5} />
          <Path d={warning ? "M12 6v6h4" : neutral ? "M12 16v-5m0-3v-.1" : "M12 7v6m0 3v.1"} />
        </Svg>}
      <View style={{ flex: 1 }}>
        <Text style={[s.bold, { color: warning || neutral ? slate : red }]}>{title}</Text>
        <Text style={s.body}>{body}</Text>
      </View>
    </View>
  );
}

function MapArt({ name, code }: { name?: string; code: string }) {
  const outside = code === "OUT_OF_RADIUS";
  const x = outside ? 302 : code === "BORDERLINE_GPS" ? 265 : code === "WITHIN_RADIUS" ? 222 : null;
  return (
    <View accessible accessibilityLabel="Peta ilustrasi, bukan posisi geografis sebenarnya" style={s.map}>
      <Svg width="100%" height="100%" viewBox="0 0 360 260">
        <Path fill="#D0E6DB" d="M0 57L36 36L86 178L24 206ZM270 23L360 0V88L306 109ZM189 230L240 222L258 260H191Z" />
        <Path fill="#B7CED1" d="M0 0h69L0 34ZM329 260l31-26v26Z" />
        <Path stroke="white" strokeWidth={18} fill="none" d="M35 -12L74 100L117 181Q129 194 163 185L370 124" />
        <Path stroke="white" strokeWidth={7} fill="none" d="M64 -8L149 266M124 -5L216 267M240 -14L333 267M-8 102L342 -5M-5 178L365 53M0 230L366 120M-5 263L370 154" />
        <Path stroke="#D6E1E6" strokeWidth={12} d="M72 0h38M83 73l61-20M100 136l31-9M213 71l51-14M218 134l51-14M109 197l27-8M225 190l104-35M326 201l30-8" />
        <Circle cx={180} cy={134} r={90} fill={teal} fillOpacity={0.12} stroke={teal} strokeWidth={1.8} strokeDasharray="5 5" />
        <Path fill={teal} d="M180 139C174 131 155 112 155 95a25 25 0 1 1 50 0c0 17-19 36-25 44Z" />
        <Circle cx={180} cy={95} r={10} fill="white" />
        {x !== null && <>
          <Circle cx={x} cy={165} r={16} fill={outside ? red : teal} fillOpacity={0.18} />
          <Circle cx={x} cy={165} r={8} fill={outside ? red : teal} stroke="white" strokeWidth={2} />
        </>}
      </Svg>
      <Text maxFontSizeMultiplier={1.2} style={s.tag}>Peta ilustrasi</Text>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={s.office}>{name || "Kantor"}</Text>
      {x !== null && <Text maxFontSizeMultiplier={1.15} style={[s.user, { left: `${x / 3.6 - 16}%` }]}>Lokasi Anda</Text>}
    </View>
  );
}

type Props = ReturnType<typeof locationMetrics> & {
  name?: string; code: string; message?: string; busy: boolean; back: () => void;
  settings?: "app" | "location"; measure?: () => void; correct?: () => void; preview?: boolean; recorded?: string;
};

export function LocationView({ name, code, message, radius, distance, accuracy, busy, measure, correct, back, preview, recorded, settings }: Props) {
  async function openSettings() {
    try {
      if (settings === "location" && Platform.OS === "android") {
        await Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS");
      } else {
        await Linking.openSettings();
      }
    } catch {
      Alert.alert("Buka pengaturan perangkat dan aktifkan lokasi secara manual.");
    }
  }
  const values = [distance, radius, accuracy];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "white" }}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={s.page}>
        <View style={s.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Kembali" onPress={back} style={s.back}>
            <Svg width={22} height={22} viewBox="0 0 24 24"><Path d="M14 5l-7 7 7 7" stroke={navy} strokeWidth={1.8} fill="none" /></Svg>
          </Pressable>
          <Text style={s.title}>{recorded || "Lokasi presensi"}</Text>
        </View>
        {!recorded && <LocationNotice code={busy ? "MEASURING" : code} message={message} />}
        {(!recorded || name) && <MapArt name={name} code={busy ? "MEASURING" : code} />}
        <View style={s.table}>
          {["Jarak dari kantor", "Radius presensi", "Akurasi GPS"].map((label, i) => {
            const value = values[i];
            return <View key={label} style={[s.row, i > 0 && s.divider]}>
              <Text style={s.key}>{label}</Text>
              <Text style={[s.bold, { color: !i && code === "OUT_OF_RADIUS" ? red : navy, flexShrink: 1 }]}>
                {value == null ? "—" : (i === 2 ? "± " : "") + value.toLocaleString("id-ID", { maximumFractionDigits: 2 }) + " m"}
              </Text>
            </View>;
          })}
        </View>
        {preview && <Text style={s.preview}>Uji lokal · Tidak ada data yang dikirim</Text>}
        {!recorded && <View style={s.actions}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={measure}
            style={({ pressed }) => [s.button, { backgroundColor: navy, opacity: pressed || busy ? 0.75 : 1 }]}>
            <Text style={[s.caption, { color: "white" }]}>{busy ? "Mengukur lokasi…" : "Ukur ulang"}</Text>
          </Pressable>
          {settings && <Pressable accessibilityRole="button" disabled={busy} onPress={openSettings} style={s.button}>
            <Text style={s.caption}>Buka pengaturan</Text>
          </Pressable>}
          {(correct || preview) && <Pressable accessibilityRole="button" disabled={!correct || busy} onPress={correct}
            style={({ pressed }) => [s.button, { opacity: pressed || busy ? 0.65 : 1 }]}>
            <Text style={s.caption}>Ajukan koreksi</Text>
          </Pressable>}
        </View>}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 18, width: "100%", maxWidth: 560, alignSelf: "center", gap: 16 },
  header: { justifyContent: "center", minHeight: 50, marginTop: 6, paddingHorizontal: 40 },
  back: { position: "absolute", left: -10, width: 44, height: 44, justifyContent: "center" },
  title: { fontFamily: "InterBold", fontSize: 18, textAlign: "center", color: navy },
  alert: { minHeight: 72, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10, flexDirection: "row", alignItems: "center" },
  bold: { fontFamily: "InterSemiBold", fontSize: 14, lineHeight: 20 },
  body: { fontFamily: "InterRegular", fontSize: 13, lineHeight: 18, color: slate, marginTop: 4 },
  map: { width: "100%", aspectRatio: 360 / 260, overflow: "hidden", borderRadius: 16, backgroundColor: "#E8EDF1" },
  tag: { position: "absolute", top: 12, left: 14, backgroundColor: "white", borderRadius: 18, paddingVertical: 5, paddingHorizontal: 12, fontFamily: "InterSemiBold", color: slate, fontSize: 12 },
  office: { position: "absolute", top: "55%", left: "26%", width: "48%", textAlign: "center", color: navy, fontFamily: "InterSemiBold", fontSize: 14 },
  user: { position: "absolute", top: "70%", width: "32%", textAlign: "center", color: navy, fontFamily: "InterSemiBold", fontSize: 12 },
  table: { borderWidth: 1, borderColor: line, borderRadius: 16, paddingHorizontal: 16, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 49, paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderColor: line },
  key: { flex: 1, fontFamily: "InterRegular", color: slate, fontSize: 14 },
  actions: { flexGrow: 1, justifyContent: "flex-end", gap: 16, paddingTop: 10 },
  button: { borderRadius: 28, minHeight: 48, borderWidth: 1.4, borderColor: navy, justifyContent: "center", padding: 10 },
  caption: { textAlign: "center", fontFamily: "InterSemiBold", fontSize: 15, color: navy },
  preview: { textAlign: "center", color: slate, fontSize: 12, fontFamily: "InterRegular" }
});
