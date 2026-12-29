import React from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ViewStyle
} from "react-native";
import { COLORS, SPACING } from "@/theme/tokens";

export function PrimaryButton({
  title,
  onPress,
  disabled,
  loading,
  style,
  tone = "navy"
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  tone?: "navy" | "slate" | "danger";
}) {
  const bg =
    tone === "danger" ? COLORS.danger : tone === "slate" ? COLORS.slate : COLORS.navy;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.primaryBtn,
        { backgroundColor: bg, opacity: disabled || loading ? 0.5 : 1 },
        style
      ]}
    >
      {loading ? (
        <ActivityIndicator color={COLORS.white} />
      ) : (
        <Text style={styles.primaryBtnText}>{title}</Text>
      )}
    </TouchableOpacity>
  );
}

export function OutlineButton({
  title,
  onPress,
  disabled,
  danger,
  style
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  danger?: boolean;
  style?: ViewStyle;
}) {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.outlineBtn,
        {
          borderColor: danger ? "#F3C4C9" : COLORS.border,
          opacity: disabled ? 0.5 : 1
        },
        style
      ]}
    >
      <Text style={[styles.outlineBtnText, { color: danger ? COLORS.danger : COLORS.textPrimary }]}>
        {title}
      </Text>
    </TouchableOpacity>
  );
}

export function StatusPill({ label, fg, bg }: { label: string; fg: string; bg: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text style={[styles.pillText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function InfoBanner({
  tone,
  title,
  body
}: {
  tone: "info" | "warning" | "danger" | "success";
  title?: string;
  body: string;
}) {
  const palette =
    tone === "danger"
      ? { bg: COLORS.dangerBg, fg: COLORS.danger, bd: "#F3C4C9" }
      : tone === "warning"
      ? { bg: COLORS.warningBg, fg: COLORS.warning, bd: "#F2D7A4" }
      : tone === "success"
      ? { bg: COLORS.successBg, fg: COLORS.success, bd: "#BCE4D8" }
      : { bg: COLORS.highlight, fg: COLORS.slate, bd: COLORS.border };

  return (
    <View style={[styles.banner, { backgroundColor: palette.bg, borderColor: palette.bd }]}>
      {title && <Text style={[styles.bannerTitle, { color: palette.fg }]}>{title}</Text>}
      <Text style={[styles.bannerBody, { color: palette.fg }]}>{body}</Text>
    </View>
  );
}

export function AvatarCircle({ name, size = 38 }: { name: string; size?: number }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.avatarText, { fontSize: Math.round(size * 0.36) }]}>
        {initials || "PT"}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  primaryBtn: {
    height: SPACING.buttonHeight,
    borderRadius: SPACING.buttonRadius,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20
  },
  primaryBtnText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: "700"
  },
  outlineBtn: {
    height: SPACING.buttonHeight,
    borderRadius: SPACING.buttonRadius,
    borderWidth: 1,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20
  },
  outlineBtnText: {
    fontSize: 14.5,
    fontWeight: "600"
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start"
  },
  pillText: {
    fontSize: 12,
    fontWeight: "700"
  },
  banner: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 13
  },
  bannerTitle: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 3
  },
  bannerBody: {
    fontSize: 12.5,
    lineHeight: 18
  },
  avatar: {
    backgroundColor: COLORS.highlight,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border
  },
  avatarText: {
    fontWeight: "700",
    color: COLORS.navy
  }
});
