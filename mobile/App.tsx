import React from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { HomeIcon } from "@/features/mobile-core/home/HomeIcon";
import { useFonts } from "expo-font";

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

function MainTabs() {
  const insets = useSafeAreaInsets();
  const [loaded, fontError] = useFonts({
    InterRegular: require("./assets/mobile-core/home/Inter_400Regular.ttf"),
    InterSemiBold: require("./assets/mobile-core/home/Inter_600SemiBold.ttf"),
    InterBold: require("./assets/mobile-core/home/Inter_700Bold.ttf")
  });

  if (!loaded && !fontError) {
    return <ActivityIndicator style={{ flex: 1 }} color={COLORS.navy} />;
  }

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        sceneStyle: { paddingLeft: insets.left, paddingRight: insets.right },
        tabBarActiveTintColor: COLORS.navy,
        tabBarInactiveTintColor: "#8299B0",
        tabBarStyle: {
          borderTopColor: COLORS.border,
          backgroundColor: COLORS.white,
          // Custom tab styles override React Navigation's automatic bottom inset.
          height: 62 + insets.bottom,
          paddingBottom: 8 + insets.bottom,
          paddingTop: 6
        },
        tabBarLabel: ({ focused, color, children }) => (
          <Text style={{ color, fontSize: 12, marginTop: 2,
            fontFamily: loaded ? (focused ? "InterSemiBold" : "InterRegular") : undefined }}>
            {children}
          </Text>
        ),
        tabBarIcon: ({ color, focused }) => <HomeIcon name={route.name} color={color} active={focused} size={22} />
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
