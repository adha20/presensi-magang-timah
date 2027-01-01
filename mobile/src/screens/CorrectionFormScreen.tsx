import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path, Circle, Rect, Line } from "react-native-svg";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import { useAuth } from "@/context/AuthContext";
import { mobileApiFetch } from "@/lib/api";
import type { RootStackParamList } from "@/navigation/types";
import { COLORS } from "@/theme/tokens";
import { InfoBanner, PrimaryButton } from "@/components/UiPrimitives";

const REASON_OPTIONS = [
  { key: "gps_inaccurate", label: "GPS kurang akurat" },
  { key: "face_verification", label: "Kendala verifikasi wajah" },
  { key: "forgot_checkout", label: "Lupa presensi pulang" },
  { key: "network_error", label: "Jaringan terputus" },
  { key: "field_assignment_change", label: "Perpindahan lokasi" },
  { key: "camera_unavailable", label: "Kendala kamera" }
];

export function CorrectionFormScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, "CorrectionForm">>();
  const { meToday } = useAuth();

  const [type, setType] = useState<"in" | "out">(route.params?.prefillType ?? "in");
  const [date, setDate] = useState(route.params?.prefillDate ?? meToday?.todayWib ?? "");
  const [proposedTime, setProposedTime] = useState(type === "in" ? "08:00" : "16:30");
  const [reasonCategory, setReasonCategory] = useState(
    route.params?.prefillReasonCategory ?? "gps_inaccurate"
  );
  const [reasonNote, setReasonNote] = useState(route.params?.prefillNote ?? "");
  const [journalSummary, setJournalSummary] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  async function submitRequest() {
    setErrMsg(null);
    if (!date.trim() || !proposedTime.trim() || !reasonNote.trim()) {
      setErrMsg("Tanggal, jam usulan WIB, dan alasan koreksi wajib diisi.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await mobileApiFetch<{ deadlineWib: string }>("/api/v1/requests", {
        method: "POST",
        body: {
          type,
          date: date.trim(),
          proposedTime: proposedTime.trim(),
          reasonCategory,
          reasonNote: reasonNote.trim(),
          parentRequestId: route.params?.parentRequestId ?? null,
          journal:
            type === "out" && journalSummary.trim()
              ? { progressSummary: journalSummary.trim() }
              : undefined
        }
      });
      setDoneMsg(`Pengajuan koreksi masuk antrean Mentor (tenggat tanggal tsb: ${res.deadlineWib}).`);
    } catch (err) {
      setErrMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  if (doneMsg) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.doneWrap}>
          <Text style={styles.title}>Koreksi sudah dikirim</Text>
          <Text style={styles.subtitle}>{doneMsg}</Text>
          <PrimaryButton title="Kembali" onPress={() => navigation.goBack()} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">

          <View style={styles.header}>
            <TouchableOpacity
              style={styles.backButton}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              onPress={() => navigation.goBack()}
            >
              <Svg width={24} height={24} viewBox="0 0 24 24">
                <Path
                  d="M15 18l-6-6 6-6"
                  fill="none"
                  stroke={COLORS.navy}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>

            <Text style={styles.headerTitle}>
              {route.params?.parentRequestId
                ? "Ajukan ulang koreksi"
                : "Koreksi presensi"}
            </Text>
          </View>

          <Text style={styles.formDescription}>
            Ajukan perubahan tanggal dan jam presensi untuk ditinjau mentor.
          </Text>


          <View style={styles.deadlineBanner}>
            <Svg width={20} height={20} viewBox="0 0 24 24">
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

            <View style={styles.deadlineContent}>
              <Text style={styles.deadlineTitle}>
                Batas pengajuan koreksi
              </Text>
              <Text style={styles.deadlineText}>
                Maksimal 3 hari kerja setelah tanggal kerja, pukul 23.59 WIB.
              </Text>
            </View>
          </View>

          {errMsg && (
            <View style={{ marginBottom: 14 }}>
              <InfoBanner tone="danger" body={errMsg} />
            </View>
          )}


          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionAccent} />
              <Text style={styles.sectionTitle}>
                Informasi presensi
              </Text>
            </View>

            <View style={styles.sectionContent}>
              <Text style={styles.label}>Jenis presensi</Text>

              <View style={styles.segmentRow}>
                {(["in", "out"] as const).map((t) => (
                  <TouchableOpacity
                    key={t}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: type === t }}
                    onPress={() => {
                      setType(t);
                      setProposedTime(t === "in" ? "08:00" : "16:30");
                    }}
                    style={[
                      styles.segmentBtn,
                      type === t && styles.segmentBtnActive
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        type === t && styles.segmentTextActive
                      ]}
                    >
                      {t === "in" ? "Presensi masuk" : "Presensi pulang"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>
                Tanggal kerja (YYYY-MM-DD)
              </Text>

              <View style={styles.inputWithIcon}>
                <Svg width={20} height={20} viewBox="0 0 24 24">
                  <Rect
                    x={3}
                    y={5}
                    width={18}
                    height={16}
                    rx={2}
                    fill="none"
                    stroke={COLORS.slate}
                    strokeWidth={1.7}
                  />
                  <Path
                    d="M16 3v4M8 3v4M3 10h18"
                    fill="none"
                    stroke={COLORS.slate}
                    strokeWidth={1.7}
                    strokeLinecap="round"
                  />
                </Svg>

                <TextInput
                  style={styles.iconInputText}
                  value={date}
                  onChangeText={setDate}
                  placeholder="2026-12-28"
                  accessibilityLabel="Tanggal kerja"
                />
              </View>

              <Text style={styles.label}>
                Usulan jam WIB (HH:MM)
              </Text>

              <View style={[styles.inputWithIcon, { marginBottom: 0 }]}>
                <Svg width={20} height={20} viewBox="0 0 24 24">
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

                <TextInput
                  style={styles.iconInputText}
                  value={proposedTime}
                  onChangeText={setProposedTime}
                  placeholder="08:00"
                  accessibilityLabel="Usulan jam WIB"
                />
              </View>
            </View>
          </View>


          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionAccent} />
              <Text style={styles.sectionTitle}>
                Alasan pengajuan
              </Text>
            </View>

            <View style={styles.sectionContent}>
              <Text style={styles.label}>
                Kategori alasan
              </Text>

              <View style={styles.chipWrap}>
                {REASON_OPTIONS.map((opt) => (
                  <TouchableOpacity
                    key={opt.key}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: reasonCategory === opt.key
                    }}
                    onPress={() => setReasonCategory(opt.key)}
                    style={[
                      styles.chip,
                      reasonCategory === opt.key && styles.chipActive
                    ]}
                  >
                    {reasonCategory === opt.key && (
                      <Svg width={14} height={14} viewBox="0 0 24 24">
                        <Path
                          d="M5 12l4 4L19 6"
                          fill="none"
                          stroke={COLORS.navy}
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </Svg>
                    )}

                    <Text
                      style={[
                        styles.chipText,
                        reasonCategory === opt.key && styles.chipTextActive
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.formDivider} />

              <Text style={styles.label}>
                Alasan koreksi
                <Text style={styles.requiredMark}> *</Text>
              </Text>

              <TextInput
                style={[styles.textArea, { marginBottom: 8 }]}
                multiline
                textAlignVertical="top"
                placeholder="Jelaskan kendala presensi secara jujur dan jelas..."
                value={reasonNote}
                onChangeText={setReasonNote}
              />

              <Text style={styles.fieldHint}>
                Jelaskan kendala yang terjadi agar mentor dapat
                meninjau pengajuan Anda.
              </Text>
            </View>
          </View>


          {type === "out" && (
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionAccent} />
                <Text style={styles.sectionTitle}>
                  Jurnal harian
                </Text>
              </View>

              <View style={styles.sectionContent}>
                <View style={styles.journalInfo}>
                  <Svg width={20} height={20} viewBox="0 0 24 24">
                    <Circle
                      cx={12}
                      cy={12}
                      r={9}
                      fill="none"
                      stroke={COLORS.slate}
                      strokeWidth={1.7}
                    />
                    <Path
                      d="M12 11v5M12 7v1"
                      fill="none"
                      stroke={COLORS.slate}
                      strokeWidth={1.7}
                      strokeLinecap="round"
                    />
                  </Svg>

                  <Text style={styles.journalInfoText}>
                    Untuk koreksi presensi pulang, jurnal harian
                    tanggal tersebut wajib sudah tersimpan atau
                    diisi langsung di bawah.
                  </Text>
                </View>

                <Text style={styles.label}>
                  Ringkasan jurnal
                </Text>

                <Text style={styles.journalHint}>
                  Isi apabila belum mengisi jurnal harian.
                </Text>

                <TextInput
                  style={[styles.textArea, { marginBottom: 0 }]}
                  multiline
                  textAlignVertical="top"
                  placeholder="Ringkasan pekerjaan pada tanggal tersebut..."
                  value={journalSummary}
                  onChangeText={setJournalSummary}
                />
              </View>
            </View>
          )}

          <PrimaryButton title="Kirim ke mentor" onPress={submitRequest} loading={submitting} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({


  formDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginBottom: 16
  },
  requiredMark: {
    color: COLORS.danger
  },
  fieldHint: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary
  },
  journalInfo: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: COLORS.highlight,
    borderRadius: 10,
    padding: 12,
    marginBottom: 16
  },
  journalInfoText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 19,
    color: COLORS.slate
  },
  journalHint: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
    marginBottom: 10
  },

  deadlineBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "#BDA74A0D",
    borderWidth: 1,
    borderColor: "#BDA74A26",
    borderRadius: 10,
    padding: 12,
    marginBottom: 20
  },
  deadlineContent: {
    flex: 1
  },
  deadlineTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.warning,
    marginBottom: 4
  },
  deadlineText: {
    fontSize: 12.5,
    lineHeight: 19,
    color: COLORS.textSecondary
  },
  sectionCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    overflow: "hidden",
    marginBottom: 20
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 15,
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
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.navy
  },
  sectionContent: {
    padding: 14
  },
  inputWithIcon: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 46,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    marginBottom: 14
  },
  iconInputText: {
    flex: 1,
    minHeight: 46,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary
  },
  safe: { flex: 1, backgroundColor: COLORS.white },
  scroll: { padding: 20, paddingBottom: 36 },
  doneWrap: { flex: 1, padding: 24, justifyContent: "center" },

  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    marginBottom: 16
  },
  backButton: {
    width: 32,
    minHeight: 44,
    alignItems: "flex-start",
    justifyContent: "center"
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.navy
  },
  formDescription: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textSecondary,
    marginBottom: 20
  },
  title: { fontSize: 22, fontWeight: "700", color: COLORS.textPrimary, marginBottom: 6 },
  subtitle: { fontSize: 13.5, color: COLORS.textSecondary, lineHeight: 20, marginBottom: 18 },
  label: { fontSize: 13, fontWeight: "600", color: COLORS.textPrimary, marginBottom: 6 },
  segmentRow: { flexDirection: "row", gap: 10, marginBottom: 14 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center"
  },
  segmentBtnActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  segmentText: { fontSize: 13.5, fontWeight: "600", color: COLORS.textSecondary },
  segmentTextActive: { color: COLORS.white },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 14.5,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surface,
    marginBottom: 14
  },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white
  },
  chipActive: { backgroundColor: COLORS.highlight, borderColor: COLORS.navy },
  chipText: { fontSize: 12.5, color: COLORS.textSecondary },
  chipTextActive: { fontWeight: "700", color: COLORS.navy },
  textArea: {
    minHeight: 90,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surface,
    marginBottom: 16
  }
});
