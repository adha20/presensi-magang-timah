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
import { InfoBanner } from "@/components/UiPrimitives";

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
        <Text style={styles.title}>Riwayat</Text>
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
        renderItem={({ item, index }) => {
          const tile = formatDateTile(item.work_date_wib);
          const monthKey = item.work_date_wib.slice(0, 7);

          const previousMonthKey =
            index > 0
              ? visibleItems[index - 1].work_date_wib.slice(0, 7)
              : null;

          const showMonthHeader = monthKey !== previousMonthKey;

          const monthLabel = new Date(
            `${monthKey}-01T00:00:00+07:00`
          ).toLocaleDateString("id-ID", {
            month: "long",
            year: "numeric",
            timeZone: "Asia/Jakarta"
          });
          const badge = getDailyStatusBadge(item.daily_status);
          const inTime = resolveEffectiveTimeLabel(item.attendance_events, item.effective_in_event_id, "in");
          const outTime = resolveEffectiveTimeLabel(item.attendance_events, item.effective_out_event_id, "out");

          return (
            <View>
              {showMonthHeader && (
                <Text style={styles.monthHeader}>
                  {monthLabel}
                </Text>
              )}

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() =>
                  navigation.navigate("DayDetail", { day: item })
                }
                style={styles.rowCard}
              >
                <View style={styles.dateBox}>
                  <Text style={styles.dateMonth}>
                    {tile.month}
                  </Text>
                  <Text style={styles.dateDay}>
                    {tile.day}
                  </Text>
                </View>

                <View style={styles.rowInfo}>
                  <Text style={styles.rowDay}>
                    {tile.weekday}
                  </Text>

                  <Text style={styles.rowTimes}>
                    {inTime} {"\u2013"} {outTime} WIB
                  </Text>
                </View>

                <View style={styles.statusContainer}>
                  <Text
                    style={[
                      styles.statusText,
                      { color: badge.fg }
                    ]}
                  >
                    {badge.label}
                  </Text>
                </View>

                <Text style={styles.chevron}>
                  {"\u203A"}
                </Text>
              </TouchableOpacity>
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.white
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
    color: COLORS.navy
  },
  subtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2
  },

  tabStrip: {
    flexDirection: "row",
    marginHorizontal: 20,
    marginBottom: 16,
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    padding: 3
  },
  tabBtn: {
    flex: 1,
    minHeight: 38,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6
  },
  tabBtnActive: {
    backgroundColor: COLORS.white
  },
  tabText: {
    fontSize: 13,
    fontWeight: "500",
    color: COLORS.slate
  },
  tabTextActive: {
    color: COLORS.navy,
    fontWeight: "700"
  },

  listContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 32
  },
  monthHeader: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy,
    marginTop: 8,
    marginBottom: 10
  },

  rowCard: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 72,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.white
  },
  dateBox: {
    width: 52,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 1,
    borderRightColor: COLORS.border,
    paddingRight: 8
  },
  dateMonth: {
    fontSize: 11,
    fontWeight: "500",
    color: COLORS.slate
  },
  dateDay: {
    fontSize: 23,
    fontWeight: "700",
    color: COLORS.navy,
    marginTop: 1
  },
  rowInfo: {
    flex: 1,
    minWidth: 0,
    paddingLeft: 14,
    paddingRight: 8
  },
  rowDay: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy
  },
  rowTimes: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4
  },
  statusContainer: {
    maxWidth: "36%",
    alignItems: "flex-end"
  },
  statusText: {
    fontSize: 11,
    fontWeight: "500",
    textAlign: "right"
  },
  chevron: {
    fontSize: 23,
    color: COLORS.slate,
    marginLeft: 10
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
