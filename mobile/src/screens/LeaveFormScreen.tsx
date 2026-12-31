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
import Svg, { Path } from "react-native-svg";
import * as DocumentPicker from "expo-document-picker";
import { useNavigation } from "@react-navigation/native";
import { useAuth } from "@/context/AuthContext";
import { mobileApiFetch } from "@/lib/api";
import { COLORS } from "@/theme/tokens";
import { InfoBanner, PrimaryButton } from "@/components/UiPrimitives";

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
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.backButton}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              onPress={() => navigation.goBack()}
            >
              <Svg
                width={24}
                height={24}
                viewBox="0 0 24 24"
                fill="none"
              >
                <Path
                  d="M15 18L9 12L15 6"
                  stroke={COLORS.navy}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </TouchableOpacity>

            <Text style={styles.headerTitle}>
              Izin atau sakit
            </Text>
          </View>

          <Text style={styles.subtitle}>
            Ajukan izin ketidakhadiran dengan melengkapi
            informasi dan lampiran pendukung.
          </Text>

          <View style={styles.infoNotice}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
              <Path
                d="M12 11V16M12 7.5V8M22 12A10 10 0 1 1 2 12A10 10 0 0 1 22 12Z"
                stroke={COLORS.slate}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>

            <View style={styles.noticeContent}>
              <Text style={styles.noticeTitle}>
                Pengajuan bebas lokasi
              </Text>
              <Text style={styles.noticeText}>
                Tidak perlu berada di lokasi kantor untuk
                mengajukan izin atau sakit.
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
                Informasi pengajuan
              </Text>
            </View>

            <View style={styles.sectionBody}>
              <Text style={styles.label}>Jenis pengajuan</Text>

              <View style={styles.segmentRow}>
                {(["izin", "sakit"] as const).map((t) => (
                  <TouchableOpacity
                    key={t}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: leaveType === t }}
                    onPress={() => setLeaveType(t)}
                    style={[
                      styles.segmentBtn,
                      leaveType === t && styles.segmentBtnActive
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        leaveType === t && styles.segmentTextActive
                      ]}
                    >
                      {t === "izin" ? "Izin" : "Sakit"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>
                Tanggal mulai (YYYY-MM-DD)
              </Text>

              <View style={styles.inputWithIcon}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M7 3V7M17 3V7M3 10H21M5 5H19A2 2 0 0 1 21 7V20A1 1 0 0 1 20 21H4A1 1 0 0 1 3 20V7A2 2 0 0 1 5 5Z"
                    stroke={COLORS.slate}
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>

                <TextInput
                  style={styles.iconInput}
                  value={startDate}
                  onChangeText={setStartDate}
                  placeholder="YYYY-MM-DD"
                  accessibilityLabel="Tanggal mulai"
                />
              </View>

              <Text style={styles.label}>
                Tanggal selesai (YYYY-MM-DD)
              </Text>

              <View style={[styles.inputWithIcon, { marginBottom: 0 }]}>
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M7 3V7M17 3V7M3 10H21M5 5H19A2 2 0 0 1 21 7V20A1 1 0 0 1 20 21H4A1 1 0 0 1 3 20V7A2 2 0 0 1 5 5Z"
                    stroke={COLORS.slate}
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>

                <TextInput
                  style={styles.iconInput}
                  value={endDate}
                  onChangeText={setEndDate}
                  placeholder="YYYY-MM-DD"
                  accessibilityLabel="Tanggal selesai"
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

  <View style={styles.sectionBody}>
    <Text style={styles.label}>
      Alasan ketidakhadiran{" "}
      <Text style={styles.required}>*</Text>
    </Text>

    <TextInput
      style={styles.textArea}
      multiline
      textAlignVertical="top"
      placeholder="Jelaskan alasan ketidakhadiran Anda..."
      value={reason}
      onChangeText={setReason}
      accessibilityLabel="Alasan ketidakhadiran"
    />

    <Text style={styles.helperText}>
      Berikan keterangan yang jelas agar mentor
      dapat meninjau pengajuan Anda.
    </Text>
  </View>
</View>

          <View style={styles.sectionCard}>
  <View style={styles.sectionHeader}>
    <View style={styles.sectionAccent} />
    <Text style={styles.sectionTitle}>
      Lampiran bukti{" "}
      <Text style={styles.required}>*</Text>
    </Text>
  </View>

  <View style={styles.sectionBody}>
    <Text style={styles.attachmentDescription}>
      Lampirkan surat keterangan atau foto
      pendukung pengajuan Anda.
    </Text>

    <TouchableOpacity
      style={[
        styles.attachmentButton,
        attachment && styles.attachmentButtonSelected
      ]}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={
        attachment ? "Ganti lampiran" : "Pilih lampiran"
      }
      onPress={pickAttachment}
    >
      <View
        style={[
          styles.attachmentIcon,
          attachment && styles.attachmentIconSelected
        ]}
      >
        <Svg
          width={24}
          height={24}
          viewBox="0 0 24 24"
          fill="none"
        >
          <Path
            d="M6 3H14L20 9V21H6V3ZM14 3V9H20"
            stroke={attachment ? COLORS.success : COLORS.slate}
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <Path
            d={
              attachment
                ? "M9 15L11 17L16 12"
                : "M13 11V18M10 14L13 11L16 14"
            }
            stroke={attachment ? COLORS.success : COLORS.slate}
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </View>

      <View style={styles.attachmentContent}>
        <Text
          style={styles.attachmentTitle}
          numberOfLines={2}
        >
          {attachment ? attachment.name : "Pilih lampiran"}
        </Text>

        <Text style={styles.attachmentSubtitle}>
          {attachment
            ? "Berkas telah dipilih"
            : "Surat keterangan atau foto"}
        </Text>
      </View>

      {attachment ? (
        <Text style={styles.changeAttachment}>
          Ganti
        </Text>
      ) : (
        <Svg
          width={18}
          height={18}
          viewBox="0 0 24 24"
          fill="none"
        >
          <Path
            d="M9 6L15 12L9 18"
            stroke={COLORS.slate}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      )}
    </TouchableOpacity>

    <View style={styles.attachmentHint}>
      <Svg
        width={16}
        height={16}
        viewBox="0 0 24 24"
        fill="none"
      >
        <Path
          d="M12 11V16M12 7.5V8M22 12A10 10 0 1 1 2 12A10 10 0 0 1 22 12Z"
          stroke={COLORS.slate}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      </Svg>

      <Text style={styles.attachmentHintText}>
        JPEG atau PDF · Maksimal 2 MB
      </Text>
    </View>
  </View>
</View>

          <PrimaryButton title="Kirim ke mentor" onPress={submitLeave} loading={submitting} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.white },
  scroll: { padding: 20, paddingBottom: 36 },
  infoNotice: {
  flexDirection: "row",
  alignItems: "flex-start",
  gap: 12,
  backgroundColor: COLORS.highlight,
  borderRadius: 12,
  padding: 14,
  marginBottom: 20
},
noticeContent: {
  flex: 1
},
noticeTitle: {
  fontSize: 13,
  fontWeight: "700",
  color: COLORS.slate,
  marginBottom: 4
},
noticeText: {
  fontSize: 13,
  lineHeight: 20,
  color: COLORS.textSecondary
},
sectionCard: {
  backgroundColor: COLORS.white,
  borderWidth: 1,
  borderColor: COLORS.border,
  borderRadius: 14,
  marginBottom: 20,
  overflow: "hidden"
},
sectionHeader: {
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
  padding: 14,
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
  fontSize: 16,
  fontWeight: "700",
  color: COLORS.navy
},
sectionBody: {
  padding: 14
},
inputWithIcon: {
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  minHeight: 48,
  paddingHorizontal: 14,
  borderWidth: 1,
  borderColor: COLORS.border,
  borderRadius: 12,
  backgroundColor: COLORS.surface,
  marginBottom: 16
},
iconInput: {
  flex: 1,
  minHeight: 46,
  paddingVertical: 10,
  fontSize: 14.5,
  color: COLORS.textPrimary
},
  doneWrap: { flex: 1, padding: 24, justifyContent: "center" },
  header: {
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  paddingBottom: 16,
  marginBottom: 16,
  borderBottomWidth: 1,
  borderBottomColor: COLORS.border
},
backButton: {
  width: 32,
  height: 44,
  justifyContent: "center",
  alignItems: "flex-start"
},
headerTitle: {
  flex: 1,
  fontSize: 20,
  fontWeight: "700",
  color: COLORS.navy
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
  required: {
  color: COLORS.danger
},
helperText: {
  fontSize: 12.5,
  lineHeight: 19,
  color: COLORS.textSecondary
},
attachmentDescription: {
  fontSize: 13,
  lineHeight: 20,
  color: COLORS.textSecondary,
  marginBottom: 14
},
attachmentButton: {
  flexDirection: "row",
  alignItems: "center",
  gap: 12,
  borderWidth: 1,
  borderColor: COLORS.border,
  borderRadius: 12,
  padding: 12,
  backgroundColor: COLORS.white
},
attachmentButtonSelected: {
  backgroundColor: COLORS.surface
},
attachmentIcon: {
  width: 44,
  height: 44,
  borderRadius: 10,
  backgroundColor: COLORS.surface,
  justifyContent: "center",
  alignItems: "center"
},
attachmentIconSelected: {
  backgroundColor: COLORS.successBg
},
attachmentContent: {
  flex: 1,
  minWidth: 0
},
attachmentTitle: {
  fontSize: 14,
  fontWeight: "700",
  color: COLORS.navy
},
attachmentSubtitle: {
  fontSize: 12,
  lineHeight: 18,
  color: COLORS.textSecondary,
  marginTop: 4
},
changeAttachment: {
  fontSize: 13,
  fontWeight: "600",
  color: COLORS.teal
},
attachmentHint: {
  flexDirection: "row",
  alignItems: "center",
  gap: 7,
  marginTop: 12
},
attachmentHintText: {
  flex: 1,
  fontSize: 12,
  lineHeight: 18,
  color: COLORS.textSecondary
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
    marginBottom: 10
  }
});
