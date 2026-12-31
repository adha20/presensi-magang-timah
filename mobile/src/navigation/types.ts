import type { NavigatorScreenParams } from "@react-navigation/native";
import type { AttendanceDayItem } from "@/types/api";

export type MainTabParamList = {
  Beranda: undefined;
  Riwayat: undefined;
  Koreksi: undefined;
  Profil: undefined;
};

export type RootStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  AttendanceCapture: { mode: "in" | "out" };
  JournalForm: { attendanceDayId?: string; workDateWib: string };
  DayDetail: { day: AttendanceDayItem };
  CorrectionForm: {
    prefillDate?: string;
    prefillType?: "in" | "out";
    parentRequestId?: string;
    prefillNote?: string;
    prefillReasonCategory?: string;
  };
  LeaveForm: undefined;
};
