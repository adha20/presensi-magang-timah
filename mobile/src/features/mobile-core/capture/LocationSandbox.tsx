import React, { useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { LocationSettingsError, estimateGps, locationMetrics, measureGps, type Sample } from "./gps";
import { LocationView } from "./LocationView";

export const locationChoices = {
  OUT_OF_RADIUS: "Di luar area presensi",
  BORDERLINE_GPS: "Dekat batas radius",
  GPS_SAMPLE_EXPIRED: "GPS kedaluwarsa",
  MOCK_GPS_DETECTED: "Indikasi lokasi simulasi",
  GPS_ACCURACY_TOO_POOR: "Akurasi GPS rendah",
  GPS_SAMPLE_FUTURE_TIMESTAMP: "Waktu GPS di masa depan",
  INVALID_COORDINATES: "Koordinat tidak valid",
  INVALID_SAMPLE_TIME: "Waktu GPS tidak valid",
  MEASURING: "Sedang mengukur lokasi",
  device: "GPS aktual tanpa transaksi presensi"
};
export type LocationChoice = keyof typeof locationChoices;

export function LocationSandbox({ mode, close }: { mode: LocationChoice; close: () => void }) {
  const { authenticated, meToday } = useAuth();
  const office = meToday?.location ?? null;
  const [sample, setSample] = useState<Sample | null>(null);
  const [settings, setSettings] = useState<LocationSettingsError["target"]>();
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(mode === "device");
  const lock = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function measure(choice: LocationChoice) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setSettings(undefined);
    setFailure("");
    setSample(null);
    if (choice !== "device") {
      timer.current = setTimeout(() => { lock.current = false; setBusy(false); }, 700);
      return;
    }
    try {
      setSample(await measureGps());
    } catch (error) {
      if (error instanceof LocationSettingsError) setSettings(error.target);
      setFailure(error instanceof Error ? error.message : "GPS tidak tersedia.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    if (__DEV__ && authenticated && mode === "device") void measure(mode);
  }, [authenticated, mode]);

  if (!__DEV__ || !authenticated) return null;
  const live = mode === "device";
  const metrics = live ? locationMetrics(office, sample) : {
    radius: 100, distance: mode === "OUT_OF_RADIUS" ? 250 : mode === "BORDERLINE_GPS" ? 98 : null,
    accuracy: mode === "GPS_ACCURACY_TOO_POOR" ? 75 : mode === "MEASURING" ? null : 10
  };
  return <LocationView {...metrics} preview name={live ? office?.name : "Kantor Pusat"}
    code={live ? sample ? estimateGps(sample, office) : "LOCAL" : mode}
    settings={live ? settings : undefined} message={failure} busy={busy || mode === "MEASURING"} measure={() => measure(mode)}
    back={close} />;
}
