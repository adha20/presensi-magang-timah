import React, { useState, useEffect } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  BackHandler,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path, Circle, Rect, Line } from "react-native-svg";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import { useAuth } from "@/context/AuthContext";
import { mobileApiFetch } from "@/lib/api";
import type { RootStackParamList } from "@/navigation/types";
import { COLORS } from "@/theme/tokens";
import { PrimaryButton } from "@/components/UiPrimitives";

const REASON_OPTIONS = [
  { key: "gps_inaccurate", label: "GPS kurang akurat" },
  { key: "face_verification", label: "Kendala verifikasi wajah" },
  { key: "forgot_checkout", label: "Lupa presensi pulang" },
  { key: "network_error", label: "Jaringan terputus" },
  { key: "field_assignment_change", label: "Perpindahan lokasi" },
  { key: "camera_unavailable", label: "Kendala kamera" },
];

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

function isValidTime(value: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value.trim());
}

function formatJournalDate(value: string) {
  if (!value.trim()) return "-";

  const parsedDate = new Date(`${value.trim()}T00:00:00Z`);

  if (Number.isNaN(parsedDate.getTime())) {
    return value;
  }

  return parsedDate.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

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
  const [step, setStep] = useState<"correction" | "journal">("correction");
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const fieldErrors = {
    date: !date.trim()
      ? "Tanggal kerja wajib diisi."
      : !isValidDate(date)
        ? "Gunakan tanggal yang valid (YYYY-MM-DD)."
        : "",

    proposedTime: !proposedTime.trim()
      ? "Waktu yang diajukan wajib diisi."
      : !isValidTime(proposedTime)
        ? "Gunakan waktu yang valid (HH:mm)."
        : "",

    reasonNote: !reasonNote.trim() ? "Alasan koreksi wajib diisi." : "",
  };

  const hasFieldErrors = Object.values(fieldErrors).some(
    (message) => message !== "",
  );

  const showValidation =
    step === "correction" && submitAttempted && hasFieldErrors;

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (doneMsg) return false;

        if (submitting) return true;

        if (step === "journal") {
          setErrMsg(null);
          setStep("correction");
          return true;
        }

        return false;
      },
    );

    return () => subscription.remove();
  }, [step, submitting, doneMsg]);
  function handleNextStep() {
    if (submitting) return;

    setErrMsg(null);
    setSubmitAttempted(true);

    if (hasFieldErrors) {
      return;
    }

    if (type === "out") {
      setTypeDropdownOpen(false);
      setStep("journal");
    } else {
      void submitRequest();
    }
  }

  function handleBack() {
    if (submitting) return;

    if (step === "journal") {
      setErrMsg(null);
      setStep("correction");
      return;
    }

    navigation.goBack();
  }

  async function submitRequest() {
    if (submitting) return;

    setErrMsg(null);
    setSubmitAttempted(true);

    if (hasFieldErrors) {
      setStep("correction");
      return;
    }

    setSubmitting(true);
    try {
      const res = await mobileApiFetch<{ deadlineWib: string }>(
        "/api/v1/requests",
        {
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
                : undefined,
          },
        },
      );
      setDoneMsg(
        `Pengajuan koreksi masuk antrean Mentor (tenggat tanggal tsb: ${res.deadlineWib}).`,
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

            <Text style={styles.successTitle}>Koreksi sudah dikirim</Text>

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
              onPress={handleBack}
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
              {step === "journal"
                ? "Jurnal harian"
                : route.params?.parentRequestId
                  ? "Ajukan ulang koreksi"
                  : "Koreksi presensi"}
            </Text>
            <View style={styles.headerSpacer} />
          </View>

          <View style={styles.deadlineBanner}>
            <Svg width={22} height={22} viewBox="0 0 24 24">
              <Rect
                x={3}
                y={5}
                width={18}
                height={16}
                rx={2}
                fill="none"
                stroke={COLORS.warning}
                strokeWidth={1.7}
              />
              <Path
                d="M16 3v4M8 3v4M3 10h18M8 14h2M14 14h2M8 17h2"
                fill="none"
                stroke={COLORS.warning}
                strokeWidth={1.7}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>

            <View style={styles.deadlineContent}>
              <Text style={styles.deadlineTitle}>Batas pengajuan koreksi</Text>

              <Text style={styles.deadlineText}>
                Maksimal 3 hari kerja setelah tanggal presensi, pukul 23.59 WIB.
              </Text>
            </View>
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
                  Periksa kembali pengajuan
                </Text>

                <Text style={styles.validationBody}>
                  Lengkapi dan perbaiki informasi yang ditandai sebelum
                  melanjutkan.
                </Text>
              </View>
            </View>
          )}

          {step === "correction" && (
            <>
              <View style={styles.sectionCard}>
                <View style={styles.sectionContent}>
                  {/* Tanggal kerja */}
                  <Text style={styles.label}>Tanggal kerja</Text>

                  <View
                    style={[
                      styles.inputWithIcon,
                      submitAttempted &&
                        !!fieldErrors.date &&
                        styles.inputError,
                      submitAttempted &&
                        !!fieldErrors.date && { marginBottom: 0 },
                    ]}
                  >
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
                      placeholder="YYYY-MM-DD"
                      accessibilityLabel="Tanggal kerja"
                    />
                  </View>

                  {submitAttempted && !!fieldErrors.date && (
                    <Text style={styles.fieldError}>{fieldErrors.date}</Text>
                  )}

                  {/* Jenis presensi */}
                  <Text style={styles.label}>Jenis presensi</Text>

                  <TouchableOpacity
                    style={styles.typeSelector}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Jenis presensi"
                    accessibilityState={{ expanded: typeDropdownOpen }}
                    onPress={() => setTypeDropdownOpen((prev) => !prev)}
                  >
                    <Svg width={22} height={22} viewBox="0 0 24 24">
                      <Path
                        d={
                          type === "in"
                            ? "M14 4h6v16h-6M3 12h12M11 8l4 4-4 4"
                            : "M10 4H4v16h6M9 12h12M17 8l4 4-4 4"
                        }
                        fill="none"
                        stroke={COLORS.navy}
                        strokeWidth={1.7}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>

                    <Text style={styles.typeSelectorText}>
                      {type === "in" ? "Masuk" : "Pulang"}
                    </Text>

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

                  {typeDropdownOpen && (
                    <View style={styles.typeDropdown}>
                      {(["in", "out"] as const).map((t, index) => (
                        <TouchableOpacity
                          key={t}
                          activeOpacity={0.7}
                          accessibilityRole="button"
                          accessibilityState={{ selected: type === t }}
                          style={[
                            styles.typeOption,
                            index === 0 && styles.typeOptionDivider,
                            type === t && styles.typeOptionActive,
                          ]}
                          onPress={() => {
                            if (type !== t) {
                              setType(t);
                              setProposedTime(t === "in" ? "08:00" : "16:30");
                            }

                            setTypeDropdownOpen(false);
                          }}
                        >
                          <Text
                            style={[
                              styles.typeOptionText,
                              type === t && styles.typeOptionTextActive,
                            ]}
                          >
                            {t === "in" ? "Masuk" : "Pulang"}
                          </Text>

                          {type === t && (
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

                  {/* Waktu yang diajukan */}
                  <Text style={styles.label}>Waktu yang diajukan (WIB)</Text>

                  <View
                    style={[
                      styles.inputWithIcon,
                      { marginBottom: 0 },
                      submitAttempted &&
                        !!fieldErrors.proposedTime &&
                        styles.inputError,
                    ]}
                  >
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
                      placeholder="HH:MM"
                      accessibilityLabel="Waktu yang diajukan WIB"
                    />
                  </View>
                  {submitAttempted && !!fieldErrors.proposedTime && (
                    <Text style={styles.fieldError}>
                      {fieldErrors.proposedTime}
                    </Text>
                  )}
                </View>
              </View>

              <View style={styles.sectionCard}>
                <View style={styles.sectionContent}>
                  <Text style={styles.label}>Kategori alasan</Text>

                  <View style={styles.chipWrap}>
                    {REASON_OPTIONS.map((opt) => (
                      <TouchableOpacity
                        key={opt.key}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityState={{
                          selected: reasonCategory === opt.key,
                        }}
                        onPress={() => setReasonCategory(opt.key)}
                        style={[
                          styles.chip,
                          reasonCategory === opt.key && styles.chipActive,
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
                            reasonCategory === opt.key && styles.chipTextActive,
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
                    style={[
                      styles.textArea,
                      { marginBottom: 8 },
                      submitAttempted &&
                        !!fieldErrors.reasonNote &&
                        styles.inputError,
                      submitAttempted &&
                        !!fieldErrors.reasonNote && { marginBottom: 0 },
                    ]}
                    multiline
                    textAlignVertical="top"
                    placeholder="Jelaskan kendala presensi secara jujur dan jelas..."
                    value={reasonNote}
                    onChangeText={setReasonNote}
                  />
                  {submitAttempted && !!fieldErrors.reasonNote && (
                    <Text style={styles.fieldError}>
                      {fieldErrors.reasonNote}
                    </Text>
                  )}
                </View>
              </View>

              {type === "out" && (
                <View style={styles.journalReminder}>
                  <Svg width={18} height={18} viewBox="0 0 24 24">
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

                  <Text style={styles.journalReminderText}>
                    Koreksi pulang wajib dilengkapi jurnal harian.
                  </Text>
                </View>
              )}
            </>
          )}

          {step === "journal" && (
            <View style={styles.journalPage}>
              <Text style={styles.journalPageTitle}>
                Lengkapi jurnal harian
              </Text>

              <Text style={styles.journalPageDescription}>
                Lengkapi ringkasan kegiatan pada tanggal presensi yang diajukan.
              </Text>

              {/* Informasi tanggal kerja */}
              <View style={styles.journalDateCard}>
                <Svg width={24} height={24} viewBox="0 0 24 24">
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

                <View style={styles.journalDateContent}>
                  <Text style={styles.journalDateLabel}>Tanggal kerja</Text>

                  <Text style={styles.journalDateValue}>
                    {formatJournalDate(date)}
                  </Text>
                </View>
              </View>

              {/* Ringkasan jurnal */}
              <Text style={styles.label}>Ringkasan jurnal</Text>

              <TextInput
                style={styles.journalTextArea}
                multiline
                textAlignVertical="top"
                placeholder="Tuliskan ringkasan pekerjaan dan kegiatan yang telah dilakukan..."
                placeholderTextColor={COLORS.textSecondary}
                value={journalSummary}
                onChangeText={setJournalSummary}
                accessibilityLabel="Ringkasan jurnal harian"
                editable={!submitting}
              />

              {/* Informasi jurnal */}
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
                  Jika jurnal pada tanggal tersebut sudah tersimpan, Anda tidak
                  perlu mengisinya kembali.
                </Text>
              </View>
            </View>
          )}

          <PrimaryButton
            title={
              type === "out" && step === "correction"
                ? "Lanjut isi jurnal"
                : "Kirim ke mentor"
            }
            onPress={step === "journal" ? submitRequest : handleNextStep}
            loading={submitting}
          />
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
  journalReminder: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 20,
  },
  journalReminderText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  journalPage: {
    marginBottom: 24,
  },
  journalPageTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: COLORS.navy,
    marginBottom: 8,
  },
  journalPageDescription: {
    fontSize: 13,
    lineHeight: 21,
    color: COLORS.textSecondary,
    marginBottom: 24,
  },
  journalDateCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: COLORS.surface,
    borderRadius: 10,
    padding: 16,
    marginBottom: 24,
  },
  journalDateContent: {
    flex: 1,
  },
  journalDateLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  journalDateValue: {
    fontSize: 15,
    fontWeight: "600",
    color: COLORS.navy,
  },
  journalTextArea: {
    minHeight: 180,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.white,
    padding: 14,
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.textPrimary,
    marginBottom: 16,
  },
  typeSelector: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 50,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.white,
    marginBottom: 20,
  },
  typeSelectorText: {
    flex: 1,
    fontSize: 14,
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
  formDivider: {
    height: 1.5,
    backgroundColor: COLORS.border,
    marginTop: 4,
    marginBottom: 20,
  },
  requiredMark: {
    color: COLORS.danger,
  },
  journalInfo: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: COLORS.highlight,
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  journalInfoText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 19,
    color: COLORS.slate,
  },
  journalHint: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
    marginBottom: 10,
  },

  deadlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#BDA74A0D",
    borderWidth: 1,
    borderColor: "#BDA74A26",
    borderRadius: 10,
    padding: 14,
    marginBottom: 20,
  },
  deadlineContent: {
    flex: 1,
    minWidth: 0,
  },
  deadlineTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.warning,
    marginBottom: 4,
  },
  deadlineText: {
    fontSize: 12.5,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  sectionCard: {
    backgroundColor: COLORS.white,
    marginBottom: 20,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  sectionAccent: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: COLORS.navy,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.navy,
  },
  sectionContent: {
    padding: 0,
  },
  inputWithIcon: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 50,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.white,
    marginBottom: 20,
  },
  iconInputText: {
    flex: 1,
    minHeight: 50,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  safe: { flex: 1, backgroundColor: COLORS.white },
  scroll: { padding: 20, paddingBottom: 36 },
  doneWrap: { flex: 1, padding: 24, justifyContent: "center" },

  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 12,
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.border,
    marginBottom: 20,
  },
  backButton: {
    width: 44,
    minHeight: 44,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.navy,
    textAlign: "center",
  },
  headerSpacer: {
    width: 44,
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
    marginBottom: 8,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 14,
  },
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
    backgroundColor: COLORS.white,
  },
  chipActive: { backgroundColor: COLORS.highlight, borderColor: COLORS.navy },
  chipText: { fontSize: 12.5, color: COLORS.textSecondary },
  chipTextActive: { fontWeight: "700", color: COLORS.navy },
  textArea: {
    minHeight: 110,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    padding: 14,
    fontSize: 14,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.white,
    marginBottom: 16,
  },
});
