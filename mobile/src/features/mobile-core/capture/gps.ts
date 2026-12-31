import * as Location from "expo-location";

export async function measureGps() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const loc = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("GPS belum merespons. Pindah ke tempat terbuka dan coba lagi.")), 15000);
      })
    ]);
    const { latitude: lat, longitude: lng, accuracy } = loc.coords;
    if (accuracy == null || !Number.isFinite(accuracy) || accuracy <= 0 || !loc.timestamp) {
      throw new Error("Akurasi atau waktu GPS belum terbaca. Coba lagi.");
    }
    return { lat, lng, accuracy, sampledAtIso: new Date(loc.timestamp).toISOString(), isMock: Boolean(loc.mocked) };
  } finally {
    clearTimeout(timer);
  }
}
