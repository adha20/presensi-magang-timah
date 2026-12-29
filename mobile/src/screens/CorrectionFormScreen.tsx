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
import { useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import { useAuth } from "@/context/AuthContext";
import { mobileApiFetch } from "@/lib/api";
import type { RootStackParamList } from "@/navigation/types";
import { COLORS } from "@/theme/tokens";
import { InfoBanner, PrimaryButton } from "@/components/UiPrimitives";

const REASON_OPTIONS = [
  { key: "gps_inaccurate", label: "GPS kurang akurat" },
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
  const [reasonCategory, setReasonCategory] = useState("gps_inaccurate");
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
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={styles.backText}>← Kembali</Text>
          </TouchableOpacity>

          <Text style={styles.title}>
            {route.params?.parentRequestId ? "Ajukan ulang koreksi" : "Ajukan koreksi"}
          </Text>
          <Text style={styles.subtitle}>
            Batas pengajuan maksimal 3 hari kerja setelah tanggal kerja pukul 23.59 WIB.
          </Text>

          {errMsg && (
            <View style={{ marginBottom: 14 }}>
              <InfoBanner tone="danger" body={errMsg} />
            </View>
          )}

          <Text style={styles.label}>Jenis presensi</Text>
          <View style={styles.segmentRow}>
            {(["in", "out"] as const).map((t) => (
              <TouchableOpacity
                key={t}
                onPress={() => {
                  setType(t);
                  setProposedTime(t === "in" ? "08:00" : "16:30");
                }}
                style={[styles.segmentBtn, type === t && styles.segmentBtnActive]}
              >
                <Text style={[styles.segmentText, type === t && styles.segmentTextActive]}>
                  {t === "in" ? "Presensi masuk" : "Presensi pulang"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Tanggal kerja (YYYY-MM-DD)</Text>
          <TextInput
            style={styles.input}
            value={date}
            onChangeText={setDate}
            placeholder="2026-12-28"
          />

          <Text style={styles.label}>Usulan jam WIB (HH:MM)</Text>
          <TextInput
            style={styles.input}
            value={proposedTime}
            onChangeText={setProposedTime}
            placeholder="08:00"
          />

          <Text style={styles.label}>Kategori alasan</Text>
          <View style={styles.chipWrap}>
            {REASON_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.key}
                onPress={() => setReasonCategory(opt.key)}
                style={[styles.chip, reasonCategory === opt.key && styles.chipActive]}
              >
                <Text style={[styles.chipText, reasonCategory === opt.key && styles.chipTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Alasan koreksi *</Text>
          <TextInput
            style={styles.textArea}
            multiline
            textAlignVertical="top"
            placeholder="Jelaskan kendala presensi secara jujur dan jelas..."
            value={reasonNote}
            onChangeText={setReasonNote}
          />

          {type === "out" && (
            <>
              <View style={{ marginBottom: 10 }}>
                <InfoBanner
                  tone="info"
                  body="Untuk koreksi presensi pulang, jurnal harian tanggal tersebut wajib sudah tersimpan atau diisi langsung di bawah."
                />
              </View>
              <Text style={styles.label}>Ringkasan jurnal (bila belum mengisi jurnal)</Text>
              <TextInput
                style={styles.textArea}
                multiline
                textAlignVertical="top"
                placeholder="Ringkasan pekerjaan pada tanggal tersebut..."
                value={journalSummary}
                onChangeText={setJournalSummary}
              />
            </>
          )}

          <PrimaryButton title="Kirim ke mentor" onPress={submitRequest} loading={submitting} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.white },
  scroll: { padding: 20, paddingBottom: 36 },
  doneWrap: { flex: 1, padding: 24, justifyContent: "center" },
  backText: { fontSize: 14, fontWeight: "600", color: COLORS.navy, marginBottom: 14 },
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
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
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
