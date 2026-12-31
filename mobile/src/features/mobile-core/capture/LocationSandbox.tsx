import React, { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { estimateGps, locationMetrics, measureGps, type Sample } from "./gps";
import { LocationView } from "./LocationView";

const choices = {
  OUT_OF_RADIUS: "Di luar area presensi",
  BORDERLINE_GPS: "Dekat batas radius",
  GPS_SAMPLE_EXPIRED: "GPS kedaluwarsa",
  MOCK_GPS_DETECTED: "Indikasi lokasi simulasi",
  MEASURING: "Sedang mengukur lokasi",
  device: "GPS aktual tanpa transaksi presensi"
};
type Choice = keyof typeof choices;

export function LocationSandbox({ close }: { close: () => void }) {
  const { authenticated, meToday } = useAuth();
  const office = meToday?.location ?? null;
  const [mode, setMode] = useState<Choice>();
  const [sample, setSample] = useState<Sample | null>(null);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function measure(choice: Choice) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setFailure("");
    setSample(null);
    if (choice !== "device") {
      timer.current = setTimeout(() => { lock.current = false; setBusy(false); }, 700);
      return;
    }
    try {
      setSample(await measureGps());
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "GPS tidak tersedia.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!__DEV__ || !authenticated) return null;
  if (!mode) return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "white" }}>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <Text style={{ fontFamily: "InterBold", color: "#19265A", fontSize: 20 }}>Uji Lokasi Presensi</Text>
        <Text style={{ marginVertical: 14 }}>Lima simulasi memakai data contoh. GPS aktual meminta izin lokasi. Koreksi dan pengiriman dinonaktifkan.</Text>
        {(Object.keys(choices) as Choice[]).map(key => (
          <Pressable key={key} accessibilityRole="button" onPress={() => {
            setMode(key);
            if (key === "device") void measure(key);
          }} style={{ paddingVertical: 16 }}>
            <Text style={{ color: "#19265A", fontFamily: "InterSemiBold" }}>{choices[key]}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" onPress={close} style={{ paddingVertical: 16 }}><Text>Kembali ke Beranda</Text></Pressable>
      </ScrollView>
    </SafeAreaView>
  );

  const live = mode === "device";
  const metrics = live ? locationMetrics(office, sample) : {
    radius: 100, distance: mode === "OUT_OF_RADIUS" ? 250 : mode === "BORDERLINE_GPS" ? 98 : null,
    accuracy: mode === "MEASURING" ? null : 10
  };
  return <LocationView {...metrics} preview name={live ? office?.name : "Kantor Pusat"}
    code={live ? sample ? estimateGps(sample, office) : "LOCAL" : mode}
    message={failure} busy={busy || mode === "MEASURING"} measure={() => measure(mode)}
    back={() => { if (!busy) setMode(undefined); }} />;
}
