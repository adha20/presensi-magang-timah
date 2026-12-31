import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { COLORS } from "@/theme/tokens";
import type { Notice } from "./notices";

const paths = {
  back: "M19 12H5m7-7-7 7 7 7",
  next: "M5 12h14m-7-7 7 7-7 7",
  mail: "M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM2 7l10 6 10-6",
  lock: "M5 10h14q2 0 2 2v8q0 2-2 2H5q-2 0-2-2v-8q0-2 2-2Zm2 0V7a5 5 0 0 1 10 0v3m-5 5v2",
  eye: "M2 12Q12-4 22 12Q12 28 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  hidden: "M3 3l18 18M9 5Q16 3 22 12l-2 3M5 8l-3 4q6 9 14 6m-7-7a3 3 0 0 0 4 4",
  clock: "M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20Zm0 4v6h5",
  info: "M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20Zm0 6v.1m0 4v4"
};

export function Icon({ name, color = COLORS.slate }: { name: keyof typeof paths; color?: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path d={paths[name]} fill="none" stroke={color} strokeWidth={1.7}
        strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function LoginNotice({ notice }: { notice: Notice }) {
  const borderColor = notice.session ? COLORS.gold : COLORS.red;
  return (
    <View accessible accessibilityRole="alert" accessibilityLiveRegion="polite"
      style={[styles.box, { borderColor }]}>
      <Icon name={notice.session ? "clock" : "info"} color={notice.session ? COLORS.warning : COLORS.red} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, { color: notice.session ? COLORS.slate : COLORS.danger }]}>
          {notice.title}
        </Text>
        <Text style={styles.body}>{notice.body}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", padding: 14, gap: 10, borderRadius: 14, borderWidth: 1, marginTop: 20 },
  title: { fontSize: 14, lineHeight: 19, fontWeight: "600" },
  body: { marginTop: 4, color: COLORS.slate, fontSize: 13, lineHeight: 18 }
});
