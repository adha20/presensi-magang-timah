import React, { useEffect, useState } from "react";
import {
  Alert,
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
import { useAuth } from "@/context/AuthContext";
import { checkApiHealth } from "@/lib/api";
import { COLORS } from "@/theme/tokens";
import { BrandLogo, CoastalBangkaArt } from "@/components/CoastalArt";
import { InfoBanner, OutlineButton, PrimaryButton } from "@/components/UiPrimitives";

export function LoginScreen() {
  const { signIn, apiBaseUrl, updateApiUrl, sessionError } = useAuth();
  const [step, setStep] = useState<"welcome" | "form">("welcome");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingServer, setEditingServer] = useState(false);
  const [serverDraft, setServerDraft] = useState(apiBaseUrl);
  const [checkingServer, setCheckingServer] = useState(false);
  const [serverStatus, setServerStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    setServerDraft(apiBaseUrl);
  }, [apiBaseUrl]);

  async function handleLogin() {
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg("Email dan kata sandi wajib diisi.");
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(which: "a" | "b") {
    setErrorMsg(null);
    setEmail(which === "a" ? "peserta-a@timah-demo.local" : "peserta-b@timah-demo.local");
    setPassword("DemoPassword123!");
  }

  async function runServerCheck(targetUrl?: string) {
    setCheckingServer(true);
    try {
      const res = await checkApiHealth(targetUrl);
      setServerStatus(res);
    } finally {
      setCheckingServer(false);
    }
  }

  async function saveServerUrl() {
    if (!serverDraft.trim().startsWith("http")) {
      Alert.alert("URL tidak valid", "Masukkan URL dengan awalan http:// atau https://");
      return;
    }
    await updateApiUrl(serverDraft);
    setEditingServer(false);
    await runServerCheck(serverDraft);
  }

  if (step === "welcome") {
    return (
      <SafeAreaView style={styles.safe} edges={["bottom"]}>
        <View style={styles.welcomeTop}>
          <CoastalBangkaArt height={340} />
          <View style={styles.welcomeLogoOverlay}>
            <BrandLogo size={32} />
            <Text style={styles.welcomeBrandText}>Magang TIMAH</Text>
          </View>
        </View>

        <View style={styles.welcomeBody}>
          <View>
            <Text style={styles.welcomeTitle}>Selamat datang{"\n"}di PT TIMAH</Text>
            <Text style={styles.welcomeSub}>
              Catat kehadiran harian berbasis lokasi dan kamera langsung, isi jurnal pekerjaan, serta
              pantau umpan balik mentor Anda.
            </Text>
          </View>

          <PrimaryButton title="Masuk ke akun" onPress={() => setStep("form")} />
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
        <ScrollView contentContainerStyle={styles.formScroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topStrip}>
            <TouchableOpacity onPress={() => setStep("welcome")}>
              <Text style={styles.backLink}>← Kembali</Text>
            </TouchableOpacity>
            <BrandLogo size={28} />
          </View>

          <Text style={styles.heading}>Masuk ke akun</Text>
          <Text style={styles.subHeading}>
            Masukkan email dan kata sandi yang diberikan Admin PT TIMAH.
          </Text>

          {(errorMsg || sessionError) && (
            <View style={{ marginBottom: 16 }}>
              <InfoBanner tone="danger" body={errorMsg ?? sessionError ?? ""} />
            </View>
          )}

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="peserta-a@timah-demo.local"
            placeholderTextColor="#94A3B8"
            value={email}
            onChangeText={setEmail}
          />

          <View style={styles.passLabelRow}>
            <Text style={styles.label}>Kata sandi</Text>
            <TouchableOpacity onPress={() => setShowPass((v) => !v)}>
              <Text style={styles.togglePass}>{showPass ? "Sembunyikan" : "Tampilkan"}</Text>
            </TouchableOpacity>
          </View>
          <TextInput
            style={styles.input}
            secureTextEntry={!showPass}
            placeholder="Masukkan kata sandi"
            placeholderTextColor="#94A3B8"
            value={password}
            onChangeText={setPassword}
          />

          <PrimaryButton
            title="Masuk"
            onPress={handleLogin}
            loading={submitting}
            style={{ marginTop: 12 }}
          />

          {/* Tombol cepat akun simulasi */}
          <View style={styles.demoBox}>
            <Text style={styles.demoTitle}>Akun contoh simulasi (Password: DemoPassword123!)</Text>
            <View style={styles.demoRow}>
              <OutlineButton
                title="Peserta A"
                onPress={() => fillDemo("a")}
                style={styles.demoBtn}
              />
              <OutlineButton
                title="Peserta B"
                onPress={() => fillDemo("b")}
                style={styles.demoBtn}
              />
            </View>
          </View>

          {/* Konfigurasi IP LAN Server API untuk testing HP fisik */}
          <View style={styles.serverBox}>
            <View style={styles.passLabelRow}>
              <Text style={styles.serverLabel}>Server API: {apiBaseUrl || "Belum diatur"}</Text>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <TouchableOpacity
                  onPress={() => void runServerCheck()}
                  disabled={checkingServer}
                >
                  <Text style={styles.togglePass}>
                    {checkingServer ? "Mengecek..." : "Tes koneksi"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setServerDraft(apiBaseUrl);
                    setEditingServer((v) => !v);
                  }}
                >
                  <Text style={styles.togglePass}>{editingServer ? "Batal" : "Ubah IP"}</Text>
                </TouchableOpacity>
              </View>
            </View>
            {serverStatus && (
              <View style={{ marginTop: 10 }}>
                <InfoBanner
                  tone={serverStatus.ok ? "success" : "danger"}
                  body={serverStatus.message}
                />
              </View>
            )}
            {editingServer && (
              <View style={{ marginTop: 8, gap: 8 }}>
                <TextInput
                  style={styles.input}
                  autoCapitalize="none"
                  placeholder="http://192.168.1.10:3000"
                  value={serverDraft}
                  onChangeText={setServerDraft}
                />
                <PrimaryButton title="Simpan alamat server" onPress={saveServerUrl} tone="slate" />
              </View>
            )}
          </View>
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
  welcomeTop: {
    position: "relative",
    backgroundColor: COLORS.navy
  },
  welcomeLogoOverlay: {
    position: "absolute",
    top: 48,
    left: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  welcomeBrandText: {
    color: COLORS.white,
    fontSize: 17,
    fontWeight: "700"
  },
  welcomeBody: {
    flex: 1,
    padding: 24,
    justifyContent: "space-between"
  },
  welcomeTitle: {
    fontSize: 28,
    fontWeight: "700",
    color: COLORS.textPrimary,
    lineHeight: 34,
    marginBottom: 10
  },
  welcomeSub: {
    fontSize: 14.5,
    color: COLORS.textSecondary,
    lineHeight: 22
  },
  formScroll: {
    padding: 20,
    paddingBottom: 40
  },
  topStrip: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20
  },
  backLink: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy
  },
  heading: {
    fontSize: 24,
    fontWeight: "700",
    color: COLORS.textPrimary,
    marginBottom: 6
  },
  subHeading: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginBottom: 24,
    lineHeight: 20
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textPrimary,
    marginBottom: 6
  },
  passLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  togglePass: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.teal
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 14.5,
    color: COLORS.textPrimary,
    backgroundColor: COLORS.surface,
    marginBottom: 14
  },
  demoBox: {
    marginTop: 26,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: COLORS.border
  },
  demoTitle: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginBottom: 10
  },
  demoRow: {
    flexDirection: "row",
    gap: 10
  },
  demoBtn: {
    flex: 1,
    height: 42
  },
  serverBox: {
    marginTop: 20,
    padding: 12,
    borderRadius: 12,
    backgroundColor: COLORS.highlight
  },
  serverLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    flex: 1
  }
});
