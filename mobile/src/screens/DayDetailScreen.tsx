import React, { useState } from "react";
import Svg, { Path } from "react-native-svg";
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "@/context/AuthContext";
import { mobileApiFetch } from "@/lib/api";
import type { RootStackParamList } from "@/navigation/types";
import { COLORS } from "@/theme/tokens";
import {
  formatUtcToWibTime,
  formatWibDateLong,
  getDailyStatusBadge,
  resolveEffectiveTimeLabel
} from "@/utils/format";
import { InfoBanner, PrimaryButton } from "@/components/UiPrimitives";

export function DayDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "DayDetail">>();
  const { day } = route.params;
  const { meToday } = useAuth();

  const [loadingPhotoId, setLoadingPhotoId] = useState<string | null>(null);
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const badge = getDailyStatusBadge(day.daily_status);
  const inTime = resolveEffectiveTimeLabel(day.attendance_events, day.effective_in_event_id, "in");
  const outTime = resolveEffectiveTimeLabel(day.attendance_events, day.effective_out_event_id, "out");
  const isFrozen = meToday?.internship.accessMode === "frozen_view_only";

  async function loadEvidenceSignedUrl(evidenceId: string) {
    setLoadingPhotoId(evidenceId);
    setErrMsg(null);
    try {
      const res = await mobileApiFetch<{ signedUrl: string }>(`/api/v1/evidence/${evidenceId}/signed-url`);
      setPhotoUrls((prev) => ({ ...prev, [evidenceId]: res.signedUrl }));
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setLoadingPhotoId(null);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="Kembali ke riwayat"
          >
            <Svg width={24} height={24} viewBox="0 0 24 24">
              <Path
                d="M15 5L8 12L15 19"
                fill="none"
                stroke={COLORS.navy}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </TouchableOpacity>

          <Text style={styles.pageTitle}>Detail presensi</Text>
        </View>

        
        <View style={styles.headerRow}>
          <Text style={styles.title}>
            {formatWibDateLong(day.work_date_wib)}
          </Text>

          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: badge.fg }
              ]}
            />

            <Text
              style={[
                styles.statusText,
                { color: badge.fg }
              ]}
            >
              {badge.label}
            </Text>
          </View>

          <Text style={styles.subtitle}>
            {day.location_snapshot_name ?? "Lokasi kerja"}
          </Text>
        </View>

        
<Text style={styles.sectionTitle}>
  Waktu presensi
</Text>

        <View style={styles.timeRow}>
          <View style={styles.timeBox}>
            <Text style={styles.timeLabel}>Masuk</Text>

            <Text style={styles.timeVal}>
              {inTime} <Text style={styles.timeUnit}>WIB</Text>
            </Text>
          </View>

          <View style={styles.timeDivider} />

          <View style={styles.timeBox}>
            <Text style={styles.timeLabel}>Pulang</Text>

            <Text style={styles.timeVal}>
              {outTime} <Text style={styles.timeUnit}>WIB</Text>
            </Text>
          </View>
        </View>

        {day.late_minutes > 0 && (
          <View style={{ marginBottom: 14 }}>
            <InfoBanner tone="warning" body={`Terlambat ${day.late_minutes} menit.`} />
          </View>
        )}

        {/* Jurnal Harian & Komentar Mentor */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Jurnal harian</Text>
          {day.daily_logs ? (
            <>
              <Text style={styles.fieldTitle}>Hasil pekerjaan</Text>
              <Text style={styles.fieldBody}>{day.daily_logs.progress_summary}</Text>

              {typeof day.daily_logs.progress_percent === "number" && (
                <>
                  <Text style={styles.fieldTitle}>Progres pekerjaan</Text>
                  <Text style={styles.fieldBody}>{day.daily_logs.progress_percent}%</Text>
                </>
              )}

              {day.daily_logs.obstacles && (
                <>
                  <Text style={styles.fieldTitle}>Kendala</Text>
                  <Text style={styles.fieldBody}>{day.daily_logs.obstacles}</Text>
                </>
              )}
              {day.daily_logs.next_plan && (
                <>
                  <Text style={styles.fieldTitle}>Rencana berikutnya</Text>
                  <Text style={styles.fieldBody}>{day.daily_logs.next_plan}</Text>
                </>
              )}

              {(day.daily_logs.log_comments ?? []).length > 0 && (
                <View style={styles.commentSection}>
                  <Text style={styles.fieldTitle}>Umpan balik mentor</Text>
                  {day.daily_logs.log_comments!.map((c) => (
                    <View key={c.id} style={styles.commentBox}>
                      <Text style={styles.commentAuthor}>
                        {c.mentor?.full_name ?? "Mentor"} • {formatUtcToWibTime(c.created_at)} WIB
                      </Text>
                      <Text style={styles.commentText}>{c.comment_text}</Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          ) : (
            <Text style={styles.muted}>Jurnal belum diisi pada tanggal ini.</Text>
          )}
        </View>

        {/* Bukti Foto */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Bukti foto presensi</Text>
          {errMsg && (
            <View style={{ marginBottom: 10 }}>
              <InfoBanner tone="danger" body={errMsg} />
            </View>
          )}
          {day.attendance_events.filter((e) => e.evidence_id).length === 0 ? (
            <Text style={styles.muted}>Tidak ada lampiran foto pada hari ini.</Text>
          ) : (
            day.attendance_events
              .filter((e) => e.evidence_id)
              .map((ev) => {
                const evId = ev.evidence_id!;
                const signed = photoUrls[evId];
                return (
                  <View key={ev.id} style={styles.evBox}>
                    <View style={styles.evHeader}>
                      
                      <View style={styles.evInfo}>
                        <Text style={styles.evLabel}>
                          Foto {ev.event_type === "in" ? "masuk" : "pulang"}
                        </Text>

                        <Text style={styles.evTime}>
                          {formatUtcToWibTime(ev.server_time_utc)} WIB
                        </Text>
                      </View>
                      {!signed && (
                        <TouchableOpacity
                          onPress={() => loadEvidenceSignedUrl(evId)}
                          disabled={loadingPhotoId === evId}
                        >
                          {loadingPhotoId === evId ? (
                            <ActivityIndicator size="small" color={COLORS.navy} />
                          ) : (
                            <Text style={{ color: COLORS.teal, fontWeight: "700", fontSize: 13 }}>
                              Lihat bukti
                            </Text>
                          )}
                        </TouchableOpacity>
                      )}
                    </View>
                    {signed && (
                      <Image source={{ uri: signed }} style={styles.evImg} resizeMode="cover" />
                    )}
                  </View>
                );
              })
          )}
        </View>

        {!isFrozen &&
          (day.daily_status === "belum_lengkap" ||
            day.daily_status === "perlu_perbaikan" ||
            day.daily_status === "belum_tercatat") && (
            <PrimaryButton
              title="Ajukan koreksi untuk tanggal ini"
              onPress={() =>
                navigation.navigate("CorrectionForm", {
                  prefillDate: day.work_date_wib,
                  prefillType: day.effective_in_event_id ? "out" : "in"
                })
              }
            />
          )}


      </ScrollView>
    </SafeAreaView>
  );
}


const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.white
  },

  scroll: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 36
  },

  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 22
  },

  backButton: {
    width: 44,
    minHeight: 44,
    justifyContent: "center",
    alignItems: "flex-start"
  },

  pageTitle: {
    fontSize: 17,
    fontWeight: "600",
    color: COLORS.navy
  },

  headerRow: {
    paddingBottom: 18,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 20
  },

  title: {
    fontSize: 23,
    fontWeight: "700",
    color: COLORS.navy,
    lineHeight: 30
  },

  subtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
    marginTop: 8
  },

  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8
  },

  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4
  },

  statusText: {
    fontSize: 12,
    fontWeight: "500"
  },

  sectionTitle: {
    fontSize: 15,
    fontWeight: "600",
    color: COLORS.navy,
    marginBottom: 12
  },

  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderRadius: 8,
    marginBottom: 14
  },

  timeBox: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 16,
    paddingVertical: 16
  },

  timeDivider: {
    width: 1,
    alignSelf: "stretch",
    marginVertical: 14,
    backgroundColor: COLORS.border
  },

  timeLabel: {
    fontSize: 12,
    color: COLORS.textSecondary
  },

  timeVal: {
    fontSize: 24,
    fontWeight: "700",
    color: COLORS.navy,
    marginTop: 6
  },

  timeUnit: {
    fontSize: 11,
    fontWeight: "400",
    color: COLORS.textSecondary
  },

  card: {
    backgroundColor: COLORS.white,
    marginTop: 12,
    marginBottom: 20
  },

  cardTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.navy,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 10
  },

  fieldTitle: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.slate,
    marginTop: 12
  },

  fieldBody: {
    fontSize: 14,
    color: COLORS.textPrimary,
    lineHeight: 21,
    marginTop: 4
  },

  muted: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 20,
    paddingVertical: 8
  },

  commentSection: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    marginTop: 18,
    paddingTop: 8
  },

  commentBox: {
    backgroundColor: COLORS.surface,
    borderLeftWidth: 2,
    borderLeftColor: COLORS.teal,
    borderRadius: 6,
    padding: 12,
    marginTop: 8
  },

  commentAuthor: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.navy
  },

  commentText: {
    fontSize: 13,
    color: COLORS.textPrimary,
    lineHeight: 20,
    marginTop: 5
  },

  evBox: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingVertical: 12
  },

  evHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    minHeight: 44
  },

  evInfo: {
    flex: 1,
    minWidth: 0
  },

  evLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy
  },

  evTime: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4
  },

  evImg: {
    width: "100%",
    height: 220,
    borderRadius: 8,
    marginTop: 12
  }
});