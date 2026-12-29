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
import * as DocumentPicker from "expo-document-picker";
import { useNavigation } from "@react-navigation/native";
import { useAuth } from "@/context/AuthContext";
import { mobileApiFetch } from "@/lib/api";
import { COLORS } from "@/theme/tokens";
import { InfoBanner, OutlineButton, PrimaryButton } from "@/components/UiPrimitives";

export function LeaveFormScreen() {
  const navigation = useNavigation();
  const { meToday } = useAuth();

  const [leaveType, setLeaveType] = useState<"izin" | "sakit">("izin");
  const [startDate, setStartDate] = useState(meToday?.todayWib ?? "");
  const [endDate, setEndDate] = useState(meToday?.todayWib ?? "");
  const [reason, setReason] = useState("");
  const [attachment, setAttachment] = useState<{
    uri: string;
    name: string;
    mimeType: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  async function pickAttachment() {
    setErrMsg(null);
    const res = await DocumentPicker.getDocumentAsync({
      type: ["image/jpeg", "application/pdf"],
      copyToCacheDirectory: true
    });
    if (res.canceled || !res.assets[0]) return;
    const file = res.assets[0];
    setAttachment({
      uri: file.uri,
      name: file.name || "lampiran.pdf",
      mimeType: file.mimeType || "application/pdf"
    });
  }

  async function submitLeave() {
    setErrMsg(null);
    if (!startDate.trim() || !endDate.trim() || !reason.trim() || !attachment) {
      setErrMsg("Tanggal, alasan, dan lampiran bukti (JPEG atau PDF <= 2 MB) wajib dilengkapi.");
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("leave_type", leaveType);
      form.append("start_date", startDate.trim());
      form.append("end_date", endDate.trim());
      form.append("reason", reason.trim());
      form.append("attachment", {
        uri: attachment.uri,
        name: attachment.name,
        type: attachment.mimeType
      } as unknown as Blob);

      await mobileApiFetch("/api/v1/leaves", {
        method: "POST",
        body: form
      });
      setDoneMsg(`Pengajuan ${leaveType === "sakit" ? "sakit" : "izin"} berhasil dikirim ke Mentor.`);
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
          <Text style={styles.title}>Pengajuan terkirim</Text>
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

          <Text style={styles.title}>Izin atau sakit</Text>
          <Text style={styles.subtitle}>
            Pengajuan ini tidak memerlukan lokasi GPS di kantor; cukup lampirkan surat pendukung.
          </Text>

          {errMsg && (
            <View style={{ marginBottom: 14 }}>
              <InfoBanner tone="danger" body={errMsg} />
            </View>
          )}

          <Text style={styles.label}>Jenis pengajuan</Text>
          <View style={styles.segmentRow}>
            {(["izin", "sakit"] as const).map((t) => (
              <TouchableOpacity
                key={t}
                onPress={() => setLeaveType(t)}
                style={[styles.segmentBtn, leaveType === t && styles.segmentBtnActive]}
              >
                <Text style={[styles.segmentText, leaveType === t && styles.segmentTextActive]}>
                  {t === "izin" ? "Izin" : "Sakit"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Tanggal mulai (YYYY-MM-DD)</Text>
          <TextInput style={styles.input} value={startDate} onChangeText={setStartDate} />

          <Text style={styles.label}>Tanggal selesai (YYYY-MM-DD)</Text>
          <TextInput style={styles.input} value={endDate} onChangeText={setEndDate} />

          <Text style={styles.label}>Alasan pengajuan *</Text>
          <TextInput
            style={styles.textArea}
            multiline
            textAlignVertical="top"
            placeholder="Contoh: Sakit dan beristirahat sesuai anjuran dokter."
            value={reason}
            onChangeText={setReason}
          />

          <Text style={styles.label}>Lampiran bukti (JPEG atau PDF, maks 2 MB) *</Text>
          <OutlineButton
            title={attachment ? `Berkas dipilih: ${attachment.name}` : "+ Pilih surat keterangan / foto"}
            onPress={pickAttachment}
            style={{ marginBottom: 18 }}
          />

          <PrimaryButton title="Kirim ke mentor" onPress={submitLeave} loading={submitting} />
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
