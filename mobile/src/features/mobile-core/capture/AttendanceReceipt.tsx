import React, { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Svg, { Circle, Path } from "react-native-svg";
import { COLORS as c, SPACING } from "@/theme/tokens";
import { LocationView } from "./LocationView";
import { receiptLabels, type ReceiptData } from "./receipt";

export function AttendanceReceipt({ data, home }: { data: ReceiptData; home: () => void }) {
  const [location, showLocation] = useState(false);
  const { kind, greeting, date, time, pending, status, accent } = receiptLabels(data);
  const rows = [["Tanggal", date], ["Lokasi", data.office || "—"], ["Jam " + kind, time], ["Status", status]];
  const close = () => showLocation(false);
  const distance = Number.isFinite(data.distanceMeters) ? data.distanceMeters : null;
  const available = !!data.office || distance !== null || data.accuracy !== null || data.radius !== null;
  return (
    <SafeAreaView style={s.safe}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={s.page}>
        <View style={s.hero}>
          <View style={s.halo}>
            <View style={s.check}>
              <Svg width={32} height={32} viewBox="0 0 32 32">
                <Path d="M5 17l8 7L27 8" stroke={c.white} strokeWidth={2} fill="none" strokeLinecap="round" />
              </Svg>
            </View>
          </View>
          <Text accessibilityRole="header" style={s.title}>Presensi {kind} tercatat</Text>
          <Text style={s.greeting}>{greeting}</Text>
        </View>
        <View style={s.card}>
          {rows.map(([label, value], i) => (
            <View key={label} style={[s.row, i > 0 && s.divider]}>
              <Text style={s.label}>{label}</Text>
              {i === 3 && pending ? (
                <View style={s.badge}>
                  <Svg width={13} height={13} viewBox="0 0 20 20" fill="none" stroke={c.gold} strokeWidth={1.8}>
                    <Circle cx={10} cy={10} r={8} /><Path d="M10 5v5l3 3" />
                  </Svg>
                  <Text style={s.wait}>{status}</Text>
                </View>
              ) : <Text style={[s.value, i === 3 && accent && { color: c.teal }]}>{value}</Text>}
            </View>
          ))}
        </View>
        <Pressable accessibilityRole="button" disabled={!available} onPress={() => showLocation(true)}
          style={({ pressed }) => [s.link, pressed && s.pressed]}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={c.slate} strokeWidth={1.7}>
            <Path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><Circle cx={12} cy={10} r={3} />
          </Svg>
          <Text style={s.linkText}>{available ? "Lihat lokasi " + kind : "Lokasi tidak tersedia"}</Text>
        </Pressable>
        <View style={s.footer}>
          <Pressable accessibilityRole="button" onPress={home} style={({ pressed }) => [s.button, pressed && s.pressed]}>
            <Text style={s.buttonText}>Kembali ke beranda</Text>
          </Pressable>
        </View>
      </ScrollView>
      {location && (
        <Modal onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
          <SafeAreaProvider>
            <LocationView recorded={"Lokasi " + kind} name={data.office} code={data.reasonCode}
              distance={distance} radius={data.radius} accuracy={data.accuracy} busy={false} back={close} />
          </SafeAreaProvider>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.white },
  page: { flexGrow: 1, paddingHorizontal: SPACING.screenX, paddingBottom: 32, width: "100%", maxWidth: 560, alignSelf: "center" },
  hero: { alignItems: "center", justifyContent: "center", flexGrow: 2, paddingTop: 40, paddingBottom: 60 },
  halo: { width: 100, height: 100, borderRadius: 50, alignItems: "center", justifyContent: "center", backgroundColor: "#E5F5F7" },
  check: { width: 68, height: 68, borderRadius: 34, alignItems: "center", justifyContent: "center", backgroundColor: c.teal },
  title: { color: c.navy, fontFamily: "InterBold", fontSize: 22, lineHeight: 29, textAlign: "center", marginTop: 36 },
  greeting: { color: c.slate, fontFamily: "InterRegular", fontSize: 15, lineHeight: 22, textAlign: "center", marginTop: 10 },
  card: { borderColor: c.border, borderWidth: 1, borderRadius: 16, paddingHorizontal: 16 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 56, paddingVertical: 10, gap: 10 },
  divider: { borderTopWidth: 1, borderColor: c.border },
  label: { color: c.slate, fontFamily: "InterRegular", fontSize: 14, maxWidth: "42%" },
  value: { color: c.navy, fontFamily: "InterSemiBold", textAlign: "right", fontSize: 14, flexShrink: 1 },
  badge: { flexDirection: "row", flexShrink: 1, alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 24, backgroundColor: "#F5F1E2" },
  wait: { color: c.navy, fontFamily: "InterRegular", fontSize: 12, flexShrink: 1 },
  link: { flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 48, gap: 8, marginTop: 22 },
  linkText: { color: c.slate, fontFamily: "InterSemiBold", fontSize: 14, flexShrink: 1 },
  footer: { flexGrow: 1, justifyContent: "flex-end", paddingTop: 30 },
  button: { backgroundColor: c.navy, borderRadius: SPACING.buttonRadius, minHeight: 48, padding: 12, justifyContent: "center" },
  buttonText: { color: c.white, fontFamily: "InterSemiBold", fontSize: 15, textAlign: "center" },
  pressed: { opacity: 0.78 }
});
