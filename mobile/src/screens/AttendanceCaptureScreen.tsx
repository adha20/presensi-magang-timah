import React, { useEffect, useRef, useState } from "react";
import {
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Location from "expo-location";
import * as Crypto from "expo-crypto";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "@/context/AuthContext";
import { ApiHttpError, checkApiHealth, mobileApiFetch } from "@/lib/api";
import type { RootStackParamList } from "@/navigation/types";
import type { AttendanceSubmitResponse } from "@/types/api";
import { COLORS } from "@/theme/tokens";
import { InfoBanner, OutlineButton, PrimaryButton } from "@/components/UiPrimitives";
import { RadiusRingCard } from "@/components/CoastalArt";

type CaptureStep = "permission" | "denied" | "camera" | "preview" | "done" | "network_unknown" | "gps_failed";

type GpsSample = {
  lat: number;
  lng: number;
  accuracy: number;
  sampledAtIso: string;
  isMock: boolean;
};

function toGpsSample(loc: Location.LocationObject): GpsSample {
  return {
    lat: loc.coords.latitude,
    lng: loc.coords.longitude,
    accuracy: loc.coords.accuracy ?? 25,
    sampledAtIso: new Date(loc.timestamp || Date.now()).toISOString(),
    isMock: Boolean(loc.mocked)
  };
}

function formatLocationErrorMessage(err: unknown, servicesEnabled: boolean): string {
  if (!servicesEnabled) {
    return "Layanan Lokasi (GPS) di HP Anda sedang mati. Aktifkan Lokasi/GPS di pengaturan HP lalu tekan Ukur ulang lokasi.";
  }
  const raw = err instanceof Error ? err.message : String(err ?? "");
  if (/unsatisfied device settings|location.*unavailable|location.*disabled/i.test(raw)) {
    return "Pengaturan lokasi perangkat belum memenuhi syarat (Akurasi Tinggi ditolak atau GPS sedang mati). Aktifkan Lokasi & Akurasi Lokasi Google di HP, lalu ukur ulang.";
  }
  return raw || "Gagal membaca titik GPS perangkat. Pastikan GPS aktif lalu coba lagi.";
}

async function readDeviceGpsSample(): Promise<GpsSample> {
  const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true);
  if (!servicesEnabled) {
    throw new Error("LOCATION_SERVICES_DISABLED");
  }

  try {
    const loc = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High
    });
    return toGpsSample(loc);
  } catch (firstErr) {
    try {
      const balanced = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
        mayShowUserSettingsDialog: false
      });
      return toGpsSample(balanced);
    } catch {
      const lastKnown = await Location.getLastKnownPositionAsync({
        maxAge: 45_000,
        requiredAccuracy: 50
      }).catch(() => null);
      if (lastKnown) {
        return toGpsSample(lastKnown);
      }
      throw firstErr;
    }
  }
}

/** Memilih ukuran foto dalam rentang aman backend & Face++ (480–2048 px) agar tidak kena INVALID_IMAGE_SIZE. */
function selectSafePictureSize(sizes: string[]): string | undefined {
  const parsed = sizes
    .map((label) => {
      const match = /^(\d+)x(\d+)$/i.exec(label.trim());
      if (!match) return null;
      const w = Number(match[1]);
      const h = Number(match[2]);
      return { label, w, h, maxDim: Math.max(w, h), minDim: Math.min(w, h) };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .filter((item) => item.minDim >= 480 && item.maxDim <= 2048);

  if (parsed.length === 0) return undefined;
  parsed.sort((a, b) => Math.abs(a.maxDim - 1280) - Math.abs(b.maxDim - 1280));
  return parsed[0]?.label;
}

export function AttendanceCaptureScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "AttendanceCapture">>();
  const mode = route.params.mode;
  const { meToday, refreshToday } = useAuth();

  const cameraRef = useRef<CameraView | null>(null);
  const [camPermission, requestCamPermission] = useCameraPermissions();
  const [step, setStep] = useState<CaptureStep>("permission");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [gpsSample, setGpsSample] = useState<GpsSample | null>(null);
  const [pictureSize, setPictureSize] = useState<string | undefined>(undefined);
  const [capturing, setCapturing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [healthNote, setHealthNote] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => Crypto.randomUUID());
  const [result, setResult] = useState<AttendanceSubmitResponse | null>(null);
  const [errorInfo, setErrorInfo] = useState<{ code: string; message: string } | null>(null);

  useEffect(() => {
    async function checkExisting() {
      try {
        const locPerm = await Location.getForegroundPermissionsAsync();
        if (camPermission?.granted && locPerm.granted) {
          setStep("camera");
        }
      } catch {
        // Abaikan jika status izin belum siap saat mount
      }
    }
    void checkExisting();
  }, [camPermission?.granted]);

  async function handleCameraReady() {
    if (!cameraRef.current || pictureSize) return;
    try {
      const sizes = await cameraRef.current.getAvailablePictureSizesAsync();
      const chosen = selectSafePictureSize(sizes);
      if (chosen) {
        setPictureSize(chosen);
      }
    } catch {
      // Abaikan jika perangkat tidak melaporkan daftar ukuran kamera
    }
  }

  async function requestPermissionsAndProceed() {
    try {
      const camRes = await requestCamPermission();
      const locRes = await Location.requestForegroundPermissionsAsync();
      if (!camRes.granted || !locRes.granted) {
        setStep("denied");
        return;
      }
      setStep("camera");
    } catch (err) {
      setErrorInfo({ code: "PERMISSION_ERROR", message: (err as Error).message });
      setStep("denied");
    }
  }

  async function capturePhotoAndLocation() {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    setErrorInfo(null);
    let capturedPhoto = false;

    try {
      const pic = await cameraRef.current.takePictureAsync({
        quality: 0.45,
        base64: true,
        skipProcessing: false
      });
      if (!pic?.uri) {
        setErrorInfo({ code: "CAPTURE_FAILED", message: "Gagal mengambil foto dari kamera." });
        return;
      }
      const normalizedUri =
        pic.uri.startsWith("file://") || pic.uri.startsWith("content://")
          ? pic.uri
          : `file://${pic.uri}`;
      setPhotoUri(normalizedUri);
      setPhotoBase64(pic.base64 ?? null);
      setIdempotencyKey(Crypto.randomUUID());
      capturedPhoto = true;

      const sample = await readDeviceGpsSample();
      setGpsSample(sample);
      setStep("preview");
    } catch (err) {
      if (!capturedPhoto) {
        setErrorInfo({
          code: "CAPTURE_FAILED",
          message: (err as Error)?.message || "Gagal mengambil foto dari kamera."
        });
        return;
      }
      const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true);
      setGpsSample(null);
      setErrorInfo({
        code: "GPS_DEVICE_SETTINGS",
        message: formatLocationErrorMessage(err, servicesEnabled)
      });
      setStep("gps_failed");
    } finally {
      setCapturing(false);
    }
  }

  async function reMeasureGps() {
    if (capturing) return;
    setCapturing(true);
    try {
      const sample = await readDeviceGpsSample();
      setGpsSample(sample);
      setErrorInfo(null);
      setStep(photoUri ? "preview" : "camera");
    } catch (err) {
      const servicesEnabled = await Location.hasServicesEnabledAsync().catch(() => true);
      setErrorInfo({
        code: "GPS_DEVICE_SETTINGS",
        message: formatLocationErrorMessage(err, servicesEnabled)
      });
    } finally {
      setCapturing(false);
    }
  }

  async function submitAttendance() {
    if (!photoUri || !gpsSample) return;
    setSubmitting(true);
    setErrorInfo(null);
    setHealthNote(null);
    const endpoint = mode === "in" ? "/api/v1/attendance/in" : "/api/v1/attendance/out";
    try {
      let res: AttendanceSubmitResponse;
      try {
        const form = new FormData();
        form.append("photo", {
          uri: photoUri,
          name: `presensi_${mode}.jpg`,
          type: "image/jpeg"
        } as unknown as Blob);
        form.append("lat", String(gpsSample.lat));
        form.append("lng", String(gpsSample.lng));
        form.append("accuracy", String(gpsSample.accuracy));
        form.append("sampled_at", gpsSample.sampledAtIso);
        form.append("is_mock", String(gpsSample.isMock));

        res = await mobileApiFetch<AttendanceSubmitResponse>(endpoint, {
          method: "POST",
          body: form,
          idempotencyKey
        });
      } catch (firstErr) {
        if (
          firstErr instanceof ApiHttpError &&
          firstErr.status === 0 &&
          photoBase64
        ) {
          const health = await checkApiHealth();
          if (!health.ok) {
            throw new ApiHttpError(0, firstErr.code, `${firstErr.message}\n${health.message}`);
          }
          // Server hidup tetapi upload multipart/FormData gagal di perangkat -> kirim ulang JSON Base64 dengan Idempotency-Key sama
          res = await mobileApiFetch<AttendanceSubmitResponse>(endpoint, {
            method: "POST",
            body: {
              photoBase64,
              lat: gpsSample.lat,
              lng: gpsSample.lng,
              accuracy: gpsSample.accuracy,
              sampled_at: gpsSample.sampledAtIso,
              is_mock: gpsSample.isMock
            },
            idempotencyKey,
            timeoutMs: 35000
          });
        } else {
          throw firstErr;
        }
      }

      setResult(res);
      await refreshToday();
      setStep("done");
    } catch (err) {
      if (err instanceof ApiHttpError) {
        if (err.status === 0 || err.status >= 500) {
          setErrorInfo({ code: err.code, message: err.message });
          setStep("network_unknown");
        } else if (err.status === 422) {
          setErrorInfo({ code: err.code, message: err.message });
          setStep("gps_failed");
        } else {
          setErrorInfo({ code: err.code, message: err.message });
        }
      } else {
        setErrorInfo({ code: "UNKNOWN", message: (err as Error).message });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function runQuickHealthTest() {
    setCheckingHealth(true);
    try {
      const h = await checkApiHealth();
      setHealthNote(h.message);
    } finally {
      setCheckingHealth(false);
    }
  }

  async function checkServerStatusAfterTimeout() {
    setSubmitting(true);
    const refreshed = await refreshToday();
    setSubmitting(false);
    if (!refreshed) return;
    const recorded = mode === "in" ? refreshed.today.hasCheckedIn : refreshed.today.hasCheckedOut;
    if (recorded) {
      navigation.goBack();
    } else {
      setErrorInfo({
        code: "NOT_YET_RECORDED",
        message: "Kiriman sebelumnya belum masuk ke server. Anda aman mengirim ulang dengan tombol di bawah."
      });
      setStep("preview");
    }
  }

  if (step === "permission") {
    return (
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={styles.backText}>← Kembali</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Kamera dan lokasi</Text>
          <Text style={styles.subtitle}>
            Saat presensi {mode === "in" ? "masuk" : "pulang"}, aplikasi hanya membaca titik GPS sekali dan mengambil foto langsung dari kamera depan.
          </Text>
          <View style={styles.infoList}>
            <InfoBanner
              tone="info"
              title="Lokasi saat presensi"
              body="Untuk memverifikasi jarak terhadap kantor atau lokasi tugas lapangan."
            />
            <InfoBanner
              tone="info"
              title="Kamera langsung (tanpa galeri)"
              body="Foto JPEG disterilkan dari metadata EXIF oleh server sebelum disimpan secara privat."
            />
          </View>
          <PrimaryButton title="Izinkan & lanjutkan" onPress={requestPermissionsAndProceed} />
          <OutlineButton
            title="Jangan sekarang"
            onPress={() => navigation.goBack()}
            style={{ marginTop: 10 }}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (step === "denied") {
    return (
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={styles.backText}>← Kembali</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Akses belum diizinkan</Text>
          <Text style={styles.subtitle}>
            Aktifkan izin Kamera dan Lokasi di pengaturan perangkat Anda, atau ajukan koreksi manual bila perangkat terkendala.
          </Text>
          <InfoBanner
            tone="warning"
            title="Cara mengaktifkan izin"
            body={"1. Buka Pengaturan \u2192 Aplikasi\n2. Pilih Magang TIMAH \u2192 Izin\n3. Aktifkan Kamera & Lokasi"}
          />
          <PrimaryButton
            title="Buka pengaturan perangkat"
            onPress={() => Linking.openSettings()}
            style={{ marginTop: 18 }}
          />
          <OutlineButton
            title="Periksa izin lagi"
            onPress={requestPermissionsAndProceed}
            style={{ marginTop: 10 }}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (step === "camera") {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: "#0D1736" }]}>
        <View style={styles.camHeader}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={{ color: COLORS.white, fontSize: 15, fontWeight: "600" }}>× Batal</Text>
          </TouchableOpacity>
          <Text style={{ color: COLORS.white, fontSize: 15, fontWeight: "700" }}>
            Foto {mode === "in" ? "masuk" : "pulang"}
          </Text>
          <View style={{ width: 50 }} />
        </View>

        <View style={styles.camContainer}>
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="front"
            pictureSize={pictureSize}
            onCameraReady={handleCameraReady}
          />
          <View style={styles.ovalGuide} />
        </View>

        <View style={styles.camFooter}>
          <Text style={styles.camHintTitle}>Posisikan wajah di dalam oval</Text>
          <Text style={styles.camHintSub}>Wajah harus jelas. Ukuran foto maksimal 2 MB.</Text>
          {errorInfo && (
            <Text style={{ color: "#FCA5A5", fontSize: 12.5, marginTop: 6 }}>{errorInfo.message}</Text>
          )}
          <TouchableOpacity
            activeOpacity={0.85}
            disabled={capturing}
            onPress={capturePhotoAndLocation}
            style={[styles.shutterOuter, capturing && { opacity: 0.55 }]}
          >
            <View style={styles.shutterInner} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (step === "preview" && photoUri) {
    return (
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.title}>Wajah sudah terlihat jelas?</Text>
          <Text style={styles.subtitle}>
            Periksa kembali foto Anda sebelum dikirim ke server PT TIMAH.
          </Text>

          <Image source={{ uri: photoUri }} style={styles.previewImage} resizeMode="cover" />

          {gpsSample && (
            <View style={{ marginBottom: 14 }}>
              <InfoBanner
                tone={gpsSample.isMock ? "warning" : "info"}
                title={gpsSample.isMock ? "Terdeteksi sinyal simulasi GPS" : "Titik GPS terbaca"}
                body={`Koordinat ${gpsSample.lat.toFixed(5)}, ${gpsSample.lng.toFixed(5)} (±${Math.round(
                  gpsSample.accuracy
                )} m)`}
              />
            </View>
          )}

          {errorInfo && (
            <View style={{ marginBottom: 14 }}>
              <InfoBanner tone="danger" body={errorInfo.message} />
            </View>
          )}

          <PrimaryButton
            title="Pakai foto & kirim"
            onPress={submitAttendance}
            loading={submitting}
          />
          <OutlineButton
            title="Ambil ulang"
            onPress={() => {
              setPhotoUri(null);
              setStep("camera");
            }}
            style={{ marginTop: 10 }}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (step === "gps_failed") {
    const isFaceFailure =
      (errorInfo?.code?.startsWith("FACE_") ?? false) || errorInfo?.code === "INVALID_PHOTO";
    return (
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.title}>
            {isFaceFailure ? "Verifikasi wajah gagal" : "Lokasi perlu dicek ulang"}
          </Text>
          {isFaceFailure ? (
            <View style={{ marginBottom: 18 }}>
              <InfoBanner
                tone="danger"
                title="Presensi tidak dicatat"
                body={
                  errorInfo?.message ??
                  "Wajah tidak cocok atau foto tidak valid. Silakan ambil ulang foto wajah Anda secara langsung."
                }
              />
            </View>
          ) : (
            <View style={{ marginBottom: 14 }}>
              <RadiusRingCard
                locationName={meToday?.location?.name ?? "Lokasi penempatan"}
                radiusMeters={meToday?.location?.radiusMeters ?? 100}
                accuracyMeters={gpsSample?.accuracy ?? null}
                statusLabel={errorInfo?.message ?? "Lokasi di luar area atau akurasi kurang."}
                targetLat={meToday?.location?.latitude ?? null}
                targetLng={meToday?.location?.longitude ?? null}
                userLat={gpsSample?.lat ?? null}
                userLng={gpsSample?.lng ?? null}
                isDanger
              />
            </View>
          )}
          {isFaceFailure ? (
            <PrimaryButton
              title="Ambil ulang foto"
              onPress={() => {
                setPhotoUri(null);
                setPhotoBase64(null);
                setErrorInfo(null);
                setStep("camera");
              }}
            />
          ) : (
            <>
              <PrimaryButton title="Ukur ulang lokasi" onPress={reMeasureGps} loading={capturing} />
              {errorInfo?.code === "GPS_DEVICE_SETTINGS" && (
                <OutlineButton
                  title="Buka pengaturan lokasi"
                  onPress={() => Linking.openSettings()}
                  style={{ marginTop: 10 }}
                />
              )}
            </>
          )}
          <OutlineButton
            title="Ajukan koreksi ke mentor"
            onPress={() =>
              navigation.replace("CorrectionForm", {
                prefillDate: meToday?.todayWib,
                prefillType: mode,
                prefillNote: errorInfo?.message,
                prefillReasonCategory: isFaceFailure ? "face_verification" : "gps_inaccurate"
              })
            }
            style={{ marginTop: 10 }}
          />
          <OutlineButton
            title="Kembali ke beranda"
            onPress={() => navigation.goBack()}
            style={{ marginTop: 10 }}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (step === "network_unknown") {
    return (
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.title}>Status belum diketahui</Text>
          <Text style={styles.subtitle}>
            Koneksi terputus saat pengiriman. Periksa apakah data sudah tercatat di server sebelum mengirim ulang agar tidak terjadi duplikasi.
          </Text>
          {errorInfo && (
            <View style={{ marginBottom: 16 }}>
              <InfoBanner tone="warning" body={errorInfo.message} />
            </View>
          )}
          <PrimaryButton
            title="Periksa status kiriman"
            onPress={checkServerStatusAfterTimeout}
            loading={submitting}
          />
          <OutlineButton
            title="Coba kirim ulang (kunci sama)"
            onPress={submitAttendance}
            style={{ marginTop: 10 }}
          />
          <OutlineButton
            title={checkingHealth ? "Mengecek koneksi..." : "Tes koneksi server (/health)"}
            onPress={runQuickHealthTest}
            style={{ marginTop: 10 }}
          />
          {healthNote && (
            <View style={{ marginTop: 12 }}>
              <InfoBanner tone="info" body={healthNote} />
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // step === "done"
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.title}>
          Presensi {mode === "in" ? "masuk" : "pulang"} tercatat
        </Text>
        <Text style={styles.subtitle}>{result?.message}</Text>

        {result && (
          <View style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryKey}>Jam tercatat (WIB)</Text>
              <Text style={styles.summaryVal}>{result.timeWib}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryKey}>Jarak Haversine</Text>
              <Text style={styles.summaryVal}>{result.distanceMeters} m</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryKey}>Status transaksi</Text>
              <Text style={styles.summaryVal}>
                {result.validationStatus === "approved" ? "Sah otomatis" : "Menunggu tinjauan Mentor"}
              </Text>
            </View>
            {result.lateMinutes > 0 && (
              <View style={styles.summaryRow}>
                <Text style={styles.summaryKey}>Keterlambatan</Text>
                <Text style={[styles.summaryVal, { color: COLORS.warning }]}>
                  {result.lateMinutes} menit
                </Text>
              </View>
            )}
          </View>
        )}

        <PrimaryButton title="Kembali ke beranda" onPress={() => navigation.goBack()} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.white
  },
  scroll: {
    padding: 20,
    paddingBottom: 36
  },
  backText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy,
    marginBottom: 14
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: COLORS.textPrimary,
    marginBottom: 6
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.textSecondary,
    lineHeight: 20,
    marginBottom: 20
  },
  infoList: {
    gap: 12,
    marginBottom: 24
  },
  camHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14
  },
  camContainer: {
    flex: 1,
    marginHorizontal: 20,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#000000",
    alignItems: "center",
    justifyContent: "center"
  },
  ovalGuide: {
    width: 220,
    height: 290,
    borderRadius: 145,
    borderWidth: 2.5,
    borderColor: "rgba(255,255,255,0.85)"
  },
  camFooter: {
    padding: 20,
    alignItems: "center"
  },
  camHintTitle: {
    color: COLORS.white,
    fontSize: 15.5,
    fontWeight: "700"
  },
  camHintSub: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 12.5,
    marginTop: 4
  },
  shutterOuter: {
    marginTop: 18,
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 4,
    borderColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center"
  },
  shutterInner: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.white
  },
  previewImage: {
    width: "100%",
    height: 360,
    borderRadius: 16,
    marginBottom: 16,
    backgroundColor: COLORS.surface
  },
  summaryCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 10,
    marginBottom: 22,
    backgroundColor: COLORS.surface
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  summaryKey: {
    fontSize: 13,
    color: COLORS.textSecondary
  },
  summaryVal: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.textPrimary
  }
});
