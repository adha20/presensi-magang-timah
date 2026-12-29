import React, { useCallback, useState } from "react";
import {
  Modal,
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
import type { CorrectionRequestItem, LeaveRequestItem } from "@/types/api";
import { COLORS } from "@/theme/tokens";
import { formatUtcToWibTime, getDecisionBadge } from "@/utils/format";
import { InfoBanner, OutlineButton, PrimaryButton, StatusPill } from "@/components/UiPrimitives";

export function CorrectionsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { meToday } = useAuth();
  const [requests, setRequests] = useState<CorrectionRequestItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequestItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const [reqRes, lvRes] = await Promise.all([
        mobileApiFetch<{ items: CorrectionRequestItem[] }>("/api/v1/requests"),
        mobileApiFetch<{ items: LeaveRequestItem[] }>("/api/v1/leaves")
      ]);
      setRequests(reqRes.items);
      setLeaves(lvRes.items);
      setErrMsg(null);
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll])
  );

  const isFrozen = meToday?.internship.accessMode === "frozen_view_only";
  const isNotStarted = meToday?.internship.accessMode === "not_started";
  const canCreate = !isFrozen && !isNotStarted;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadAll} />}
      >
        <Text style={styles.title}>Koreksi</Text>
        <Text style={styles.subtitle}>
          Ajukan perbaikan presensi (maks. 3 hari kerja 23.59 WIB) atau pengajuan izin/sakit bebas lokasi.
        </Text>

        {isFrozen && (
          <View style={{ marginBottom: 14 }}>
            <InfoBanner
              tone="info"
              title="Pengajuan baru ditutup (View-Only)"
              body="Masa kelonggaran telah selesai. Anda hanya bisa melihat keputusan dari mentor."
            />
          </View>
        )}

        {errMsg && (
          <View style={{ marginBottom: 14 }}>
            <InfoBanner tone="danger" body={errMsg} />
          </View>
        )}

        {canCreate && (
          <PrimaryButton
            title="+ Buat pengajuan"
            onPress={() => setChooserOpen(true)}
            style={{ marginBottom: 20 }}
          />
        )}

        <Text style={styles.sectionTitle}>Koreksi presensi ({requests.length})</Text>
        {requests.length === 0 ? (
          <Text style={styles.empty}>Belum ada pengajuan koreksi.</Text>
        ) : (
          requests.map((r) => {
            const badge = getDecisionBadge(r.status);
            return (
              <View key={r.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>
                      Presensi {r.request_type === "in" ? "masuk" : "pulang"}
                    </Text>
                    <Text style={styles.cardSub}>
                      {r.attendance_day?.work_date_wib ?? ""} • Usulan {formatUtcToWibTime(r.proposed_time_utc)} WIB
                    </Text>
                  </View>
                  <StatusPill label={badge.label} fg={badge.fg} bg={badge.bg} />
                </View>
                <Text style={styles.cardBody}>{r.reason_note}</Text>
                {r.decision_reason && (
                  <Text style={styles.decisionNote}>Catatan mentor: {r.decision_reason}</Text>
                )}
                {r.status === "rejected" && canCreate && (
                  <TouchableOpacity
                    style={{ marginTop: 10 }}
                    onPress={() =>
                      navigation.navigate("CorrectionForm", {
                        prefillDate: r.attendance_day?.work_date_wib,
                        prefillType: r.request_type,
                        parentRequestId: r.id
                      })
                    }
                  >
                    <Text style={{ color: COLORS.navy, fontWeight: "700", fontSize: 13 }}>
                      Ajukan ulang kasus ini →
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}

        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>
          Pengajuan izin & sakit ({leaves.length})
        </Text>
        {leaves.length === 0 ? (
          <Text style={styles.empty}>Belum ada pengajuan izin atau sakit.</Text>
        ) : (
          leaves.map((l) => {
            const badge = getDecisionBadge(l.status);
            return (
              <View key={l.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>
                      {l.leave_type === "sakit" ? "Sakit" : "Izin"}
                    </Text>
                    <Text style={styles.cardSub}>
                      {l.start_date === l.end_date ? l.start_date : `${l.start_date} s.d. ${l.end_date}`}
                    </Text>
                  </View>
                  <StatusPill label={badge.label} fg={badge.fg} bg={badge.bg} />
                </View>
                <Text style={styles.cardBody}>{l.reason}</Text>
                {l.decision_reason && (
                  <Text style={styles.decisionNote}>Catatan mentor: {l.decision_reason}</Text>
                )}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Modal Pilihan Jenis Pengajuan (MT022 39) */}
      <Modal
        visible={chooserOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setChooserOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Apa yang kamu perlukan?</Text>
            <Text style={styles.modalSub}>
              Pilih salah satu jalur sesuai kebutuhan presensi atau ketidakhadiran Anda.
            </Text>

            <TouchableOpacity
              style={styles.optionCard}
              onPress={() => {
                setChooserOpen(false);
                navigation.navigate("CorrectionForm", { prefillDate: meToday?.todayWib });
              }}
            >
              <Text style={styles.optionTitle}>Koreksi presensi</Text>
              <Text style={styles.optionSub}>Lupa pulang, gangguan GPS, atau koneksi putus.</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionCard}
              onPress={() => {
                setChooserOpen(false);
                navigation.navigate("LeaveForm");
              }}
            >
              <Text style={styles.optionTitle}>Izin atau sakit</Text>
              <Text style={styles.optionSub}>Pengajuan bebas lokasi GPS dengan lampiran bukti.</Text>
            </TouchableOpacity>

            <OutlineButton
              title="Batal"
              onPress={() => setChooserOpen(false)}
              style={{ marginTop: 8 }}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.surface },
  scroll: { padding: 20, paddingBottom: 36 },
  title: { fontSize: 22, fontWeight: "700", color: COLORS.textPrimary },
  subtitle: { fontSize: 13.5, color: COLORS.textSecondary, lineHeight: 20, marginTop: 4, marginBottom: 16 },
  sectionTitle: { fontSize: 14.5, fontWeight: "700", color: COLORS.textPrimary, marginBottom: 10 },
  empty: { fontSize: 13, color: COLORS.textSecondary, marginBottom: 14 },
  card: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  cardTitle: { fontSize: 14.5, fontWeight: "700", color: COLORS.textPrimary },
  cardSub: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  cardBody: { fontSize: 13, color: COLORS.textPrimary, marginTop: 8, lineHeight: 19 },
  decisionNote: {
    fontSize: 12.5,
    color: COLORS.slate,
    backgroundColor: COLORS.highlight,
    padding: 8,
    borderRadius: 8,
    marginTop: 8
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(25, 38, 90, 0.45)",
    justifyContent: "flex-end"
  },
  modalSheet: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 22,
    paddingBottom: 30
  },
  modalTitle: { fontSize: 19, fontWeight: "700", color: COLORS.textPrimary, marginBottom: 4 },
  modalSub: { fontSize: 13, color: COLORS.textSecondary, marginBottom: 16 },
  optionCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 15,
    marginBottom: 10,
    backgroundColor: COLORS.surface
  },
  optionTitle: { fontSize: 15, fontWeight: "700", color: COLORS.navy },
  optionSub: { fontSize: 12.5, color: COLORS.textSecondary, marginTop: 3 }
});
