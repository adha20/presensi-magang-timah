import React, { useCallback, useEffect, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "@/context/AuthContext";
import { mobileApiFetch } from "@/lib/api";
import type { RootStackParamList } from "@/navigation/types";
import type { AttendanceDayItem, AttendanceListResponse } from "@/types/api";
import { COLORS } from "@/theme/tokens";
import { formatWibDateLong, getDailyStatusBadge, resolveEffectiveTimeLabel } from "@/utils/format";
import { closure, entryUnderReview, finishedToday, needsJournal, readyForCheckout, onJournalSaved, type JournalReceipt } from "@/features/mobile-core/home/journalState";
import { AttendanceHome } from "@/features/mobile-core/home/BeforeCheckIn";
import { CoastalBangkaArt } from "@/components/CoastalArt";
import { AvatarCircle, InfoBanner, PrimaryButton, StatusPill } from "@/components/UiPrimitives";

export function HomeScreen() {
  if (__DEV__) {
    const { HomeStatePreview } = require("@/features/mobile-core/home/HomeStatePreview") as
      typeof import("@/features/mobile-core/home/HomeStatePreview");
    return <HomeStatePreview><LiveHome /></HomeStatePreview>;
  }
  return <LiveHome />;
}

function LiveHome() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { meToday, refreshToday, sessionError } = useAuth();
  const [refreshing, setRefreshing] = useState(false);
  const [todayInTime, setTodayInTime] = useState("—");
  const [todayOutTime, setTodayOutTime] = useState("—");

  const [journalDay, setJournalDay] = useState<AttendanceDayItem | null>(null);
  const [receipt, setReceipt] = useState<JournalReceipt | null>(null);
  useEffect(() => onJournalSaved(setReceipt), []);
  useFocusEffect(useCallback(() => {
    if (!receipt) return;
    const timer = setTimeout(() => setReceipt(null), 6000);
    return () => {
      clearTimeout(timer);
      setReceipt(null);
    };
  }, [receipt]));

  const [reviewDayId, setReviewDayId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const latest = await refreshToday();
      if (latest?.today?.events) {
        setTodayInTime(
          resolveEffectiveTimeLabel(
            latest.today.events,
            latest.today.effectiveInEventId ?? null,
            "in"
          )
        );
        setTodayOutTime(
          resolveEffectiveTimeLabel(
            latest.today.events,
            latest.today.effectiveOutEventId ?? null,
            "out"
          )
        );
        setReviewDayId(entryUnderReview({
          attendance_events: latest.today.events,
          effective_in_event_id: latest.today.effectiveInEventId ?? null
        }) ? latest.today.id : null);
        if (!latest.today.hasJournal) {
          setJournalDay(null);
          return;
        }
      }
      if (latest?.todayWib) {
        const att = await mobileApiFetch<AttendanceListResponse>(
          `/api/v1/attendance?dateFrom=${latest.todayWib}&dateTo=${latest.todayWib}`
        );
        const day = needsJournal(latest) || readyForCheckout(latest) || finishedToday(latest) || closure(latest)
          ? att.items.find(item => item.id === latest.today.id && item.work_date_wib === latest.todayWib)
          : att.items[0];
        setJournalDay(day ?? null);
        if (latest.today.events) return;
        setReviewDayId(day && entryUnderReview(day) ? day.id : null);
        if (day) {
          setTodayInTime(resolveEffectiveTimeLabel(day.attendance_events, day.effective_in_event_id, "in"));
          setTodayOutTime(resolveEffectiveTimeLabel(day.attendance_events, day.effective_out_event_id, "out"));
        } else {
          setTodayInTime("—");
          setTodayOutTime("—");
        }
      }
    } catch {
      // The summary remains usable if the optional day detail is unavailable.
      setJournalDay(null);
    } finally {
      setRefreshing(false);
    }
  }, [refreshToday]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll])
  );

  if (!meToday) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.emptyWrap}>
          <InfoBanner
            tone="warning"
            title="Menunggu data server"
            body={sessionError ?? "Memuat status presensi hari ini..."}
          />
          <PrimaryButton title="Muat ulang" onPress={loadAll} style={{ marginTop: 14 }} />
        </View>
      </SafeAreaView>
    );
  }

  const badge = getDailyStatusBadge(meToday.today.dailyStatus);
  const accessMode = meToday.internship.accessMode;
  const primary = meToday.primaryAction;

  const beforeCheckIn = accessMode === "active" && primary === "check_in" && !meToday.today.hasCheckedIn;
  const checkout = readyForCheckout(meToday);
  const finished = finishedToday(meToday);
  if (beforeCheckIn || needsJournal(meToday) || checkout || finished || closure(meToday)) {
    const detail = journalDay?.id === meToday.today.id && journalDay?.work_date_wib === meToday.todayWib
      ? journalDay : null;
    return (
      <AttendanceHome data={meToday} inTime={(meToday.today.events || detail) && meToday.today.hasCheckedIn ? todayInTime : "—"}
        outTime={(meToday.today.events || detail) && meToday.today.hasCheckedOut ? todayOutTime : "—"}
        journalDay={finished || detail?.daily_logs ? detail : null}
        showSuccess={checkout && !!receipt && receipt.attendanceDayId === meToday.today.id
          && receipt.workDateWib === meToday.todayWib}
        pendingEntry={reviewDayId !== null && reviewDayId === meToday.today.id}
        refreshing={refreshing} refresh={loadAll} />
    );
  }

  function renderMainActionButton() {
    if (!meToday) return null;
    if (accessMode === "frozen_view_only") {
      return (
        <InfoBanner
          tone="info"
          title="Mode hanya baca (View-Only)"
          body="Masa kelonggaran pasca magang telah berakhir. Anda tetap dapat melihat seluruh riwayat presensi dan komentar mentor di tab Riwayat."
        />
      );
    }

    if (accessMode === "grace_period") {
      return (
        <InfoBanner
          tone="warning"
          title="Masa kelonggaran aktif"
          body={`Periode magang berakhir ${meToday.internship.endDate}. Presensi masuk ditutup; lengkapi jurnal atau ajukan koreksi hingga ${meToday.internship.graceUntilWib}.`}
        />
      );
    }

    if (primary === "check_in") {
      return (
        <PrimaryButton
          title="Presensi masuk"
          onPress={() => navigation.navigate("AttendanceCapture", { mode: "in" })}
        />
      );
    }
    if (primary === "fill_journal") {
      return (
        <PrimaryButton
          title="Isi jurnal harian"
          onPress={() =>
            navigation.navigate("JournalForm", {
              attendanceDayId: meToday.today.id ?? undefined,
              workDateWib: meToday.todayWib
            })
          }
        />
      );
    }
    if (primary === "check_out") {
      return (
        <PrimaryButton
          title="Presensi pulang"
          onPress={() => navigation.navigate("AttendanceCapture", { mode: "out" })}
        />
      );
    }
    if (primary === "completed") {
      return (
        <InfoBanner
          tone="success"
          title="Presensi hari ini selesai"
          body="Catatan masuk, jurnal harian, dan presensi pulang hari ini sudah tersimpan di server."
        />
      );
    }

    return (
      <InfoBanner
        tone="info"
        title="Presensi tidak tersedia"
        body={meToday.unavailableReason ?? "Hari ini bukan hari kerja terjadwal."}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadAll} />}
      >
        {/* Kartu Hero Navy dengan ilustrasi Pesisir Bangka & jam server WIB */}
        <View style={styles.heroCard}>
          <View style={styles.heroArtBg}>
            <CoastalBangkaArt height={185} />
          </View>
          <View style={styles.heroContent}>
            <View style={styles.heroUserRow}>
              <AvatarCircle name={meToday.actor.fullName} size={36} />
              <View style={{ flex: 1 }}>
                <Text style={styles.heroGreeting}>Selamat beraktivitas,</Text>
                <Text style={styles.heroName}>{meToday.actor.fullName}</Text>
              </View>
              <StatusPill label={badge.label} fg={badge.fg} bg={badge.bg} />
            </View>

            <View style={styles.heroClockRow}>
              <View>
                <Text style={styles.heroDate}>{formatWibDateLong(meToday.todayWib)}</Text>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
                  <Text style={styles.heroClock}>{meToday.currentTimeWib.slice(0, 5)}</Text>
                  <Text style={styles.heroWib}>WIB</Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* Kartu Lokasi & Jadwal Aktif */}
        <View style={styles.card}>
          <View style={styles.locHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>
                {meToday.location?.name ?? "Lokasi belum ditentukan"}
              </Text>
              <Text style={styles.cardSub}>
                {meToday.location?.isFieldAssignment ? "Penugasan lapangan • " : "Lokasi dasar • "}
                Jadwal {meToday.schedule.checkInTime.slice(0, 5)} –{" "}
                {meToday.schedule.checkOutTime.slice(0, 5)} WIB
              </Text>
            </View>
            {meToday.location && (
              <StatusPill
                label={`${meToday.location.radiusMeters} m`}
                fg={COLORS.navy}
                bg={COLORS.highlight}
              />
            )}
          </View>

          <View style={styles.timeGrid}>
            <View style={styles.timeBox}>
              <Text style={styles.timeBoxLabel}>Masuk</Text>
              <Text style={styles.timeBoxValue}>{todayInTime}</Text>
            </View>
            <View style={styles.timeBox}>
              <Text style={styles.timeBoxLabel}>Pulang</Text>
              <Text style={styles.timeBoxValue}>{todayOutTime}</Text>
            </View>
          </View>

          {meToday.today.lateMinutes > 0 && (
            <View style={{ marginTop: 10 }}>
              <InfoBanner
                tone="warning"
                body={`Tercatat terlambat ${meToday.today.lateMinutes} menit dari toleransi masuk.`}
              />
            </View>
          )}
        </View>

        {/* Indikator Urutan Langkah Hari Ini */}
        <View style={styles.stepStrip}>
          {[
            { label: "1. Masuk", done: meToday.today.hasCheckedIn },
            { label: "2. Jurnal", done: meToday.today.hasJournal },
            { label: "3. Pulang", done: meToday.today.hasCheckedOut }
          ].map((s) => (
            <View
              key={s.label}
              style={[
                styles.stepChip,
                s.done && { backgroundColor: COLORS.successBg, borderColor: "#BCE4D8" }
              ]}
            >
              <Text style={[styles.stepText, s.done && { color: COLORS.success }]}>
                {s.done ? "✓ " : ""}
                {s.label}
              </Text>
            </View>
          ))}
        </View>

        {/* Tombol CTA Beranda Tunggal Sesuai primaryAction */}
        <View style={{ marginBottom: 16 }}>{renderMainActionButton()}</View>

        {meToday.openRequestsCount > 0 && (
          <TouchableOpacity
            onPress={() =>
              navigation.navigate("MainTabs", { screen: "Koreksi" })
            }
            style={{ marginBottom: 16 }}
          >
            <InfoBanner
              tone="warning"
              title={`${meToday.openRequestsCount} pengajuan sedang ditinjau mentor`}
              body="Anda tetap dapat melanjutkan pengisian jurnal dan presensi pulang bila sudah presensi masuk."
            />
          </TouchableOpacity>
        )}

        {/* Kartu Magang Saya */}
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Magang saya</Text>
          <View style={styles.mentorRow}>
            <AvatarCircle name={meToday.internship.mentor?.full_name ?? "Mentor"} size={38} />
            <View style={{ flex: 1 }}>
              <Text style={styles.mentorName}>
                {meToday.internship.mentor?.full_name ?? "Mentor unit"}
              </Text>
              <Text style={styles.cardSub}>
                Periode: {meToday.internship.startDate} s.d. {meToday.internship.endDate}
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.surface
  },
  emptyWrap: {
    flex: 1,
    justifyContent: "center",
    padding: 20
  },
  scroll: {
    padding: 20,
    paddingBottom: 32
  },
  heroCard: {
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: COLORS.navy,
    marginBottom: 16,
    minHeight: 168
  },
  heroArtBg: {
    position: "absolute",
    inset: 0,
    opacity: 0.48
  },
  heroContent: {
    padding: 16,
    justifyContent: "space-between",
    gap: 18
  },
  heroUserRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  heroGreeting: {
    fontSize: 11.5,
    color: "rgba(255,255,255,0.75)"
  },
  heroName: {
    fontSize: 15.5,
    fontWeight: "700",
    color: COLORS.white
  },
  heroClockRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end"
  },
  heroDate: {
    fontSize: 12.5,
    color: "rgba(255,255,255,0.85)",
    marginBottom: 2
  },
  heroClock: {
    fontSize: 34,
    fontWeight: "700",
    color: COLORS.white
  },
  heroWib: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.gold
  },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    marginBottom: 14
  },
  locHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 14
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.textPrimary
  },
  cardSub: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 3
  },
  timeGrid: {
    flexDirection: "row",
    gap: 10
  },
  timeBox: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border
  },
  timeBoxLabel: {
    fontSize: 12,
    color: COLORS.textSecondary
  },
  timeBoxValue: {
    fontSize: 17,
    fontWeight: "700",
    color: COLORS.textPrimary,
    marginTop: 2
  },
  stepStrip: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14
  },
  stepChip: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingVertical: 8,
    alignItems: "center"
  },
  stepText: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.textSecondary
  },
  sectionLabel: {
    fontSize: 12.5,
    fontWeight: "700",
    color: COLORS.textSecondary,
    marginBottom: 10
  },
  mentorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12
  },
  mentorName: {
    fontSize: 14.5,
    fontWeight: "700",
    color: COLORS.textPrimary
  }
});
