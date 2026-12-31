import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path, Circle } from "react-native-svg";
import * as DocumentPicker from "expo-document-picker";
import { useNavigation } from "@react-navigation/native";
import { useAuth } from "@/context/AuthContext";
import { mobileApiFetch } from "@/lib/api";
import { COLORS } from "@/theme/tokens";
import { PrimaryButton } from "@/components/UiPrimitives";

const MAX_ATTACHMENT_SIZE = 2 * 1024 * 1024;

const ALLOWED_ATTACHMENT_TYPES = ["image/jpeg", "application/pdf"];

function isValidDate(value: string) {
  const date = value.trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }

  const parsed = new Date(`${date}T00:00:00Z`);

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}

function formatFileSize(size?: number) {
  if (size === undefined) {
    return "Ukuran tidak tersedia";
  }

  if (size < 1024) {
    return `${size} B`;
  }

  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(0)} KB`;
  }

  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}
export function LeaveFormScreen() {
  const navigation = useNavigation();
  const { meToday } = useAuth();

  const [leaveType, setLeaveType] = useState<"izin" | "sakit">("izin");
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [startDate, setStartDate] = useState(meToday?.todayWib ?? "");
  const [endDate, setEndDate] = useState(meToday?.todayWib ?? "");
  const [reason, setReason] = useState("");
  const [attachment, setAttachment] = useState<{
    uri: string;
    name: string;
    mimeType: string;
    size?: number;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const fieldErrors = {
    startDate: !startDate.trim()
      ? "Tanggal mulai wajib diisi."
      : !isValidDate(startDate)
        ? "Gunakan tanggal yang valid (YYYY-MM-DD)."
        : "",

    endDate: !endDate.trim()
      ? "Tanggal selesai wajib diisi."
      : !isValidDate(endDate)
        ? "Gunakan tanggal yang valid (YYYY-MM-DD)."
        : isValidDate(startDate) && endDate.trim() < startDate.trim()
          ? "Tanggal selesai tidak boleh mendahului tanggal mulai."
          : "",

    reason: !reason.trim() ? "Alasan pengajuan wajib diisi." : "",

    attachment: attachmentError
      ? attachmentError
      : !attachment
        ? "Lampiran bukti wajib disertakan."
        : "",
  };

  const hasFieldErrors = Object.values(fieldErrors).some(
    (message) => message !== "",
  );

  const showValidation = submitAttempted && hasFieldErrors;
  const showAttachmentError =
    !!attachmentError || (submitAttempted && !!fieldErrors.attachment);

  async function pickAttachment() {
    if (submitting) return;

    setErrMsg(null);

    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["image/jpeg", "application/pdf"],
        copyToCacheDirectory: true,
      });

      if (res.canceled || !res.assets[0]) return;

      const file = res.assets[0];
      const fileName = file.name.toLowerCase();

      // Menentukan tipe file
      const mimeType =
        file.mimeType?.toLowerCase() ||
        (fileName.endsWith(".pdf")
          ? "application/pdf"
          : /\.(jpg|jpeg)$/.test(fileName)
            ? "image/jpeg"
            : "");

      // Validasi format file
      if (!ALLOWED_ATTACHMENT_TYPES.includes(mimeType)) {
        setAttachmentError(
          "Format lampiran tidak sesuai. Gunakan JPEG atau PDF.",
        );
        return;
      }

      // Validasi ukuran file
      if (file.size !== undefined && file.size > MAX_ATTACHMENT_SIZE) {
        setAttachmentError(
          "Ukuran lampiran melebihi 2 MB. Pilih file yang lebih kecil.",
        );
        return;
      }

      // File memenuhi ketentuan
      setAttachment({
        uri: file.uri,
        name: file.name,
        mimeType,
        size: file.size,
      });

      setAttachmentError(null);
    } catch {
      setAttachmentError("Lampiran tidak dapat dibuka. Silakan coba kembali.");
    }
  }

  async function submitLeave() {
    if (submitting) return;

    setErrMsg(null);
    setSubmitAttempted(true);

    if (hasFieldErrors || !attachment) {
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
        type: attachment.mimeType,
      } as unknown as Blob);

      await mobileApiFetch("/api/v1/leaves", {
        method: "POST",
        body: form,
      });
      setDoneMsg(
        `Pengajuan ${leaveType === "sakit" ? "sakit" : "izin"} berhasil dikirim ke Mentor.`,
      );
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
          <View style={styles.successContent}>
            <View style={styles.successIcon}>
              <Svg width={44} height={44} viewBox="0 0 24 24">
                <Circle
                  cx={12}
                  cy={12}
                  r={10}
                  fill="none"
                  stroke={COLORS.teal}
                  strokeWidth={1.6}
                />

                <Path
                  d="M7 12l3 3 7-7"
                  fill="none"
                  stroke={COLORS.teal}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </View>

            <Text style={styles.successTitle}>Pengajuan terkirim</Text>

            <Text style={styles.successDescription}>{doneMsg}</Text>
          </View>

          <View style={styles.successNotice}>
            <Svg width={22} height={22} viewBox="0 0 24 24">
              <Circle
                cx={12}
                cy={12}
                r={9}
                fill="none"
                stroke={COLORS.success}
                strokeWidth={1.7}
              />

              <Path
                d="M12 11v5M12 7v1"
                fill="none"
                stroke={COLORS.success}
                strokeWidth={1.7}
                strokeLinecap="round"
              />
            </Svg>

            <View style={styles.successNoticeContent}>
              <Text style={styles.successNoticeTitle}>
                Pantau pengajuan Anda
              </Text>

              <Text style={styles.successNoticeText}>
                Anda dapat melihat perkembangan status pengajuan melalui menu
                Koreksi.
              </Text>
            </View>
          </View>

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
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.backButton}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              onPress={() => navigation.goBack()}
            >
              <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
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
              {leaveType === "izin" ? "Pengajuan izin" : "Pengajuan sakit"}
            </Text>

            <View style={styles.headerSpacer} />
          </View>

          {errMsg && (
            <View style={styles.validationBanner}>
              <Svg width={22} height={22} viewBox="0 0 24 24">
                <Circle
                  cx={12}
                  cy={12}
                  r={10}
                  fill="none"
                  stroke={COLORS.danger}
                  strokeWidth={1.7}
                />

                <Path
                  d="M12 8v5M12 16v1"
                  fill="none"
                  stroke={COLORS.danger}
                  strokeWidth={1.7}
                  strokeLinecap="round"
                />
              </Svg>

              <View style={styles.validationContent}>
                <Text style={styles.validationTitle}>
                  Pengajuan belum dapat dikirim
                </Text>

                <Text style={styles.validationBody}>{errMsg}</Text>
              </View>
            </View>
          )}

          {showValidation && (
            <View style={styles.validationBanner}>
              <Svg width={22} height={22} viewBox="0 0 24 24">
                <Path
                  d="M12 8v5M12 16v1M22 12A10 10 0 1 1 2 12A10 10 0 0 1 22 12Z"
                  fill="none"
                  stroke={COLORS.danger}
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>

              <View style={styles.validationContent}>
                <Text style={styles.validationTitle}>
                  Periksa kembali pengajuan
                </Text>

                <Text style={styles.validationBody}>
                  Lengkapi dan perbaiki informasi yang ditandai sebelum mengirim
                  pengajuan.
                </Text>
              </View>
            </View>
          )}

          <View style={styles.sectionCard}>
            <View style={styles.sectionBody}>
              <Text style={styles.label}>Jenis pengajuan</Text>

              <TouchableOpacity
                style={styles.typeSelector}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Jenis pengajuan"
                accessibilityState={{ expanded: typeDropdownOpen }}
                disabled={submitting}
                onPress={() => setTypeDropdownOpen((prev) => !prev)}
              >
                {/* Ikon jenis pengajuan */}
                <Svg width={22} height={22} viewBox="0 0 24 24">
                  <Path
                    d={
                      leaveType === "izin"
                        ? "M6 3H14L20 9V21H6V3ZM14 3V9H20M9 13H17M9 17H15"
                        : "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8ZM3 12h5l2-4 3 8 2-4h6"
                    }
                    fill="none"
                    stroke={COLORS.navy}
                    strokeWidth={1.7}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>

                <Text style={styles.typeSelectorText}>
                  {leaveType === "izin" ? "Izin" : "Sakit"}
                </Text>

                {/* Ikon chevron */}
                <Svg width={18} height={18} viewBox="0 0 24 24">
                  <Path
                    d={typeDropdownOpen ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"}
                    fill="none"
                    stroke={COLORS.slate}
                    strokeWidth={1.7}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </TouchableOpacity>

              {/* Daftar pilihan dropdown */}
              {typeDropdownOpen && (
                <View style={styles.typeDropdown}>
                  {(["izin", "sakit"] as const).map((t, index) => (
                    <TouchableOpacity
                      key={t}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: leaveType === t,
                      }}
                      disabled={submitting}
                      style={[
                        styles.typeOption,
                        index === 0 && styles.typeOptionDivider,
                        leaveType === t && styles.typeOptionActive,
                      ]}
                      onPress={() => {
                        setLeaveType(t);
                        setTypeDropdownOpen(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.typeOptionText,
                          leaveType === t && styles.typeOptionTextActive,
                        ]}
                      >
                        {t === "izin" ? "Izin" : "Sakit"}
                      </Text>

                      {leaveType === t && (
                        <Svg width={18} height={18} viewBox="0 0 24 24">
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
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              <Text style={styles.label}>Tanggal mulai</Text>

              <View
                style={[
                  styles.inputWithIcon,
                  submitAttempted &&
                    !!fieldErrors.startDate &&
                    styles.inputError,
                  submitAttempted &&
                    !!fieldErrors.startDate && { marginBottom: 0 },
                ]}
              >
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
              {submitAttempted && !!fieldErrors.startDate && (
                <Text style={styles.fieldError}>{fieldErrors.startDate}</Text>
              )}

              <Text style={styles.label}>Tanggal selesai</Text>

              <View
                style={[
                  styles.inputWithIcon,
                  { marginBottom: 0 },
                  submitAttempted && !!fieldErrors.endDate && styles.inputError,
                ]}
              >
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
              {submitAttempted && !!fieldErrors.endDate && (
                <Text style={styles.fieldError}>{fieldErrors.endDate}</Text>
              )}
            </View>
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionDivider} />
            <View style={styles.sectionBody}>
              <Text style={styles.label}>
                Alasan <Text style={styles.required}>*</Text>
              </Text>

              <TextInput
                style={[
                  styles.textArea,
                  submitAttempted && !!fieldErrors.reason && styles.inputError,
                  submitAttempted &&
                    !!fieldErrors.reason && { marginBottom: 0 },
                ]}
                multiline
                textAlignVertical="top"
                placeholder={
                  leaveType === "izin"
                    ? "Jelaskan alasan pengajuan izin..."
                    : "Jelaskan kondisi atau alasan sakit..."
                }
                value={reason}
                onChangeText={setReason}
                accessibilityLabel="Alasan ketidakhadiran"
              />
              {submitAttempted && !!fieldErrors.reason && (
                <Text style={styles.fieldError}>{fieldErrors.reason}</Text>
              )}
            </View>
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionBody}>
              <Text style={styles.label}>
                Lampiran bukti <Text style={styles.required}>*</Text>
              </Text>

              <View
                style={[
                  styles.attachmentButton,
                  showAttachmentError && styles.inputError,
                  showAttachmentError && { marginBottom: 0 },
                ]}
              >
                <TouchableOpacity
                  style={styles.attachmentMain}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={
                    attachment ? "Ganti lampiran" : "Pilih lampiran"
                  }
                  onPress={pickAttachment}
                  disabled={submitting}
                >
                  <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                    <Path
                      d={
                        attachment
                          ? "M6 3H14L20 9V21H6V3ZM14 3V9H20M9 13H17M9 17H15"
                          : "M12 16V3M7 8L12 3L17 8M4 15V21H20V15"
                      }
                      stroke={attachment ? COLORS.navy : COLORS.slate}
                      strokeWidth={1.7}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>

                  <View style={styles.attachmentContent}>
                    <Text style={styles.attachmentTitle} numberOfLines={2}>
                      {attachment ? attachment.name : "Pilih lampiran"}
                    </Text>

                    <Text style={styles.attachmentSubtitle}>
                      {attachment
                        ? `${
                            attachment.mimeType === "application/pdf"
                              ? "PDF"
                              : "JPEG"
                          } · ${formatFileSize(attachment.size)}`
                        : "Surat keterangan atau foto"}
                    </Text>
                  </View>

                  {!attachment && (
                    <Svg width={18} height={18} viewBox="0 0 24 24">
                      <Path
                        d="M9 6L15 12L9 18"
                        fill="none"
                        stroke={COLORS.slate}
                        strokeWidth={1.7}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  )}
                </TouchableOpacity>

                {attachment && (
                  <TouchableOpacity
                    style={styles.removeAttachment}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Hapus lampiran"
                    disabled={submitting}
                    onPress={() => {
                      setAttachment(null);
                      setAttachmentError(null);
                    }}
                  >
                    <Svg width={20} height={20} viewBox="0 0 24 24">
                      <Path
                        d="M6 6L18 18M18 6L6 18"
                        fill="none"
                        stroke={COLORS.slate}
                        strokeWidth={1.8}
                        strokeLinecap="round"
                      />
                    </Svg>
                  </TouchableOpacity>
                )}
              </View>

              {showAttachmentError && (
                <Text style={styles.fieldError}>{fieldErrors.attachment}</Text>
              )}

              <View style={styles.attachmentHint}>
                <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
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

          <TouchableOpacity
            style={[
              styles.submitButton,
              submitting && styles.submitButtonDisabled,
            ]}
            activeOpacity={0.8}
            onPress={submitLeave}
            disabled={submitting}
            accessibilityRole="button"
            accessibilityLabel="Kirim ke mentor"
            accessibilityState={{
              disabled: submitting,
              busy: submitting,
            }}
          >
            {submitting ? (
              <ActivityIndicator size="small" color={COLORS.white} />
            ) : (
              <Svg width={20} height={20} viewBox="0 0 24 24">
                <Path
                  d="M22 2L15 22L11 13L2 9L22 2ZM22 2L11 13"
                  fill="none"
                  stroke={COLORS.white}
                  strokeWidth={1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            )}

            <Text style={styles.submitButtonText}>
              {submitting ? "Mengirim..." : "Kirim ke mentor"}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  successContent: {
    alignItems: "center",
    marginBottom: 28,
  },

  successIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: COLORS.successBg,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },

  successTitle: {
    fontSize: 23,
    fontWeight: "700",
    color: COLORS.navy,
    textAlign: "center",
    marginBottom: 12,
  },

  successDescription: {
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.textSecondary,
    textAlign: "center",
  },

  successNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderWidth: 1,
    borderColor: "#B9DFDB",
    borderRadius: 10,
    backgroundColor: COLORS.white,
    padding: 14,
    marginBottom: 28,
  },

  successNoticeContent: {
    flex: 1,
  },

  successNoticeTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.success,
    marginBottom: 4,
  },

  successNoticeText: {
    fontSize: 12.5,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  inputError: {
    borderColor: COLORS.danger,
  },

  fieldError: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.danger,
    marginTop: 6,
    marginBottom: 14,
  },

  validationBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderWidth: 1,
    borderColor: "#E9B8BC",
    borderRadius: 10,
    backgroundColor: COLORS.white,
    padding: 14,
    marginBottom: 20,
  },

  validationContent: {
    flex: 1,
  },

  validationTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.danger,
    marginBottom: 4,
  },

  validationBody: {
    fontSize: 12.5,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  submitButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 52,
    borderRadius: 26,
    backgroundColor: COLORS.navy,
    paddingHorizontal: 20,
  },
  submitButtonText: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.white,
  },
  submitButtonDisabled: {
    opacity: 0.65,
  },
  attachmentButton: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.white,
    paddingHorizontal: 14,
    minHeight: 72,
    marginBottom: 12,
  },
  attachmentMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    minWidth: 0,
  },
  attachmentContent: {
    flex: 1,
    minWidth: 0,
  },
  attachmentTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy,
  },
  attachmentSubtitle: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  removeAttachment: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 4,
  },
  sectionDivider: {
    height: 1.5,
    backgroundColor: COLORS.border,
    marginBottom: 20,
  },
  safe: { flex: 1, backgroundColor: COLORS.white },
  scroll: { padding: 20, paddingBottom: 36 },
  sectionCard: {
    marginBottom: 24,
  },
  sectionBody: {
    padding: 0,
  },
  inputWithIcon: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.white,
    marginBottom: 20,
  },
  iconInput: {
    flex: 1,
    minHeight: 50,
    paddingVertical: 10,
    fontSize: 14.5,
    color: COLORS.textPrimary,
  },
  doneWrap: { flex: 1, padding: 24, justifyContent: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingBottom: 16,
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  backButton: {
    width: 32,
    height: 44,
    justifyContent: "center",
    alignItems: "flex-start",
  },
  headerTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: "700",
    color: COLORS.navy,
    textAlign: "center",
  },
  headerSpacer: {
    width: 32,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13.5,
    color: COLORS.textSecondary,
    lineHeight: 20,
    marginBottom: 18,
  },
  label: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy,
    marginBottom: 10,
  },
  typeSelector: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.white,
    marginBottom: 20,
  },
  typeSelectorText: {
    flex: 1,
    fontSize: 14.5,
    color: COLORS.textPrimary,
  },
  typeDropdown: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    overflow: "hidden",
    marginTop: -12,
    marginBottom: 20,
  },
  typeOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  typeOptionDivider: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  typeOptionActive: {
    backgroundColor: COLORS.highlight,
  },
  typeOptionText: {
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  typeOptionTextActive: {
    fontWeight: "600",
    color: COLORS.navy,
  },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 14.5,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surface,
    marginBottom: 14,
  },
  required: {
    color: COLORS.danger,
  },
  attachmentDescription: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textSecondary,
    marginBottom: 14,
  },
  attachmentHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 12,
  },
  attachmentHintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  textArea: {
    minHeight: 110,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    padding: 14,
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.white,
    marginBottom: 10,
  },
});
