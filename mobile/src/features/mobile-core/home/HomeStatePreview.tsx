import React, { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ReceiptSandbox, receiptChoices } from "../capture/ReceiptSandbox";
import { LocationSandbox, locationChoices, type LocationChoice } from "../capture/LocationSandbox";
import type { Photo } from "../capture/CameraStage";
import { useAuth } from "@/context/AuthContext";
import { useNavigation } from "@react-navigation/native";
import type { BottomTabNavigationProp } from "@react-navigation/bottom-tabs";
import type { MainTabParamList } from "@/navigation/types";
import { COLORS } from "@/theme/tokens";
import { resolveEffectiveTimeLabel } from "@/utils/format";
import { CapturePreview, captureOptions, type CaptureChoice } from "../capture/CapturePreview";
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

const categories = {
  home: "Beranda", camera: "Kamera dan foto", location: "Lokasi presensi",
  permission: "Izin perangkat", failure: "Kegagalan presensi", receipt: "Bukti presensi"
};
type Category = keyof typeof categories;
type Test =
  | { kind: "capture"; mode: CaptureChoice }
  | { kind: "location"; mode: LocationChoice }
  | { kind: "receipt"; mode: number };

const homeGroups: [string, Scenario[]][] = [
  ["Presensi masuk", ["before", "checkedIn", "review"]],
  ["Jurnal dan presensi pulang", ["overdue", "uploaded", "uploadedSuccess", "finished"]],
  ["Kondisi khusus", ["holiday", "upcoming", "grace"]]
];
const failures: [string, CaptureChoice[]][] = [
  ["Verifikasi wajah", ["mismatch", "enrollment", "service"]],
  ["Foto dan lokasi", ["restart"]],
  ["Pengiriman", ["offline", "unknown", "received"]]
];

function Row({ label, press, active, more }: { label: string; press: () => void; active?: boolean; more?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!active }} onPress={press}
      style={({ pressed }) => [s.row, (pressed || active) && s.selected]}>
      <Text style={s.label}>{label}</Text>
      {active ? <Text style={s.action}>Aktif</Text> : more && <Text style={s.arrow}>›</Text>}
    </Pressable>
  );
}

export function HomeStatePreview({ children }: React.PropsWithChildren) {
  const navigation = useNavigation<BottomTabNavigationProp<MainTabParamList, "Beranda">>();
  const { authenticated } = useAuth();
  const [home, setHome] = useState<Scenario | null>(null);
  const [visible, setVisible] = useState(false);
  const [category, setCategory] = useState<Category | null>(null);
  const [test, setTest] = useState<Test | null>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);

  const close = React.useCallback(() => {
    setTest(null);
    setCategory(null);
    setPhoto(null);
    setVisible(false);
  }, []);
  const live = React.useCallback(() => { close(); setHome(null); }, [close]);
  useEffect(() => {
    const open = navigation.addListener("tabLongPress", () => {
      if (navigation.isFocused()) setVisible(true);
    });
    const reset = navigation.addListener("blur", live);
    return () => { open(); reset(); };
  }, [navigation, live]);

  if (!__DEV__ || !authenticated) return <>{children}</>;
  const back = () => {
    if (test) setTest(null);
    else if (category) setCategory(null);
    else close();
  };
  const capture = (mode: CaptureChoice) => (
    <Row key={mode} label={captureOptions[mode]} press={() => setTest({ kind: "capture", mode })} />
  );
  const active = test?.kind === "location" ? locationChoices[test.mode] :
    test?.kind === "receipt" ? receiptChoices[test.mode][0] :
    test?.kind === "capture" ? captureOptions[test.mode] : null;

  return (
    <>
      {home ? (
        <View style={s.fill}>
          <Preview key={home} mode={home} />
          <Pressable accessibilityRole="button" style={s.banner} onPress={() => setVisible(true)}>
            <Text style={s.action}>Simulasi · {scenarios[home]} · Ubah</Text>
          </Pressable>
        </View>
      ) : children}
      {visible && (
        <Modal visible transparent statusBarTranslucent navigationBarTranslucent onRequestClose={back}>
          <SafeAreaProvider>
            {test ? (
              <View style={s.fill}>
                <SafeAreaProvider>
                  {test.kind === "capture" ? (
                    <CapturePreview mode={test.mode} close={back} home={live} photo={photo} remember={setPhoto} />
                  ) : test.kind === "location" ? (
                    <LocationSandbox mode={test.mode} close={back} />
                  ) : <ReceiptSandbox index={test.mode} close={live} />}
                </SafeAreaProvider>
                <SafeAreaView edges={["bottom", "left", "right"]} style={s.strip}>
                  <Pressable accessibilityRole="button" onPress={back} style={s.hit}><Text style={s.action}>‹ Menu</Text></Pressable>
                  <Text style={s.active}>Uji lokal · {active}</Text>
                  <Pressable accessibilityRole="button" onPress={close} style={s.hit}><Text style={s.action}>Tutup</Text></Pressable>
                </SafeAreaView>
              </View>
            ) : (
              <SafeAreaView style={s.backdrop}>
                <View style={s.panel}>
                  <View style={s.header}>
                    {category && <Pressable accessibilityRole="button" accessibilityLabel="Kembali" onPress={back} style={s.hit}><Text style={s.arrow}>‹</Text></Pressable>}
                    <Text style={s.heading}>{category ? categories[category] : "Development Preview"}</Text>
                    <Pressable accessibilityRole="button" onPress={close} style={s.hit}><Text style={s.action}>Tutup</Text></Pressable>
                  </View>
                  <ScrollView key={category || "root"} style={{ flexShrink: 1 }}>
                    {!category && <>
                      <Row label="Data aktual dari API" active={!home} press={live} />
                      {(Object.keys(categories) as Category[]).map(key => <Row key={key} more
                        label={key === "home" && home ? "Beranda · " + scenarios[home] : categories[key]}
                        press={() => setCategory(key)} />)}
                    </>}
                    {category === "home" && homeGroups.map(([title, keys]) => (
                      <View key={title}>
                        <Text style={s.group}>{title}</Text>
                        {keys.map(key => <Row key={key} active={home === key} label={scenarios[key]}
                          press={() => { setHome(key); close(); }} />)}
                      </View>
                    ))}
                    {category === "camera" && <>{capture("camera")}{capture("invalid")}</>}
                    {category === "permission" && <>{capture("permission")}{capture("denied")}</>}
                    {category === "location" && <>
                      <Text style={s.note}>Hanya GPS aktual yang membaca lokasi perangkat. Pengiriman dan koreksi dinonaktifkan.</Text>
                      {(Object.keys(locationChoices) as LocationChoice[]).map(mode => (
                        <Row key={mode} label={locationChoices[mode]} press={() => setTest({ kind: "location", mode })} />
                      ))}
                    </>}
                    {category === "failure" && failures.map(([title, keys]) => (
                      <View key={title}><Text style={s.group}>{title}</Text>{keys.map(capture)}</View>
                    ))}
                    {category === "receipt" && receiptChoices.map(([label], mode) => (
                      <Row key={label} label={label} press={() => setTest({ kind: "receipt", mode })} />
                    ))}
                  </ScrollView>
                  <Text style={s.note}>{category === "camera" || category === "failure"
                    ? "Gunakan foto uji dari kamera. Foto dipakai selama menu terbuka dan tidak diunggah."
                    : "Simulasi tidak mengirim transaksi."}</Text>
                  {category && home && <Row label="Kembali ke data aktual dari API" press={live} />}
                </View>
              </SafeAreaView>
            )}
          </SafeAreaProvider>
        </Modal>
      )}
    </>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#09143180" },
  panel: { backgroundColor: COLORS.white, width: "91%", maxWidth: 440, maxHeight: "90%", borderRadius: 16, padding: 12 },
  header: { flexDirection: "row", alignItems: "center", paddingBottom: 6 },
  hit: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: 8 },
  heading: { flex: 1, paddingLeft: 8, fontSize: 18, fontFamily: "InterBold", color: COLORS.navy },
  group: { paddingHorizontal: 10, paddingTop: 16, paddingBottom: 4, color: COLORS.slate, fontSize: 12, fontFamily: "InterSemiBold" },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 10, paddingVertical: 10, minHeight: 46, borderTopWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border },
  label: { flex: 1, fontFamily: "InterSemiBold", fontSize: 14, color: COLORS.navy },
  selected: { backgroundColor: COLORS.highlight },
  action: { fontFamily: "InterSemiBold", color: COLORS.navy, fontSize: 13, textAlign: "center" },
  arrow: { color: COLORS.slate, fontSize: 23, lineHeight: 25 },
  note: { color: COLORS.slate, fontSize: 12, lineHeight: 17, fontFamily: "InterRegular", padding: 10 },
  banner: { backgroundColor: COLORS.warningBg, justifyContent: "center", minHeight: 44, padding: 8 },
  strip: { backgroundColor: COLORS.highlight, flexDirection: "row", alignItems: "center", paddingHorizontal: 6 },
  active: { flex: 1, textAlign: "center", fontFamily: "InterRegular", fontSize: 12, color: COLORS.slate, paddingVertical: 6 }
});
