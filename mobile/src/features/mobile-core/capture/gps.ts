import * as Location from "expo-location";
import type { MeTodayResponse } from "@/types/api";

export type Office = MeTodayResponse["location"];
export type Sample = Awaited<ReturnType<typeof measureGps>>;

function coordinates(lat: number, lng: number) {
  return Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

export class LocationSettingsError extends Error {
  constructor(readonly target: "app" | "location", message: string) {
    super(message);
  }
}

export async function measureGps(allowRecent = false) {
  const current = await Location.getForegroundPermissionsAsync();
  const permission = !current.granted && current.canAskAgain
    ? await Location.requestForegroundPermissionsAsync() : current;
  if (!permission.granted) throw new LocationSettingsError("app", "Aktifkan izin lokasi di pengaturan aplikasi, lalu ukur ulang.");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const loc = await Promise.race([
      (async () => {
        if (!await Location.hasServicesEnabledAsync()) throw new LocationSettingsError("location", "Aktifkan layanan lokasi perangkat, lalu ukur ulang.");
        try {
          return await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        } catch (firstError) {
          try {
            return await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: false
            });
          } catch {
            if (!await Location.hasServicesEnabledAsync()) {
              throw new LocationSettingsError("location", "Aktifkan layanan lokasi perangkat, lalu ukur ulang.");
            }
            // Never reuse a cached sample for an explicit remeasurement.
            if (allowRecent) {
              const recent = await Location.getLastKnownPositionAsync({
                maxAge: 45_000, requiredAccuracy: 50
              }).catch(() => null);
              if (recent) return recent;
            }
            if (firstError instanceof Error && /unsatisfied device settings|location.*unavailable|location.*disabled/i.test(firstError.message)) {
              throw new LocationSettingsError("location", "Periksa pengaturan akurasi lokasi perangkat, lalu ukur ulang.");
            }
            throw firstError;
          }
        }
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("GPS belum merespons. Pindah ke tempat terbuka dan coba lagi.")), 15000);
      })
    ]);
    const { latitude: lat, longitude: lng, accuracy } = loc.coords;
    if (!coordinates(lat, lng) || accuracy == null || !Number.isFinite(accuracy) || accuracy <= 0 ||
        !Number.isFinite(loc.timestamp) || loc.timestamp <= 0) {
      throw new Error("Koordinat, akurasi atau waktu GPS belum terbaca. Coba lagi.");
    }
    return { lat, lng, accuracy, sampledAtIso: new Date(loc.timestamp).toISOString(), isMock: Boolean(loc.mocked) };
  } finally {
    clearTimeout(timer);
  }
}

// Estimasi untuk tampilan saja. Lokasi snapshot pulang dan keputusan akhir ada di server.
export function locationMetrics(office: Office, sample: Sample | null) {
  const radius = office && Number.isFinite(office.radiusMeters) && office.radiusMeters > 0 ? office.radiusMeters : null;
  let distance: number | null = null;
  if (sample && office && coordinates(office.latitude, office.longitude)) {
    const rad = Math.PI / 180;
    const h = Math.sin((office.latitude - sample.lat) * rad / 2) ** 2 +
      Math.cos(sample.lat * rad) * Math.cos(office.latitude * rad) *
      Math.sin((office.longitude - sample.lng) * rad / 2) ** 2;
    distance = Math.round(2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, h))) * 100) / 100;
  }
  return { radius, distance, accuracy: sample?.accuracy ?? null };
}

export function sampleIssue(sample: Sample, office: Office, now = Date.now()) {
  if (sample.accuracy > (office?.maxAccuracyMeters ?? 50)) return "GPS_ACCURACY_TOO_POOR";
  const age = now - Date.parse(sample.sampledAtIso);
  if (age > 60000) return "GPS_SAMPLE_EXPIRED";
  if (age < -30000) return "GPS_SAMPLE_FUTURE_TIMESTAMP";
  return null;
}

export function estimateGps(sample: Sample, office: Office) {
  const issue = sampleIssue(sample, office);
  if (issue) return issue;
  if (sample.isMock) return "MOCK_GPS_DETECTED";
  const { distance, radius } = locationMetrics(office, sample);
  if (distance === null || radius === null) return "NO_REFERENCE";
  if (distance + sample.accuracy <= radius) return "WITHIN_RADIUS";
  return distance - sample.accuracy > radius ? "OUT_OF_RADIUS" : "BORDERLINE_GPS";
}
