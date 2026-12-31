import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking } from "react-native";
import { Camera } from "expo-camera";
import * as Location from "expo-location";
import { useIsFocused } from "@react-navigation/native";
import { permissionState } from "./rules";

export function useCapturePermission(cameraOnly = false) {
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === "active");
  const [state, setState] = useState<ReturnType<typeof permissionState> | "checking">("checking");
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const check = useCallback(async (request = false) => {
    if (lock.current) return;
    lock.current = true;
    setAsking(true);
    setMessage("");
    try {
      let camera = await Camera.getCameraPermissionsAsync();
      let location = cameraOnly ? null : await Location.getForegroundPermissionsAsync();
      if (request && !camera.granted && camera.canAskAgain) {
        camera = await Camera.requestCameraPermissionsAsync();
      }
      if (request && camera.granted && location && !location.granted && location.canAskAgain) {
        location = await Location.requestForegroundPermissionsAsync();
      }
      setState(location ? permissionState(camera, location) : permissionState(camera));
    } catch {
      setMessage("Izin belum dapat diperiksa. Silakan coba lagi.");
      setState("permission");
    } finally {
      setAsking(false);
      lock.current = false;
    }
  }, [cameraOnly]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", next => setActive(next === "active"));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (focused && active) void check();
  }, [focused, active, check]);

  return {
    state, asking, message, active: focused && active && !asking,
    request: () => check(true),
    settings: () => Linking.openSettings().catch(() => setMessage("Buka pengaturan aplikasi secara manual."))
  };
}
