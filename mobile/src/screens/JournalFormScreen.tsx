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
import * as Crypto from "expo-crypto";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import { notifyJournalSaved, type JournalReceipt } from "@/features/mobile-core/home/journalState";
import { useAuth } from "@/context/AuthContext";
import { mobileApiFetch } from "@/lib/api";
import type { RootStackParamList } from "@/navigation/types";
import { COLORS } from "@/theme/tokens";
import { formatWibDateLong } from "@/utils/format";
import { InfoBanner, PrimaryButton } from "@/components/UiPrimitives";

export function JournalFormScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, "JournalForm">>();
  const { refreshToday } = useAuth();

  const [progressSummary, setProgressSummary] = useState("");
  const [progressPercent, setProgressPercent] = useState("100");
  const [obstacles, setObstacles] = useState("");
  const [nextPlan, setNextPlan] = useState("");
  const [idempotencyKey] = useState(() => Crypto.randomUUID());
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedDone, setSavedDone] = useState(false);

  async function submitJournal() {
    setErrorMsg(null);
    if (!progressSummary.trim()) {
      setErrorMsg("Ringkasan hasil pekerjaan wajib diisi.");
      return;
    }
    const parsedProgress = Number(progressPercent);
    if (!Number.isInteger(parsedProgress) || parsedProgress < 0 || parsedProgress > 100) {
      setErrorMsg("Persentase progres harus bilangan bulat antara 0 sampai 100.");
      return;
    }
    setSaving(true);
    try {
      const receipt = await mobileApiFetch<JournalReceipt>("/api/v1/logs", {
        method: "POST",
        idempotencyKey,
        body: {
          attendanceDayId: route.params.attendanceDayId,
          workDateWib: route.params.workDateWib,
          progressSummary: progressSummary.trim(),
          progressPercent: parsedProgress,
          obstacles: obstacles.trim() || null,
          nextPlan: nextPlan.trim() || null
        }
      });
      notifyJournalSaved(receipt);
      await refreshToday();
      setSavedDone(true);
    } catch (err) {
      // Pertahankan isian form agar peserta tidak kehilangan ketikan saat jaringan gagal (FR-13)
      setErrorMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (savedDone) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.doneWrap}>
          <Text style={styles.title}>Jurnal harian tersimpan</Text>
          <Text style={styles.subtitle}>
            Jurnal Anda untuk {formatWibDateLong(route.params.workDateWib)} berhasil dikirim. Tombol Presensi Pulang di Beranda kini terbuka.
          </Text>
          <PrimaryButton title="Kembali ke beranda" onPress={() => navigation.goBack()} />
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

          <Text style={styles.title}>Jurnal harian</Text>
          <Text style={styles.subtitle}>
            {formatWibDateLong(route.params.workDateWib)} • Isi jurnal untuk membuka presensi pulang.
          </Text>

          {errorMsg && (
            <View style={{ marginBottom: 16 }}>
              <InfoBanner tone="danger" body={errorMsg} />
            </View>
          )}

          <Text style={styles.label}>Hasil pekerjaan *</Text>
          <TextInput
            style={styles.textArea}
            multiline
            textAlignVertical="top"
            placeholder="Apa yang Anda kerjakan hari ini?"
            placeholderTextColor="#94A3B8"
            value={progressSummary}
            onChangeText={setProgressSummary}
          />

          <Text style={styles.label}>Progres pekerjaan (0–100%) *</Text>
          <View style={styles.progressRow}>
            {[0, 25, 50, 75, 100].map((val) => {
              const active = Number(progressPercent) === val;
              return (
                <TouchableOpacity
                  key={val}
                  onPress={() => setProgressPercent(String(val))}
                  style={[styles.progressChip, active && styles.progressChipActive]}
                >
                  <Text style={[styles.progressChipText, active && styles.progressChipTextActive]}>
                    {val}%
                  </Text>
                </TouchableOpacity>
              );
            })}
            <TextInput
              style={styles.progressInput}
              keyboardType="number-pad"
              maxLength={3}
              value={progressPercent}
              onChangeText={setProgressPercent}
              placeholder="100"
              placeholderTextColor="#94A3B8"
            />
          </View>

          <Text style={styles.label}>Kendala (opsional)</Text>
          <TextInput
            style={styles.textAreaSmall}
            multiline
            textAlignVertical="top"
            placeholder="Kendala teknis atau koordinasi jika ada..."
            placeholderTextColor="#94A3B8"
            value={obstacles}
            onChangeText={setObstacles}
          />

          <Text style={styles.label}>Rencana berikutnya (opsional)</Text>
          <TextInput
            style={styles.textAreaSmall}
            multiline
            textAlignVertical="top"
            placeholder="Rencana pekerjaan untuk hari kerja selanjutnya..."
            placeholderTextColor="#94A3B8"
            value={nextPlan}
            onChangeText={setNextPlan}
          />

          <PrimaryButton
            title="Unggah jurnal"
            onPress={submitJournal}
            loading={saving}
            style={{ marginTop: 10 }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.white
  },
  scroll: {
    padding: 20,
    paddingBottom: 36
  },
  doneWrap: {
    flex: 1,
    padding: 24,
    justifyContent: "center"
  },
  backText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy,
    marginBottom: 14
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: COLORS.textPrimary,
    marginBottom: 6
  },
  subtitle: {
    fontSize: 13.5,
    color: COLORS.textSecondary,
    lineHeight: 20,
    marginBottom: 20
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textPrimary,
    marginBottom: 6
  },
  textArea: {
    minHeight: 110,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surface,
    marginBottom: 16
  },
  textAreaSmall: {
    minHeight: 82,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surface,
    marginBottom: 16
  },
  progressRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    marginBottom: 16
  },
  progressChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: COLORS.surface
  },
  progressChipActive: {
    borderColor: COLORS.navy,
    backgroundColor: COLORS.navy
  },
  progressChipText: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textPrimary
  },
  progressChipTextActive: {
    color: COLORS.white
  },
  progressInput: {
    width: 64,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.navy,
    backgroundColor: COLORS.surface,
    textAlign: "center"
  }
});
