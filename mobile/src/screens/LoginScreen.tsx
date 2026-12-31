import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, ImageBackground, Keyboard, KeyboardAvoidingView,
  Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity,
  useWindowDimensions, View
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useAuth } from "@/context/AuthContext";
import { checkApiHealth } from "@/lib/api";
import { COLORS } from "@/theme/tokens";
import { OnboardingView } from "@/features/mobile-core/onboarding/OnboardingView";
import { Icon, LoginNotice } from "@/features/mobile-core/login/LoginNotice";
import { loginNotice, validateLogin, type Notice } from "@/features/mobile-core/login/notices";
import { InfoBanner, OutlineButton, PrimaryButton } from "@/components/UiPrimitives";

export function LoginScreen() {
  const { signIn, apiBaseUrl, updateApiUrl, sessionError } = useAuth();
  const [step, setStep] = useState<"welcome" | "form">("welcome");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(() => sessionError ? loginNotice(sessionError) : null);
  const [devOpen, setDevOpen] = useState(false);
  const passwordInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const busy = useRef(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  useEffect(() => {
    if (sessionError) setNotice(loginNotice(sessionError));
  }, [sessionError]);
  const [editingServer, setEditingServer] = useState(false);
  const [serverDraft, setServerDraft] = useState(apiBaseUrl);
  const [checkingServer, setCheckingServer] = useState(false);
  const [serverStatus, setServerStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    setServerDraft(apiBaseUrl);
  }, [apiBaseUrl]);

  async function handleLogin() {
    if (busy.current) return;
    Keyboard.dismiss();
    const invalid = validateLogin(email, password);
    setNotice(invalid);
    if (invalid) {
      scroll.current?.scrollTo({ y: 0 });
      return;
    }
    busy.current = true;
    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setNotice(loginNotice(err));
      scroll.current?.scrollTo({ y: 0 });
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  }

  function fillDemo(which: "a" | "b") {
    if (__DEV__ && !busy.current) {
      try {
        const accounts = require("../features/mobile-core/login/.env.demo.json") as Record<
          "a" | "b", { email: string; password: string }
        >;
        const account = accounts[which];
        if (!account?.email || !account.password) throw new Error();
        setNotice(null);
        setShowPass(false);
        setEmail(account.email);
        setPassword(account.password);
      } catch {
        Alert.alert("Akun demo belum dikonfigurasi di perangkat pengembangan.");
      }
    }
  }

  async function runServerCheck(targetUrl?: string) {
    setCheckingServer(true);
    try {
      const res = await checkApiHealth(targetUrl);
      setServerStatus(res);
    } catch {
      setServerStatus({ ok: false, message: "Tidak dapat memeriksa server." });
    } finally {
      setCheckingServer(false);
    }
  }

  async function saveServerUrl() {
    if (!/^https?:[/][/][^\s/]+/i.test(serverDraft.trim())) {
      Alert.alert("URL tidak valid", "Masukkan URL dengan awalan http:// atau https://");
      return;
    }
    try {
      await updateApiUrl(serverDraft.trim());
    } catch {
      Alert.alert("Alamat server tidak dapat disimpan");
      return;
    }
    setEditingServer(false);
    await runServerCheck(serverDraft);
  }

  if (step === "welcome") {
    return <OnboardingView onContinue={() => setStep("form")} />;
  }

  return (
    <SafeAreaView edges={["bottom", "left", "right"]} style={styles.safe}>
      <StatusBar style="light" />
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          contentInsetAdjustmentBehavior="never">
          <ImageBackground source={require("../../assets/mobile-core/onboarding/kantor.png")}
            style={{ height: Math.max(insets.top + 64, Math.min(width * 0.62, height * 0.29)) }}>
            <View style={[styles.cover, { paddingTop: insets.top + 8 }]}>
              <Pressable disabled={submitting} accessibilityRole="button" accessibilityLabel="Kembali ke Onboarding"
                hitSlop={6} style={styles.back} onPress={() => {
                  Keyboard.dismiss();
                  setPassword("");
                  setShowPass(false);
                  setNotice(null);
                  setDevOpen(false);
                  setStep("welcome");
                }}>
                <Icon name="back" color={COLORS.textPrimary} />
              </Pressable>
            </View>
          </ImageBackground>
          <View style={styles.form}>
            <Text accessibilityRole="header" style={styles.heading}>Masuk ke akun</Text>
            <Text style={styles.intro}>Masukkan email dan kata sandi yang diberikan admin PT TIMAH.</Text>
            {notice && <LoginNotice notice={notice} />}
            <Text style={styles.label}>Email</Text>
            <View style={styles.field}>
              <Icon name="mail" />
              <TextInput style={styles.entry} accessibilityLabel="Email" value={email}
                editable={!submitting} autoCapitalize="none" autoCorrect={false}
                keyboardType="email-address" autoComplete="email" returnKeyType="next"
                submitBehavior="submit" onSubmitEditing={() => passwordInput.current?.focus()}
                onChangeText={value => { setEmail(value); setNotice(null); }} />
            </View>
            <Text style={styles.label}>Kata sandi</Text>
            <View style={styles.field}>
              <Icon name="lock" />
              <TextInput ref={passwordInput} style={styles.entry} accessibilityLabel="Kata sandi"
                value={password} editable={!submitting} secureTextEntry={!showPass}
                autoCorrect={false} autoCapitalize="none" autoComplete="current-password"
                returnKeyType="go" onSubmitEditing={handleLogin}
                onChangeText={value => { setPassword(value); setNotice(null); }} />
              <Pressable style={styles.eye} accessibilityRole="button"
                accessibilityLabel={showPass ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                onPress={() => setShowPass(value => !value)}>
                <Icon name={showPass ? "eye" : "hidden"} />
              </Pressable>
            </View>
            <Pressable style={styles.help} accessibilityRole="button" onPress={() =>
              Alert.alert("Butuh bantuan?", "Gunakan email dan kata sandi dari admin PT TIMAH. Jika lupa kata sandi atau akun nonaktif, hubungi admin PT TIMAH.")}>
              <Text style={styles.link}>Butuh bantuan?</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ busy: submitting, disabled: submitting }}
              disabled={submitting} onPress={handleLogin}
              style={({ pressed }) => [styles.submit, (pressed || submitting) && { opacity: 0.8 }]}>
              <Text style={styles.submitText}>{submitting ? "Memeriksa akun?" : "Masuk"}</Text>
              {submitting ? <ActivityIndicator color={COLORS.white} /> : <Icon name="next" color={COLORS.white} />}
            </Pressable>
            {__DEV__ && (
              <View pointerEvents={submitting ? "none" : "auto"}>
                <Pressable style={styles.help} accessibilityRole="button" accessibilityState={{ expanded: devOpen }}
                  onPress={() => setDevOpen(value => !value)}>
                  <Text style={styles.devLink}>{devOpen ? "Tutup opsi pengembangan" : "Opsi pengembangan"}</Text>
                </Pressable>
                {devOpen && (
                  <>
                    {/* Tombol cepat akun simulasi */}
                    <View style={styles.demoBox}>
                      <Text style={styles.demoTitle}>Akun contoh simulasi</Text>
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
                  </>
                )}
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.white },
  cover: { flex: 1, paddingLeft: 20, backgroundColor: "rgba(15,32,76,0.46)" },
  back: { width: 38, height: 38, borderRadius: 19, backgroundColor: COLORS.white, alignItems: "center", justifyContent: "center" },
  form: { alignSelf: "center", width: "100%", maxWidth: 520, paddingHorizontal: 20, paddingTop: 44, paddingBottom: 24 },
  heading: { fontSize: 26, lineHeight: 33, fontWeight: "700", letterSpacing: -0.6, color: COLORS.navy },
  intro: { marginTop: 8, marginBottom: 10, fontSize: 14, lineHeight: 20, color: COLORS.slate },
  label: { marginTop: 20, marginBottom: 8, fontWeight: "600", fontSize: 13, color: COLORS.navy },
  field: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#CED9E2", borderRadius: 12, paddingLeft: 13, paddingRight: 6 },
  entry: { flex: 1, minHeight: 48, paddingHorizontal: 10, paddingVertical: 10, fontSize: 15, color: COLORS.navy },
  eye: { width: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  help: { alignSelf: "flex-end", minHeight: 48, justifyContent: "center" },
  link: { fontWeight: "600", fontSize: 15, color: COLORS.navy },
  devLink: { fontSize: 12, color: COLORS.slate },
  submit: {
    marginTop: 26, minHeight: 52, borderRadius: 26, backgroundColor: COLORS.navy,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, padding: 12
  },
  submitText: { flexShrink: 1, fontSize: 16, fontWeight: "600", color: COLORS.white },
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
