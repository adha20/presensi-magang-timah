import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Path, Polygon, Rect } from "react-native-svg";
import { COLORS } from "@/theme/tokens";

export function BrandLogo({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Rect width="32" height="32" rx="8" fill={COLORS.teal} />
      <Path d="M8 10h16v3.5h-6.2V23h-3.6v-9.5H8V10z" fill="#FFFFFF" />
      <Circle cx="24" cy="21" r="2.5" fill={COLORS.gold} />
    </Svg>
  );
}

/** Ilustrasi kapal isap timah & sunset pesisir Bangka untuk Welcome, Login top wave, & Beranda card */
export function CoastalBangkaArt({ height = 220 }: { height?: number }) {
  return (
    <Svg width="100%" height={height} viewBox="0 0 390 240" preserveAspectRatio="xMidYMid slice">
      <Rect width="390" height="240" fill={COLORS.navy} />
      <Circle cx="290" cy="96" r="46" fill="#E39A3B" />
      <Circle cx="290" cy="96" r="35" fill="#EDAF52" />
      <Path d="M0 144 Q 110 132 220 142 T 390 138 L 390 240 L 0 240 Z" fill="#176186" />
      <Path d="M0 168 Q 140 156 260 170 T 390 162 L 390 240 L 0 240 Z" fill="#0F4668" />
      <Path d="M0 198 Q 110 182 210 205 T 390 194 L 390 240 L 0 240 Z" fill="#C98A4B" />
      <Path d="M0 218 Q 140 202 250 222 T 390 210 L 390 240 L 0 240 Z" fill="#101A3B" />
      {/* Kapal isap timah */}
      <Polygon points="145,148 255,148 264,162 136,162" fill="#1B2A4A" />
      <Rect x="160" y="132" width="68" height="16" rx="2" fill="#EEF3FA" />
      <Rect x="166" y="136" width="10" height="7" fill={COLORS.navy} />
      <Rect x="180" y="136" width="10" height="7" fill={COLORS.navy} />
      <Rect x="194" y="136" width="10" height="7" fill={COLORS.navy} />
      <Rect x="174" y="120" width="38" height="12" rx="2" fill="#DCE5F2" />
      <Line x1="214" y1="132" x2="264" y2="106" stroke="#182A55" strokeWidth="4" strokeLinecap="round" />
      <Rect x="148" y="153" width="105" height="3" rx="1.5" fill={COLORS.gold} />
      {/* Pohon kelapa kiri */}
      <Path d="M22 214 C28 172 34 136 46 102 L53 105 C42 138 36 174 32 214 Z" fill="#0B132E" />
      <Path d="M47 102 Q 16 92 2 110 Q 26 106 46 108 Z" fill="#0B132E" />
      <Path d="M49 102 Q 28 74 10 82 Q 32 88 47 105 Z" fill="#0B132E" />
      <Path d="M51 102 Q 74 78 90 94 Q 68 94 52 106 Z" fill="#0B132E" />
    </Svg>
  );
}

/** Peta skematik radar geofencing untuk feedback radius */
export function RadiusRingCard({
  locationName,
  radiusMeters,
  distanceMeters,
  accuracyMeters,
  statusLabel,
  isWarning,
  isDanger
}: {
  locationName: string;
  radiusMeters: number;
  distanceMeters?: number | null;
  accuracyMeters?: number | null;
  statusLabel: string;
  isWarning?: boolean;
  isDanger?: boolean;
}) {
  const ratio =
    distanceMeters !== undefined && distanceMeters !== null && radiusMeters > 0
      ? Math.min(1.25, distanceMeters / radiusMeters)
      : 0;
  const dotX = 160 + Math.round(ratio * 42);
  const dotY = 70 + Math.round(ratio * 18);

  const badgeColor = isDanger ? COLORS.danger : isWarning ? COLORS.warning : COLORS.success;
  const dotColor = isDanger ? COLORS.danger : isWarning ? "#D97706" : COLORS.teal;

  return (
    <View style={styles.ringBox}>
      <Svg width="100%" height={140} viewBox="0 0 320 140">
        <Rect width="320" height="140" fill="#E6EEF5" />
        <Path d="M0 32h320M0 84h320M65 0v140M175 0v140M265 0v140" stroke="#FFFFFF" strokeWidth="5" />
        <Circle
          cx="160"
          cy="70"
          r="48"
          fill="rgba(25, 38, 90, 0.12)"
          stroke={COLORS.navy}
          strokeWidth="1.6"
          strokeDasharray="5 4"
        />
        <Path d="M160 74c-6-8-10-13-10-18a10 10 0 1 1 20 0c0 5-4 10-10 18z" fill={COLORS.navy} />
        <Circle cx="160" cy="56" r="3.5" fill="#FFFFFF" />
        {distanceMeters !== undefined && distanceMeters !== null && (
          <>
            <Circle cx={dotX} cy={dotY} r="12" fill="rgba(217, 119, 6, 0.25)" />
            <Circle cx={dotX} cy={dotY} r="5" fill={dotColor} stroke="#FFFFFF" strokeWidth="1.8" />
          </>
        )}
      </Svg>
      <View style={styles.ringMeta}>
        <Text style={styles.ringTitle}>{locationName}</Text>
        <Text style={[styles.ringStatus, { color: badgeColor }]}>{statusLabel}</Text>
        <View style={styles.metricRow}>
          <Text style={styles.metricItem}>Jarak: {distanceMeters ?? "—"} m</Text>
          <Text style={styles.metricItem}>Radius: {radiusMeters} m</Text>
          <Text style={styles.metricItem}>Akurasi: ±{accuracyMeters ?? "—"} m</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ringBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
    backgroundColor: COLORS.white
  },
  ringMeta: {
    padding: 14,
    gap: 6
  },
  ringTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.textPrimary
  },
  ringStatus: {
    fontSize: 13,
    fontWeight: "700"
  },
  metricRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4
  },
  metricItem: {
    fontSize: 12,
    color: COLORS.textSecondary
  }
});
