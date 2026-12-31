import React, { useCallback, useState } from "react";
import Svg, { Path, Circle } from "react-native-svg";
import {
  Modal,
  Pressable,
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
import { InfoBanner, OutlineButton, PrimaryButton } from "@/components/UiPrimitives";

function RequestIcon({ type }: { type: string }) {
  const paths: Record<string, string> = {
    in: "M14 4h6v16h-6M3 12h12M11 8l4 4-4 4",
    out: "M10 4H4v16h6M9 12h12M17 8l4 4-4 4",
    izin: "M7 3h7l5 5v13H5V3h2M14 3v6h5M8 13h8M8 17h6",
    sakit: "M5 5h14v16H5ZM9 5V3h6v2M12 9v8M8 13h8"
  };

  return (
    <View style={styles.requestIconBox}>
      <Svg width={20} height={20} viewBox="0 0 24 24">
        <Path
          d={paths[type] ?? paths.izin}
          fill="none"
          stroke={COLORS.slate}
          strokeWidth={1.6}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

function DecisionStatus({
  status,
  label,
  color
}: {
  status: string;
  label: string;
  color: string;
}) {
  const paths: Record<string, string> = {
    approved: "M8 12l3 3 5-6",
    rejected: "M12 7v6M12 16h.01",
    pending: "M12 7v5l3 2"
  };

  return (
    <View style={styles.decisionStatus}>
      <Svg width={14} height={14} viewBox="0 0 24 24">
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

      <Text style={[styles.decisionStatusText, { color }]}>
        {label}
      </Text>
    </View>
  );
}

function formatRequestDate(value?: string | null) {
  if (!value) return "";

  const date = new Date(`${value}T00:00:00Z`);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  });
}

function MentorNote({
  status,
  note
}: {
  status: string;
  note?: string | null;
}) {
  const isRejected = status === "rejected";
  const isApproved = status === "approved";
  const isPending = status === "pending";

  if (!note && !isPending) return null;

  const color = isRejected
    ? COLORS.danger
    : isApproved
      ? COLORS.success
      : isPending
        ? COLORS.warning
        : COLORS.slate;

  const title = isRejected
    ? "Alasan penolakan"
    : isApproved
      ? "Catatan persetujuan"
      : isPending
        ? "Menunggu keputusan mentor"
        : "Catatan mentor";

  const path = isRejected
    ? "M12 7v6M12 16h.01"
    : isApproved
      ? "M8 12l3 3 5-6"
      : isPending
        ? "M12 7v5l3 2"
        : "M12 11v6M12 7h.01";

  return (
    <View
      style={[
        styles.mentorNote,
        isPending && styles.mentorNotePending
      ]}
    >
      <Svg width={18} height={18} viewBox="0 0 24 24">
        <Circle
          cx={12}
          cy={12}
          r={9}
          fill="none"
          stroke={color}
          strokeWidth={1.7}
        />
        <Path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>

      <View style={styles.mentorNoteContent}>
        <Text style={[styles.mentorNoteTitle, { color }]}>
          {title}
        </Text>

        <Text style={styles.mentorNoteBody}>
          {note || "Pengajuan sedang ditinjau oleh mentor. Pantau hasilnya di menu Koreksi."}
        </Text>
      </View>
    </View>
  );
}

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
          Ajukan perubahan jam presensi, izin, atau sakit.
          Pantau keputusan mentor di sini.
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

        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionAccent} />
            <Text style={styles.sectionTitle}>
              Koreksi presensi ({requests.length})
            </Text>
          </View>
        {requests.length === 0 ? (
          <Text style={styles.empty}>Belum ada pengajuan koreksi.</Text>
        ) : (
          requests.map((r) => {
            const badge = getDecisionBadge(r.status);
            return (
              <View key={r.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <RequestIcon type={r.request_type} />

                  <View style={styles.requestContent}>
                    <Text style={styles.cardTitle}>
                      Presensi {r.request_type === "in" ? "masuk" : "pulang"}
                    </Text>

                    <Text style={styles.cardSub}>
                      {formatRequestDate(r.attendance_day?.work_date_wib)}
                    </Text>

                    <Text style={styles.requestTime}>
                      Usulan {formatUtcToWibTime(r.proposed_time_utc)} WIB
                    </Text>
                  </View>

                  <DecisionStatus
                    status={r.status}
                    label={badge.label}
                    color={badge.fg}
                  />
                </View>

                <Text style={[styles.cardBody, styles.requestBody]}>
                  {r.reason_note}
                </Text>
                <MentorNote
                  status={r.status}
                  note={r.decision_reason}
                />
                {r.status === "rejected" && canCreate && (
                  <TouchableOpacity
                    style={styles.retryButton}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    onPress={() =>
                      navigation.navigate("CorrectionForm", {
                        prefillDate: r.attendance_day?.work_date_wib,
                        prefillType: r.request_type,
                        parentRequestId: r.id
                      })
                    }
                  >
                    <Text style={styles.retryButtonText}>
                      Ajukan ulang
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })
        )}
        </View>

        <View style={[styles.sectionCard, { marginTop: 24 }]}>
          <View style={styles.sectionHeader}>
          <View style={styles.sectionAccent} />
          <Text style={styles.sectionTitle}>
            Pengajuan izin & sakit ({leaves.length})
          </Text>
        </View>
        {leaves.length === 0 ? (
          <Text style={styles.empty}>Belum ada pengajuan izin atau sakit.</Text>
        ) : (
          leaves.map((l) => {
            const badge = getDecisionBadge(l.status);
            return (
              <View key={l.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <RequestIcon type={l.leave_type} />

                  <View style={styles.requestContent}>
                    <Text style={styles.cardTitle}>
                      {l.leave_type === "sakit" ? "Sakit" : "Izin"}
                    </Text>

                    <Text style={styles.cardSub}>
                      {l.start_date === l.end_date
                        ? formatRequestDate(l.start_date)
                        : `${formatRequestDate(l.start_date)} s.d. ${formatRequestDate(l.end_date)}`}
                    </Text>
                  </View>

                  <DecisionStatus
                    status={l.status}
                    label={badge.label}
                    color={badge.fg}
                  />
                </View>

                <Text style={[styles.cardBody, styles.requestBody]}>
                  {l.reason}
                </Text>
                <MentorNote
                  status={l.status}
                  note={l.decision_reason}
                />
              </View>
            );
          })
        )}
        </View>
      </ScrollView>

      {canCreate && (
        <View style={styles.bottomAction}>
          <PrimaryButton
            title="+ Buat pengajuan"
            onPress={() => setChooserOpen(true)}
          />
        </View>
      )}


      {/* Modal Pilihan Jenis Pengajuan (MT022 39) */}
      <Modal
        visible={chooserOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setChooserOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setChooserOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Tutup pilihan pengajuan"
          />

          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />

            <Text style={styles.modalTitle}>
              Apa yang Anda perlukan?
            </Text>

            <Text style={styles.modalSub}>
              Pilih jenis pengajuan yang sesuai dengan kebutuhan Anda.
            </Text>

            <TouchableOpacity
              style={styles.optionCard}
              activeOpacity={0.8}
              accessibilityRole="button"
              onPress={() => {
                setChooserOpen(false);
                navigation.navigate("CorrectionForm", {
                  prefillDate: meToday?.todayWib
                });
              }}
            >
              <View style={styles.optionIcon}>
                <Svg width={22} height={22} viewBox="0 0 24 24">
                  <Circle
                    cx={12}
                    cy={12}
                    r={9}
                    fill="none"
                    stroke={COLORS.slate}
                    strokeWidth={1.7}
                  />
                  <Path
                    d="M12 7v5l3 2"
                    fill="none"
                    stroke={COLORS.slate}
                    strokeWidth={1.7}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>

              <View style={styles.optionContent}>
                <Text style={styles.optionTitle}>
                  Koreksi presensi
                </Text>
                <Text style={styles.optionSub}>
                  Lupa pulang, gangguan GPS, atau koneksi putus.
                </Text>
              </View>

              <Svg width={18} height={18} viewBox="0 0 24 24">
                <Path
                  d="M9 6l6 6-6 6"
                  fill="none"
                  stroke={COLORS.slate}
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionCard}
              activeOpacity={0.8}
              accessibilityRole="button"
              onPress={() => {
                setChooserOpen(false);
                navigation.navigate("LeaveForm");
              }}
            >
              <View style={styles.optionIcon}>
                <Svg width={22} height={22} viewBox="0 0 24 24">
                  <Path
                    d="M13 3H5v18h14V9l-6-6M13 3v6h6M8 14h8M12 10v8"
                    fill="none"
                    stroke={COLORS.slate}
                    strokeWidth={1.7}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>

              <View style={styles.optionContent}>
                <Text style={styles.optionTitle}>
                  Izin atau sakit
                </Text>
                <Text style={styles.optionSub}>
                  Pengajuan bebas lokasi GPS dengan lampiran bukti.
                </Text>
              </View>

              <Svg width={18} height={18} viewBox="0 0 24 24">
                <Path
                  d="M9 6l6 6-6 6"
                  fill="none"
                  stroke={COLORS.slate}
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>

            <View style={styles.modalNotice}>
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

              <View style={styles.modalNoticeContent}>
                <Text style={styles.modalNoticeTitle}>
                  Batas pengajuan koreksi
                </Text>
                <Text style={styles.modalNoticeBody}>
                  Maksimal 3 hari kerja, pukul 23.59 WIB.
                </Text>
              </View>
            </View>

            <OutlineButton
              title="Batal"
              onPress={() => setChooserOpen(false)}
              style={{ marginTop: 16 }}
            />
          </View>
        </View>
      </Modal>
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
  paddingTop: 20,
  paddingBottom: 24
},
title: {
  fontSize: 28,
  fontWeight: "700",
  color: COLORS.navy
},
subtitle: {
  fontSize: 13,
  color: COLORS.textSecondary,
  lineHeight: 20,
  marginTop: 6,
  marginBottom: 28
},

  bottomAction: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: COLORS.white
  },
  sectionCard: {
  backgroundColor: COLORS.white,
  borderWidth: 1,
  borderColor: COLORS.border,
  borderRadius: 12,
  overflow: "hidden"
},

sectionHeader: {
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
  paddingHorizontal: 14,
  paddingVertical: 14,
  borderBottomWidth: 1,
  borderBottomColor: COLORS.border
},

sectionAccent: {
  width: 4,
  height: 18,
  borderRadius: 2,
  backgroundColor: COLORS.navy
},

sectionTitle: {
  flex: 1,
  fontSize: 15,
  fontWeight: "600",
  color: COLORS.navy
},
empty: {
  fontSize: 13,
  color: COLORS.textSecondary,
  lineHeight: 20,
  textAlign: "center",
  backgroundColor: COLORS.surface,
  borderRadius: 8,
  paddingHorizontal: 16,
  paddingVertical: 24,
  margin: 14
},
  card: {
  backgroundColor: COLORS.white,
  padding: 14
},
cardTop: {
  flexDirection: "row",
  alignItems: "flex-start",
  gap: 10
},
requestIconBox: {
  width: 36,
  height: 36,
  borderRadius: 8,
  backgroundColor: COLORS.surface,
  alignItems: "center",
  justifyContent: "center"
},
requestContent: {
  flex: 1,
  minWidth: 0
},
requestTime: {
  fontSize: 12,
  color: COLORS.textSecondary,
  lineHeight: 18,
  marginTop: 2
},
requestBody: {
  marginLeft: 46
},
decisionStatus: {
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: 4,
  maxWidth: "35%",
  marginTop: 3
},
decisionStatusText: {
  fontSize: 11,
  fontWeight: "500",
  flexShrink: 1,
  textAlign: "right"
},
  cardTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy
  },
  cardSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 4,
    lineHeight: 18
  },
  cardBody: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 10,
    lineHeight: 20
  },
mentorNote: {
  flexDirection: "row",
  alignItems: "flex-start",
  gap: 10,
  backgroundColor: COLORS.white,
  borderWidth: 1,
  borderColor: COLORS.border,
  borderRadius: 10,
  padding: 12,
  marginTop: 12
},
mentorNotePending: {
  backgroundColor: "rgba(189, 167, 74, 0.05)",
  borderColor: "rgba(189, 167, 74, 0.18)"
},
mentorNoteContent: {
  flex: 1,
  minWidth: 0
},
mentorNoteTitle: {
  fontSize: 12,
  fontWeight: "600",
  marginBottom: 4
},
mentorNoteBody: {
  fontSize: 12,
  lineHeight: 18,
  color: COLORS.textSecondary
},
retryButton: {
  minHeight: 44,
  borderWidth: 1,
  borderColor: COLORS.border,
  borderRadius: 22,
  backgroundColor: COLORS.white,
  alignItems: "center",
  justifyContent: "center",
  marginTop: 12
},
retryButtonText: {
  color: COLORS.navy,
  fontSize: 13,
  fontWeight: "600"
},

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(25, 38, 90, 0.35)",
    justifyContent: "flex-end"
  },
  modalSheet: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 30
  },
  modalHandle: {
    width: 34,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    alignSelf: "center",
    marginBottom: 20
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: COLORS.navy,
    marginBottom: 6
  },
  modalSub: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 20,
    marginBottom: 20
  },
  optionCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    backgroundColor: COLORS.white
  },
  optionIcon: {
    width: 42,
    height: 42,
    borderRadius: 8,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center"
  },
  optionContent: {
    flex: 1,
    minWidth: 0
  },
  optionTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy
  },
  optionSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginTop: 4
  },
  modalNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "rgba(189, 167, 74, 0.04)",
    borderWidth: 1,
    borderColor: "rgba(189, 167, 74, 0.15)",
    borderRadius: 10,
    padding: 12,
    marginTop: 4
  },
  modalNoticeContent: {
    flex: 1,
    minWidth: 0
  },
  modalNoticeTitle: {
    fontSize: 12,
    fontWeight: "600",
    color: COLORS.warning,
    marginBottom: 4
  },
  modalNoticeBody: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary
  }
});