import React, { useState } from "react";
import { Pressable, ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { COLORS } from "@/theme/tokens";
import { AttendanceReceipt } from "./AttendanceReceipt";
import type { ReceiptData } from "./receipt";

const entry: ReceiptData = {
  name: "Nara", date: "2026-12-22", office: "Kantor Pusat", timeWib: "07:27:00",
  eventType: "in", validationStatus: "approved", dailyStatus: "sudah_masuk", lateMinutes: 0,
  radius: 100, distanceMeters: 35, accuracy: 10, reasonCode: "WITHIN_RADIUS"
};
const scenarios: [string, ReceiptData][] = [
  ["Bukti Masuk — Tepat waktu", entry],
  ["Bukti Masuk — Menunggu tinjauan Mentor", {
    ...entry, validationStatus: "pending_review", dailyStatus: "menunggu_tinjauan",
    reasonCode: "BORDERLINE_GPS", distanceMeters: 98
  }],
  ["Bukti Pulang — Lengkap", {
    ...entry, eventType: "out", dailyStatus: "lengkap", timeWib: "16:32:00", distanceMeters: 42
  }]
];

export function ReceiptSandbox({ close }: { close: () => void }) {
  const { authenticated } = useAuth();
  const [data, select] = useState<ReceiptData>();
  if (!__DEV__ || !authenticated) return null;
  if (data) return <AttendanceReceipt data={data} home={close} />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.white }}>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <Text style={{ fontFamily: "InterBold", fontSize: 20, color: COLORS.navy }}>Uji Bukti Presensi</Text>
        <Text style={{ marginVertical: 14 }}>Simulasi lokal dengan data contoh. Tidak ada transaksi.</Text>
        {scenarios.map(([label, value]) => (
          <Pressable key={label} accessibilityRole="button" onPress={() => select(value)} style={{ paddingVertical: 16 }}>
            <Text style={{ fontFamily: "InterSemiBold", color: COLORS.navy }}>{label}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" onPress={close} style={{ paddingVertical: 16 }}><Text>Kembali ke Beranda</Text></Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
