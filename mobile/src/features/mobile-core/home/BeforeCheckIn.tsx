import React, { useCallback, useState } from "react";
import {
  Alert, Image, Pressable, RefreshControl, ScrollView, StyleSheet,
  Text, View, useWindowDimensions
} from "react-native";
import { useFocusEffect, useIsFocused, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import type { RootStackParamList } from "@/navigation/types";
import type { AttendanceDayItem, MeTodayResponse } from "@/types/api";
import { AvatarCircle } from "@/components/UiPrimitives";
import { COLORS } from "@/theme/tokens";
import { formatWibDateLong, getDailyStatusBadge } from "@/utils/format";
import { closure, finishedToday, reachedCheckout, readyForCheckout } from "./journalState";
import { HomeIcon } from "./HomeIcon";

function period(start: string, end: string) {
  const date = (value: string) => formatWibDateLong(value).split(", ").pop();
  if (start === end) return date(start);
  const first = start.slice(0, 7) === end.slice(0, 7) ? Number(start.slice(-2)) : date(start);
  return first + " – " + date(end);
}

// Keep the original 402:292 cover crop. The HD export has the same landmarks
// at the same relative positions, but a slightly different pixel aspect ratio.
const shipRatio = 402 / 292;

function ShipBackground() {
  const [width, setWidth] = useState(0);
  return (
    <View pointerEvents="none" style={s.shipFrame}
      onLayout={({ nativeEvent: { layout } }) => {
        setWidth(Math.max(layout.width, layout.height * shipRatio));
      }}>
      {width > 0 && (
        <Image source={require("../../../../assets/mobile-core/home/kapal.png")}
          resizeMode="stretch" resizeMethod="scale" accessible={false}
          style={{ width, height: width / shipRatio }} />
      )}
    </View>
  );
}

function useWibTime(data: MeTodayResponse, refresh?: () => void) {
  const [time, setTime] = useState(data.currentTimeWib.slice(0, 5));
  useFocusEffect(useCallback(() => {
    if (!refresh) return;
    const server = Date.parse(data.serverTimeUtc);
    if (!Number.isFinite(server)) return;
    const offset = server - Date.now() + 7 * 3600000;
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      const now = Date.now() + offset;
      const wib = new Date(now).toISOString();
      if (wib.slice(0, 10) !== data.todayWib) {
        refresh?.();
        return;
      }
      setTime(wib.slice(11, 16));
      timer = setTimeout(tick, 60000 - now % 60000);
    }
    tick();
    return () => clearTimeout(timer);
  }, [data.serverTimeUtc, data.todayWib, refresh]));

  return time;
}

function ClosureNotice({ data }: { data: MeTodayResponse }) {
  const kind = closure(data);
  if (!kind) return null;
  if (kind === "grace") {
    // The server calculates the business-day deadline and sends it in WIB.
    const deadline = data.internship.graceUntilWib;
    const time = deadline?.match(/(\d{2}):(\d{2}) WIB$/)?.[0].replace(":", ".");
    return (
      <View style={[s.row, s.notice, { borderColor: COLORS.gold }]}>
        <HomeIcon name="clock" color={COLORS.gold} />
        <View style={s.grow}>
          <Text style={[s.title, { color: COLORS.slate }]}>
            Masa kelonggaran{time ? " (+1 hari kerja, " + time + ")" : ""}
          </Text>
          <Text style={s.secondary}>Presensi baru ditutup. Lengkapi jurnal atau koreksi.</Text>
        </View>
      </View>
    );
  }
  return (
    <View style={[s.row, s.notice, { borderColor: COLORS.border }]}>
      <HomeIcon name="calendar" />
      <View style={s.grow}>
        <Text style={[s.title, { color: COLORS.slate }]}>Presensi ditutup hari ini</Text>
        <Text style={s.secondary}>
          {kind === "unscheduled" ? data.unavailableReason || "Hari ini bukan hari kerja terjadwal."
            : "Hari libur atau di luar periode magang aktif Anda."}
        </Text>
      </View>
    </View>
  );
}

function Header({ data, time }: { data: MeTodayResponse; time: string }) {
  const { top } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const focused = useIsFocused();
  const closed = closure(data);
  const finished = finishedToday(data);
  const checkout = readyForCheckout(data);
  const journal = data.primaryAction === "fill_journal";
  const status = closed === "grace" ? "Masa kelonggaran"
    : closed === "upcoming" ? "Magang belum dimulai"
    : closed === "unscheduled" ? "Tidak terjadwal"
    : closed === "holiday" ? "Hari libur"
    : checkout ? "Jurnal diunggah"
    : journal ? "Sudah masuk" : getDailyStatusBadge(data.today.dailyStatus).label;
  const hour = Number(time.slice(0, 2));
  const greeting = hour < 4 || hour >= 18 ? "malam" : hour < 11 ? "pagi" : hour < 15 ? "siang" : "sore";
  return (
    <View style={[s.header, { paddingTop: top + 18, minHeight: Math.min(width / shipRatio, 380) }]}>
      <ShipBackground />
      {focused && <StatusBar style="light" />}
      <View style={s.row}>
        <AvatarCircle name={data.actor.fullName} size={42} />
        <View style={s.grow}>
          <Text style={s.white}>Selamat {greeting},</Text>
          <Text style={s.name}>{data.actor.fullName}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Bantuan presensi" hitSlop={7}
          style={s.help} onPress={() => Alert.alert("Bantuan presensi",
            closed ? data.unavailableReason || "Presensi ditutup hari ini." :
            finished ? "Ketuk Lihat catatan hari ini untuk melihat presensi, jurnal, dan komentar mentor." :
            checkout ? "Ketuk Presensi pulang untuk mengambil foto dan mencatat waktu pulang." :
            journal ? "Ketuk Isi jurnal harian untuk mencatat pekerjaan Anda sebelum presensi pulang." :
            "Periksa lokasi dan jadwal Anda. Ketuk Presensi masuk, lalu izinkan akses kamera dan lokasi untuk mengambil foto.")}>
          <HomeIcon name="help" color={COLORS.navy} />
        </Pressable>
      </View>
      <Text style={[s.white, { marginTop: 26 }]}>{formatWibDateLong(data.todayWib)}</Text>
      <Text style={s.clock}>{time}<Text style={s.zone}>  WIB</Text></Text>
      <View style={s.status}>
        <View style={[s.dot, (journal || checkout || (finished && data.today.dailyStatus === "lengkap")) && { backgroundColor: COLORS.teal }]} />
        <Text style={s.white}>{status}</Text>
      </View>
    </View>
  );
}

function JournalNotice({ review }: { review: boolean }) {
  const color = review ? COLORS.gold : COLORS.red;
  return (
    <View style={[s.row, s.notice, { borderColor: color }]} accessibilityRole="alert">
      <HomeIcon name={review ? "clock" : "info"} color={color} />
      <View style={s.grow}>
        <Text style={[s.title, { color: review ? COLORS.slate : COLORS.danger }]}>
          {review ? "Masuk sedang ditinjau mentor" : "Jurnal harian belum diunggah"}
        </Text>
        <Text style={s.secondary}>
          {review ? "Anda tetap bisa mengisi jurnal sambil menunggu." : "Isi dan unggah jurnal dulu sebelum presensi pulang."}
        </Text>
      </View>
    </View>
  );
}

type Props = {
  journalDay?: AttendanceDayItem | null;
  showSuccess?: boolean;
  pendingEntry: boolean;
  data: MeTodayResponse;
  inTime: string;
  outTime: string;
  refreshing: boolean;
  // Only live data has a refresh callback. Preview time and actions stay frozen.
  refresh?: () => void;
};

export function AttendanceHome({ journalDay, showSuccess, pendingEntry, data, inTime, outTime, refreshing, refresh }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { location, schedule, internship, openRequestsCount } = data;
  const preview = !refresh;
  const time = useWibTime(data, refresh);
  const closed = closure(data);
  const finished = finishedToday(data);
  const checkout = readyForCheckout(data);
  const journal = data.primaryAction === "fill_journal";
  const saved = checkout || finished;
  const openJournal = () => navigation.navigate("JournalForm", {
    attendanceDayId: data.today.id ?? undefined,
    workDateWib: data.todayWib
  });
  function viewJournal() {
    if (preview) return;
    if (journalDay) {
      navigation.navigate("DayDetail", { day: journalDay });
    } else {
      Alert.alert(finished ? "Catatan hari ini belum tersedia" : "Detail jurnal belum tersedia", "Tarik Beranda ke bawah untuk memuat ulang data hari ini.");
    }
  }
  const action = finished
    ? { label: "Lihat catatan hari ini", icon: "note", press: viewJournal } as const
    : checkout
      ? { label: "Presensi pulang", icon: "exit", press: () => navigation.navigate("AttendanceCapture", { mode: "out" }) } as const
      : journal
        ? { label: "Isi jurnal harian", icon: "journal", press: openJournal } as const
        : data.primaryAction === "check_in" && internship.accessMode === "active"
          ? { label: "Presensi masuk", icon: "face", press: () => navigation.navigate("AttendanceCapture", { mode: "in" }) } as const
          : null;
  const mentor = internship.mentor?.full_name;
  const clock = (value: string) => value.slice(0, 5).replace(":", ".");
  return (
    <ScrollView style={s.page} contentInsetAdjustmentBehavior="never"
      refreshControl={refresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh} /> : undefined}>
      <Header data={data} time={time} />
      <View style={s.content}>
        <Pressable accessibilityRole="button" disabled={!location} style={[s.row, s.location]}
          onPress={() => location && Alert.alert(location.name,
            (location.isFieldAssignment ? "Penugasan lapangan" : "Lokasi dasar") +
            "\nRadius presensi: " + location.radiusMeters + " m")}>
          <HomeIcon name="pin" />
          <View style={s.grow}>
            <Text style={s.title}>{location?.name ?? "Lokasi belum ditentukan"}</Text>
            <Text style={s.secondary}>{clock(schedule.checkInTime)} – {clock(schedule.checkOutTime)} WIB</Text>
          </View>
          {location && <HomeIcon name="next" size={16} />}
        </Pressable>
        <View style={s.times}>
          {(["enter", "exit"] as const).map((icon, index) => (
            <View key={icon} style={[s.grow, index === 1 && s.divider]}>
              <View style={s.timeLabel}>
                <HomeIcon name={icon} size={16} color={COLORS.navy} />
                <Text style={s.small}>{index ? "Pulang" : "Masuk"}</Text>
              </View>
              <Text style={s.value}>{index ? outTime : inTime}</Text>
            </View>
          ))}
        </View>
        {data.today.lateMinutes > 0 && (
          <Text style={s.warning}>Tercatat terlambat {data.today.lateMinutes} menit dari toleransi masuk.</Text>
        )}
        {checkout && showSuccess && (
          <View style={[s.row, s.notice, { borderColor: COLORS.teal }]} accessibilityRole="alert">
            <HomeIcon name="check" color={COLORS.teal} />
            <View style={s.grow}>
              <Text style={[s.title, { color: COLORS.slate }]}>Jurnal berhasil diunggah</Text>
              <Text style={s.secondary}>Sekarang Anda dapat mencatat presensi pulang.</Text>
            </View>
          </View>
        )}
        {journal && pendingEntry && <JournalNotice review />}
        {journal && reachedCheckout(time, schedule.checkOutTime) && <JournalNotice review={false} />}
        {closed && <ClosureNotice data={data} />}
        {action && (
          <Pressable disabled={preview} accessibilityRole="button" onPress={action.press}
            style={({ pressed }) => [s.action, pressed && { opacity: 0.9 }]}>
            <HomeIcon name={action.icon} color={COLORS.white} />
            <Text style={s.actionText}>{action.label}</Text>
          </Pressable>
        )}
        {(journal || saved) && (
          <Pressable disabled={preview} accessibilityRole="button" style={[s.row, s.review]} onPress={saved ? viewJournal : openJournal}>
            <View style={[s.reviewIcon, { backgroundColor: saved ? "#DFF3F5" : COLORS.highlight }]}>
              <HomeIcon name={saved ? "check" : "journal"} color={saved ? COLORS.teal : COLORS.slate} size={22} />
            </View>
            <View style={s.grow}>
              <Text style={s.title}>{finished ? "Jurnal harian" : checkout ? "Jurnal diunggah" : "Jurnal hari ini"}</Text>
              <Text style={s.secondary}>{finished ? "Lihat ringkasan & komentar mentor." : checkout ? "Lihat jurnal" : "Isi jurnal sebelum presensi pulang."}</Text>
            </View>
            <HomeIcon name="next" size={16} />
          </Pressable>
        )}
        {openRequestsCount > 0 && (
          <Pressable disabled={preview} accessibilityRole="button" style={[s.row, s.review]}
            onPress={() => navigation.navigate("MainTabs", { screen: "Koreksi" })}>
            <View style={s.reviewIcon}><HomeIcon name="review" color={COLORS.gold} size={22} /></View>
            <View style={s.grow}>
              <Text style={s.title}>{openRequestsCount} pengajuan sedang ditinjau mentor</Text>
              <Text style={s.secondary}>{closed || finished ? "Lihat pengajuan di menu Koreksi." : "Setelah presensi masuk, Anda tetap dapat mengisi jurnal dan presensi pulang."}</Text>
            </View>
            <HomeIcon name="next" size={16} />
          </Pressable>
        )}
        <Pressable disabled={preview} accessibilityRole="button" style={[s.row, s.section]}
          onPress={() => navigation.navigate("MainTabs", { screen: "Profil" })}>
          <Text style={s.sectionTitle}>Magang saya</Text>
          <HomeIcon name="next" size={16} />
        </Pressable>
        <View style={s.row}>
          <AvatarCircle name={mentor ?? "Mentor"} size={44} />
          <View style={s.grow}>
            <Text style={s.title}>{mentor ?? "Mentor belum ditentukan"}</Text>
            {mentor && <Text style={s.secondary}>Mentor</Text>}
          </View>
        </View>
        <View style={[s.row, { marginTop: 20 }]}>
          <HomeIcon name="calendar" size={18} />
          <Text style={s.small}>{period(internship.startDate, internship.endDate)}</Text>
        </View>
      </View>
    </ScrollView>
  );
}

const regular = { fontFamily: "InterRegular", fontSize: 13, lineHeight: 18 };
const semi = { fontFamily: "InterSemiBold", color: COLORS.navy };
const bold = { fontFamily: "InterBold", color: COLORS.navy };
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: COLORS.white },
  shipFrame: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden"
  },
  header: { backgroundColor: COLORS.navy, paddingHorizontal: 20, paddingBottom: 42 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  white: { ...regular, color: COLORS.white, flexShrink: 1 },
  name: { ...bold, fontSize: 16, lineHeight: 22, color: COLORS.white, marginTop: 2 },
  help: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.white, alignItems: "center", justifyContent: "center" },
  clock: { ...bold, color: COLORS.white, fontSize: 32, lineHeight: 42, marginTop: 4 },
  zone: { ...semi, fontSize: 14, color: COLORS.white },
  status: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.gold },
  content: { width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 26 },
  location: { paddingTop: 20, paddingBottom: 16, borderBottomWidth: 1, borderColor: COLORS.border },
  title: { ...semi, fontSize: 15, lineHeight: 21 },
  secondary: { ...regular, color: COLORS.slate, marginTop: 4 },
  times: { flexDirection: "row", marginVertical: 20 },
  timeLabel: { flexDirection: "row", alignItems: "center", gap: 8 },
  small: { ...regular, flexShrink: 1, color: COLORS.navy },
  divider: { borderLeftWidth: 1, borderColor: COLORS.border, paddingLeft: 20 },
  value: { ...semi, fontSize: 20, marginTop: 6 },
  notice: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 16 },
  warning: { ...regular, color: COLORS.warning, marginBottom: 12 },
  action: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
    minHeight: 52, padding: 12, borderRadius: 26, backgroundColor: COLORS.navy, marginBottom: 20
  },
  actionText: { ...semi, fontSize: 16, color: COLORS.white, flexShrink: 1 },
  review: { paddingVertical: 20, borderBottomWidth: 1, borderColor: COLORS.border },
  reviewIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: COLORS.warningBg, alignItems: "center", justifyContent: "center" },
  section: { paddingVertical: 18 },
  sectionTitle: { ...bold, fontSize: 17, lineHeight: 24, flex: 1 }
});
