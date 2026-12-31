import React, { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ReceiptSandbox } from "../capture/ReceiptSandbox";
import { LocationSandbox } from "../capture/LocationSandbox";
import { CameraSandbox } from "../capture/CameraSandbox";
import { useNavigation } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { MainTabParamList } from "@/navigation/types";
import { COLORS } from "@/theme/tokens";
import { resolveEffectiveTimeLabel } from "@/utils/format";
import { CapturePreview, captureOptions } from "../capture/CapturePreview";
import { AttendanceHome } from "./BeforeCheckIn";
import { entryUnderReview } from "./journalState";
import { homeFixture, scenarios, type Scenario } from "./homeFixture";

function Preview({ mode }: { mode: Scenario }) {
  const { data, attendance } = homeFixture(mode);
  const day = attendance.items[0];
  const time = (kind: "in" | "out") => resolveEffectiveTimeLabel(
    day?.attendance_events ?? [], kind === "in" ? day?.effective_in_event_id : day?.effective_out_event_id, kind
  );
  return (
    <AttendanceHome data={data} inTime={time("in")} outTime={time("out")}
      showSuccess={mode === "uploadedSuccess"}
      pendingEntry={!!day && entryUnderReview(day)} refreshing={false} />
  );
}

const options = { live: "Data aktual dari API", ...scenarios, ...captureOptions };
type Mode = keyof typeof options;

export function HomeStatePreview({ children }: React.PropsWithChildren) {
  const navigation = useNavigation<BottomTabNavigationProp<MainTabParamList, "Beranda">>();
  const [mode, setMode] = useState<Mode>("live");
  const [sandbox, setSandbox] = useState<"camera" | "location" | "receipt" | null>(null);
  const close = () => { setSandbox(null); setVisible(false); };
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const open = navigation.addListener("tabLongPress", () => {
      if (navigation.isFocused()) setVisible(true);
    });
    const reset = navigation.addListener("blur", () => {
      setVisible(false);
      setSandbox(null);
      setMode("live");
    });
    return () => { open(); reset(); };
  }, [navigation]);

  return (
    <>
      {mode === "live" ? children : (
        <View style={{ flex: 1 }}>
          {mode in captureOptions
            ? <CapturePreview mode={mode as keyof typeof captureOptions} />
            : <Preview key={mode} mode={mode as Scenario} />}
          <Pressable accessibilityRole="button" style={s.banner} onPress={() => setVisible(true)}>
            <Text style={s.bannerText}>SIMULASI · {options[mode]} · Ubah</Text>
          </Pressable>
        </View>
      )}
      {visible && (
        <Modal transparent visible statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
          {sandbox ? (
            <SafeAreaProvider>
              {sandbox === "camera" ? <CameraSandbox close={close} /> :
                sandbox === "receipt" ? <ReceiptSandbox close={close} /> : <LocationSandbox close={close} />}
            </SafeAreaProvider>
          ) : (
            <View style={s.backdrop}>
              <View style={s.panel}>
                <ScrollView>
                  <Text style={s.heading}>Home State Preview</Text>
                  <Pressable accessibilityRole="button" style={s.option} onPress={() => setSandbox("camera")}>
                    <Text style={s.label}>Uji Kamera & Preview Foto</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={s.option} onPress={() => setSandbox("location")}>
                    <Text style={s.label}>Uji Lokasi Presensi</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={s.option} onPress={() => setSandbox("receipt")}>
                    <Text style={s.label}>Uji Bukti Presensi</Text>
                  </Pressable>
                  <Text style={s.hint}>Uji kamera memakai kamera perangkat. Pilihan simulasi berikut hanya untuk tampilan.</Text>
                  {(Object.keys(options) as Mode[]).map(key => (
                    <React.Fragment key={key}>
                    {key === "permission" && <Text style={s.heading}>Kamera & izin presensi</Text>}
                    <Pressable accessibilityRole="radio" accessibilityState={{ checked: key === mode }}
                      style={[s.option, key === mode && s.selected]}
                      onPress={() => { setMode(key); setVisible(false); }}>
                      <Text style={s.label}>{options[key]}</Text>
                    </Pressable>
                    </React.Fragment>
                  ))}
                  <Pressable accessibilityRole="button" style={s.option} onPress={() => setVisible(false)}>
                    <Text style={s.label}>Tutup</Text>
                  </Pressable>
                </ScrollView>
              </View>
            </View>
          )}
        </Modal>
      )}
    </>
  );
}

const s = StyleSheet.create({
  banner: { backgroundColor: COLORS.warningBg, padding: 10, minHeight: 44, justifyContent: "center" },
  bannerText: { color: COLORS.warning, fontWeight: "700", textAlign: "center" },
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: 20, backgroundColor: "#0006" },
  panel: { width: "100%", maxWidth: 440, maxHeight: "85%", padding: 16, backgroundColor: COLORS.white, borderRadius: 14 },
  heading: { fontSize: 19, fontWeight: "700", color: COLORS.navy },
  hint: { color: COLORS.slate, marginVertical: 12 },
  option: { minHeight: 48, justifyContent: "center", padding: 10 },
  selected: { backgroundColor: COLORS.highlight },
  label: { color: COLORS.navy, fontWeight: "600" }
});
