import React from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { COLORS } from "@/theme/tokens";

const logo = require("../../../../assets/mobile-core/onboarding/logo.png");
const office = require("../../../../assets/mobile-core/onboarding/kantor.png");

export function OnboardingView({ onContinue }: { onContinue: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const contentWidth = Math.min(width - insets.left - insets.right, 600);
  const availableHeight = height - insets.top - insets.bottom;
  const photoHeight = Math.min(contentWidth * (350 / 402), availableHeight * 0.45);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} contentInsetAdjustmentBehavior="never">
        <View style={styles.page}>
          <Image source={logo} style={styles.logo} resizeMode="contain" accessibilityLabel="Timah" />
          <Image source={office} style={{ width: "100%", height: photoHeight }} resizeMode="cover" />
          <View style={styles.body}>
            <View style={styles.accent} />
            <Text accessibilityRole="header" style={styles.title}>
              Selamat datang di{"\n"}<Text style={styles.company}>PT TIMAH</Text>
            </Text>
            <Text style={styles.description}>
              Catat kehadiran, isi jurnal harian, dan baca masukan mentor selama magang.
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Masuk ke akun"
            onPress={onContinue}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.label}>Masuk ke akun</Text>
            <Svg width={20} height={20} viewBox="0 0 20 20">
              <Path d="M4 10h12m-6-6 6 6-6 6" stroke={COLORS.white} strokeWidth={1.8}
                strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.white },
  scroll: { flexGrow: 1, alignItems: "center" },
  page: { flexGrow: 1, width: "100%", maxWidth: 600, paddingBottom: 18 },
  logo: { width: 134, height: 36, marginHorizontal: 20, marginVertical: 16 },
  body: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 22, paddingBottom: 32 },
  accent: { width: 36, height: 4, borderRadius: 2, backgroundColor: COLORS.gold },
  title: { marginTop: 12, fontSize: 30, lineHeight: 36, fontWeight: "700", color: COLORS.navy },
  company: { color: COLORS.teal },
  description: { marginTop: 16, color: COLORS.slate, fontSize: 15, lineHeight: 22 },
  button: {
    marginHorizontal: 20,
    minHeight: 52,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 26,
    backgroundColor: COLORS.navy,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  pressed: { opacity: 0.85 },
  label: { flexShrink: 1, color: COLORS.white, fontSize: 16, fontWeight: "600", textAlign: "center" }
});
