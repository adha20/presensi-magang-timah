import React from "react";
import Svg, { Path } from "react-native-svg";
import { COLORS } from "@/theme/tokens";

const paths = {
  Beranda: "M3 10 12 2l9 8v10q0 1-1 1H4q-1 0-1-1ZM9 21v-9h6v9",
  Riwayat: "M3 4v6h6M3 10a9 9 0 1 1 0 5m9-8v5l4 2",
  Koreksi: "M13 21H5V3h10l4 4v4m-5-8v5h5m-8 11 7-7 3 3-7 7h-3Z",
  Profil: "M17 8a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM3 22a9 9 0 0 1 18 0",
  help: "M7 8a5 5 0 1 1 8 4q-3 2-3 4m0 4v.2",
  pin: "M20 10q0 5-8 12Q4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  next: "m9 6 6 6-6 6",
  enter: "M13 3h6q2 0 2 2v14q0 2-2 2h-6M2 12h13m-5-5 5 5-5 5",
  exit: "M11 3H5Q3 3 3 5v14q0 2 2 2h6m-1-9h12m-5-5 5 5-5 5",
  note: "M5 2h10l5 5v15H5ZM14 2v6h6M9 12h7m-7 4h7",
  check: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM8 12l3 3 5-6",
  journal: "M14 3H6q-2 0-2 2v15q0 1 2 1h12v-6M1 7h5m-5 5h5m-5 5h5m5-6 8-8q1-1 2 0l1 1q1 1 0 2l-8 8-4 1Z",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6h5",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 8v.2m0 3.8v5",
  face: "M3 8V5q0-2 2-2h3m8 0h3q2 0 2 2v3m0 8v3q0 2-2 2h-3m-8 0H5q-2 0-2-2v-3m5-7v1m8-1v1m-8 4q4 5 8 0",
  calendar: "M4 5h16q2 0 2 2v13q0 1-2 1H4q-2 0-2-2V7q0-2 2-2ZM7 2v6m10-6v6M2 10h20M7 14h.2m5 0h.2m5 0h.2M7 17h.2m5 0h.2",
  review: "M10 21H4q-2 0-2-2V6q0-2 2-2h14q2 0 2 2v3M7 2v5m8-5v5M2 9h13m7 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0Zm-5-3v3l2 1"
};

export function HomeIcon({ name, size = 20, color = COLORS.slate, active = false }: {
  name: keyof typeof paths;
  size?: number;
  color?: string;
  active?: boolean;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={paths[name]} stroke={color} strokeWidth={active ? 2 : 1.6}
        fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
