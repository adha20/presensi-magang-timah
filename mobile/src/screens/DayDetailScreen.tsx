import React, { useState } from "react";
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
import { InfoBanner, OutlineButton, PrimaryButton, StatusPill } from "@/components/UiPrimitives";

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
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>← Kembali ke riwayat</Text>
        </TouchableOpacity>

        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{formatWibDateLong(day.work_date_wib)}</Text>
            <Text style={styles.subtitle}>{day.location_snapshot_name ?? "Lokasi kerja"}</Text>
          </View>
          <StatusPill label={badge.label} fg={badge.fg} bg={badge.bg} />
        </View>

        <View style={styles.timeRow}>
          <View style={styles.timeBox}>
            <Text style={styles.timeLabel}>Masuk</Text>
            <Text style={styles.timeVal}>{inTime} WIB</Text>
          </View>
          <View style={styles.timeBox}>
            <Text style={styles.timeLabel}>Pulang</Text>
            <Text style={styles.timeVal}>{outTime} WIB</Text>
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
                      <Text style={styles.evLabel}>
                        Foto {ev.event_type === "in" ? "masuk" : "pulang"} ({formatUtcToWibTime(ev.server_time_utc)} WIB)
                      </Text>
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

        <OutlineButton
          title="Kembali"
          onPress={() => navigation.goBack()}
          style={{ marginTop: 10 }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.surface },
  scroll: { padding: 20, paddingBottom: 36 },
  backText: { fontSize: 14, fontWeight: "600", color: COLORS.navy, marginBottom: 14 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 16
  },
  title: { fontSize: 20, fontWeight: "700", color: COLORS.textPrimary },
  subtitle: { fontSize: 13, color: COLORS.textSecondary, marginTop: 3 },
  timeRow: { flexDirection: "row", gap: 10, marginBottom: 14 },
  timeBox: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12
  },
  timeLabel: { fontSize: 12, color: COLORS.textSecondary },
  timeVal: { fontSize: 16, fontWeight: "700", color: COLORS.textPrimary, marginTop: 2 },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14
  },
  cardTitle: { fontSize: 15, fontWeight: "700", color: COLORS.textPrimary, marginBottom: 10 },
  fieldTitle: { fontSize: 12, fontWeight: "700", color: COLORS.textSecondary, marginTop: 8 },
  fieldBody: { fontSize: 13.5, color: COLORS.textPrimary, lineHeight: 20, marginTop: 3 },
  muted: { fontSize: 13, color: COLORS.textSecondary },
  commentSection: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    marginTop: 14,
    paddingTop: 10
  },
  commentBox: {
    backgroundColor: COLORS.highlight,
    borderRadius: 10,
    padding: 10,
    marginTop: 8
  },
  commentAuthor: { fontSize: 12, fontWeight: "700", color: COLORS.navy },
  commentText: { fontSize: 13, color: COLORS.textPrimary, marginTop: 3 },
  evBox: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 10,
    marginTop: 8
  },
  evHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  evLabel: { fontSize: 13, fontWeight: "600", color: COLORS.textPrimary },
  evImg: { width: "100%", height: 220, borderRadius: 12, marginTop: 10 }
});
