import React, { useState } from "react";
import Svg, { Path, Circle } from "react-native-svg";
import type { DailyStatus } from "@/types/api";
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


function AttendanceStatusIcon({
  status,
  color
}: {
  status: DailyStatus;
  color: string;
}) {
  const paths: Record<string, string> = {
    lengkap: "M8 12l3 3 5-6",
    sudah_masuk: "M12 7v10M8 13l4 4 4-4",
    menunggu_tinjauan: "M12 7v5l3 2",
    izin_disetujui: "M8 12l3 3 5-6",
    sakit_disetujui: "M12 7v10M7 12h10",
    perlu_perbaikan: "M12 7v6M12 16h.01",
    belum_lengkap: "M12 7v5l3 2",
    tidak_terjadwal: "M8 10h8M9 7v2M15 7v2M8 10v6h8v-6",
    belum_tercatat: "M8 12h8"
  };

  return (
    <Svg width={16} height={16} viewBox="0 0 24 24">
      <Circle
        cx={12}
        cy={12}
        r={9}
        fill="none"
        stroke={color}
        strokeWidth={1.7}
      />
      <Path
        d={paths[status] ?? "M8 12h8"}
        fill="none"
        stroke={color}
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}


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
                      <AttendanceStatusIcon
            status={day.daily_status}
            color={badge.fg}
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
            <View style={styles.locationRow}>
              <Svg width={16} height={16} viewBox="0 0 24 24">
                <Path
                  d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"
                  fill="none"
                  stroke={COLORS.textSecondary}
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <Circle
                  cx={12}
                  cy={10}
                  r={2.5}
                  fill="none"
                  stroke={COLORS.textSecondary}
                  strokeWidth={1.7}
                />
              </Svg>

              <Text style={styles.subtitle}>
                {day.location_snapshot_name ?? "Lokasi kerja"}
              </Text>
            </View>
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
          <View style={styles.lateBanner}>
            <Svg width={18} height={18} viewBox="0 0 24 24">
              <Circle
                cx={12}
                cy={12}
                r={9}
                fill="none"
                stroke={COLORS.warning}
                strokeWidth={1.7}
              />
              <Path
                d="M12 7v5l3 2"
                fill="none"
                stroke={COLORS.warning}
                strokeWidth={1.7}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>

            <Text style={styles.lateText}>
              Terlambat {day.late_minutes} menit.
            </Text>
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

                      <Svg width={22} height={22} viewBox="0 0 24 24">
                        <Path
                          d="M4 7h4l2-3h4l2 3h4a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"
                          fill="none"
                          stroke={COLORS.slate}
                          strokeWidth={1.6}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <Circle
                          cx={12}
                          cy={13}
                          r={3.5}
                          fill="none"
                          stroke={COLORS.slate}
                          strokeWidth={1.6}
                        />
                      </Svg>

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
                          style={styles.evidenceButton}
                          activeOpacity={0.7}
                          accessibilityRole="button"
                        >
                          {loadingPhotoId === evId ? (
                            <ActivityIndicator size="small" color={COLORS.navy} />
                          ) : (

                          <>
                            <Text style={styles.evidenceButtonText}>
                              Lihat bukti
                            </Text>

                            <Svg width={14} height={14} viewBox="0 0 24 24">
                              <Path
                                d="M9 5l7 7-7 7"
                                fill="none"
                                stroke={COLORS.teal}
                                strokeWidth={2}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </Svg>
                          </>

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

  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10
  },
  subtitle: {
    flex: 1,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19
  },

  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8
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
  lateBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: COLORS.warningBg,
    borderRadius: 8,
    marginBottom: 14
  },
  lateText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.warning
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
    gap: 10,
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
  evidenceButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    minHeight: 44
  },

  evidenceButtonText: {
    color: COLORS.teal,
    fontSize: 13,
    fontWeight: "600"
  },
  evImg: {
    width: "100%",
    height: 220,
    borderRadius: 8,
    marginTop: 12
  }
});