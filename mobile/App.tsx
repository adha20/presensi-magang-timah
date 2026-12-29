import React from "react";
import { ActivityIndicator, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Svg, { Path, Rect, Circle } from "react-native-svg";

import { AuthProvider, useAuth } from "@/context/AuthContext";
import type { MainTabParamList, RootStackParamList } from "@/navigation/types";
import { COLORS } from "@/theme/tokens";
import { LoginScreen } from "@/screens/LoginScreen";
import { HomeScreen } from "@/screens/HomeScreen";
import { HistoryScreen } from "@/screens/HistoryScreen";
import { CorrectionsScreen } from "@/screens/CorrectionsScreen";
import { ProfileScreen } from "@/screens/ProfileScreen";
import { AttendanceCaptureScreen } from "@/screens/AttendanceCaptureScreen";
import { JournalFormScreen } from "@/screens/JournalFormScreen";
import { DayDetailScreen } from "@/screens/DayDetailScreen";
import { CorrectionFormScreen } from "@/screens/CorrectionFormScreen";
import { LeaveFormScreen } from "@/screens/LeaveFormScreen";

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

function TabIcon({ name, color }: { name: keyof MainTabParamList; color: string }) {
  if (name === "Beranda") {
    return (
      <Svg width={20} height={20} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={1.8}>
        <Path d="M3 9.2L10 3.5l7 5.7V17a1 1 0 0 1-1 1h-4v-5H8v5H4a1 1 0 0 1-1-1V9.2z" />
      </Svg>
    );
  }
  if (name === "Riwayat") {
    return (
      <Svg width={20} height={20} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={1.8}>
        <Rect x="3" y="4" width="14" height="13" rx="2" />
        <Path d="M6.5 2.5v3M13.5 2.5v3M3 8.5h14" />
      </Svg>
    );
  }
  if (name === "Koreksi") {
    return (
      <Svg width={20} height={20} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={1.8}>
        <Path d="M5 3h7l3.5 3.5V17H5V3z" />
        <Path d="M7.5 10.5h5M7.5 13.5h3.5" />
      </Svg>
    );
  }
  return (
    <Svg width={20} height={20} viewBox="0 0 20 20" fill="none" stroke={color} strokeWidth={1.8}>
      <Circle cx="10" cy="7" r="3.2" />
      <Path d="M4 17c0-2.8 2.7-4.5 6-4.5s6 1.7 6 4.5" strokeLinecap="round" />
    </Svg>
  );
}

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: COLORS.navy,
        tabBarInactiveTintColor: COLORS.textSecondary,
        tabBarStyle: {
          borderTopColor: COLORS.border,
          backgroundColor: COLORS.white,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6
        },
        tabBarLabelStyle: {
          fontSize: 11.5,
          fontWeight: "600"
        },
        tabBarIcon: ({ color }) => <TabIcon name={route.name} color={color} />
      })}
    >
      <Tab.Screen name="Beranda" component={HomeScreen} />
      <Tab.Screen name="Riwayat" component={HistoryScreen} />
      <Tab.Screen name="Koreksi" component={CorrectionsScreen} />
      <Tab.Screen name="Profil" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

function RootNavigator() {
  const { initializing, authenticated } = useAuth();

  if (initializing) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: COLORS.white }}>
        <ActivityIndicator size="large" color={COLORS.navy} />
      </View>
    );
  }

  if (!authenticated) {
    return <LoginScreen />;
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="MainTabs" component={MainTabs} />
      <Stack.Screen name="AttendanceCapture" component={AttendanceCaptureScreen} />
      <Stack.Screen name="JournalForm" component={JournalFormScreen} />
      <Stack.Screen name="DayDetail" component={DayDetailScreen} />
      <Stack.Screen name="CorrectionForm" component={CorrectionFormScreen} />
      <Stack.Screen name="LeaveForm" component={LeaveFormScreen} />
    </Stack.Navigator>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NavigationContainer>
          <StatusBar style="auto" />
          <RootNavigator />
        </NavigationContainer>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
