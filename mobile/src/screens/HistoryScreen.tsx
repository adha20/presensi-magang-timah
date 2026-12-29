import React, { useCallback, useState } from "react";
import {
  FlatList,
  RefreshControl,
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
import { formatDateTile, getDailyStatusBadge, resolveEffectiveTimeLabel } from "@/utils/format";
import { InfoBanner, StatusPill } from "@/components/UiPrimitives";

export function HistoryScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { meToday } = useAuth();
  const [filter, setFilter] = useState<"all" | "incomplete">("all");
  const [items, setItems] = useState<AttendanceDayItem[]>([]);
  const [pct, setPct] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await mobileApiFetch<AttendanceListResponse>("/api/v1/attendance?pageSize=60");
      setItems(res.items);
      setPct(res.summary.completenessPercent);
      setErrMsg(null);
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadHistory();
    }, [loadHistory])
  );

  const visibleItems =
    filter === "all"
      ? items
      : items.filter(
          (i) =>
            i.daily_status === "belum_lengkap" ||
            i.daily_status === "perlu_perbaikan" ||
            i.daily_status === "belum_tercatat"
        );

  const isFrozen = meToday?.internship.accessMode === "frozen_view_only";

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Riwayat</Text>
          <Text style={styles.subtitle}>
            Kelengkapan: {pct !== null ? `${pct}%` : "Tidak ada jadwal"}
          </Text>
        </View>
      </View>

      {isFrozen && (
        <View style={{ paddingHorizontal: 20, marginBottom: 10 }}>
          <InfoBanner
            tone="info"
            title="Akses hanya baca (View-Only)"
            body="Periode koreksi pasca magang telah berakhir. Anda hanya dapat meninjau catatan kehadiran dan komentar mentor."
          />
        </View>
      )}

      {errMsg && (
        <View style={{ paddingHorizontal: 20, marginBottom: 10 }}>
          <InfoBanner tone="danger" body={errMsg} />
        </View>
      )}

      <View style={styles.tabStrip}>
        <TouchableOpacity
          onPress={() => setFilter("all")}
          style={[styles.tabBtn, filter === "all" && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, filter === "all" && styles.tabTextActive]}>Semua</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setFilter("incomplete")}
          style={[styles.tabBtn, filter === "incomplete" && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, filter === "incomplete" && styles.tabTextActive]}>
            Belum lengkap
          </Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={visibleItems}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadHistory} />}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>Belum ada catatan presensi pada filter ini.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const tile = formatDateTile(item.work_date_wib);
          const badge = getDailyStatusBadge(item.daily_status);
          const inTime = resolveEffectiveTimeLabel(item.attendance_events, item.effective_in_event_id, "in");
          const outTime = resolveEffectiveTimeLabel(item.attendance_events, item.effective_out_event_id, "out");

          return (
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => navigation.navigate("DayDetail", { day: item })}
              style={styles.rowCard}
            >
              <View style={styles.dateBox}>
                <Text style={styles.dateMonth}>{tile.month}</Text>
                <Text style={styles.dateDay}>{tile.day}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowDay}>{tile.weekday}</Text>
                <Text style={styles.rowTimes}>
                  {inTime} – {outTime} WIB
                  {item.location_snapshot_name ? ` • ${item.location_snapshot_name}` : ""}
                </Text>
              </View>
              <StatusPill label={badge.label} fg={badge.fg} bg={badge.bg} />
            </TouchableOpacity>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.surface
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: COLORS.textPrimary
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2
  },
  tabStrip: {
    flexDirection: "row",
    paddingHorizontal: 20,
    gap: 10,
    marginBottom: 10
  },
  tabBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white
  },
  tabBtnActive: {
    backgroundColor: COLORS.navy,
    borderColor: COLORS.navy
  },
  tabText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textSecondary
  },
  tabTextActive: {
    color: COLORS.white
  },
  listContent: {
    padding: 20,
    paddingTop: 6,
    gap: 10,
    paddingBottom: 32
  },
  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 12
  },
  dateBox: {
    width: 46,
    height: 46,
    borderRadius: 10,
    backgroundColor: COLORS.navy,
    alignItems: "center",
    justifyContent: "center"
  },
  dateMonth: {
    fontSize: 9.5,
    fontWeight: "700",
    color: COLORS.gold
  },
  dateDay: {
    fontSize: 17,
    fontWeight: "700",
    color: COLORS.white
  },
  rowDay: {
    fontSize: 14.5,
    fontWeight: "700",
    color: COLORS.textPrimary
  },
  rowTimes: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2
  },
  emptyBox: {
    paddingVertical: 40,
    alignItems: "center"
  },
  emptyText: {
    fontSize: 13.5,
    color: COLORS.textSecondary
  }
});
