import React, { useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CameraStage, PhotoPreview, type Photo } from "@/features/mobile-core/capture/CameraStage";
import { withDeadline } from "@/features/mobile-core/capture/deadline";
import * as Crypto from "expo-crypto";
import { useNavigation, useRoute, usePreventRemove } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "@/context/AuthContext";
import { ApiHttpError, mobileApiFetch } from "@/lib/api";
import type { RootStackParamList } from "@/navigation/types";
import type { AttendanceListResponse, AttendanceSubmitResponse } from "@/types/api";
import { COLORS } from "@/theme/tokens";
import { OutlineButton, PrimaryButton } from "@/components/UiPrimitives";
import { RadiusRingCard } from "@/components/CoastalArt";
import { resolveEffectiveTimeLabel } from "@/utils/format";
import { Action, CaptureNotice, CapturePage, PermissionPanel, s, type NoticeKind } from "@/features/mobile-core/capture/CaptureUi";
import { useCapturePermission } from "@/features/mobile-core/capture/useCapturePermission";
import { checkRecording, confirmed, gpsErrors } from "@/features/mobile-core/capture/rules";
import { readPhoto } from "@/features/mobile-core/capture/photo";
import { measureGps } from "@/features/mobile-core/capture/gps";

type Sample = Awaited<ReturnType<typeof measureGps>>;

export function AttendanceCaptureScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "AttendanceCapture">>();
  const mode = route.params.mode;
  const { meToday, refreshToday } = useAuth();
  const permission = useCapturePermission();
  const [step, setStep] = useState<"camera" | "preview" | "gps_failed" | "done">("camera");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [gpsSample, setGpsSample] = useState<Sample | null>(null);
  const [result, setResult] = useState<AttendanceSubmitResponse | null>(null);
  const [errorInfo, setErrorInfo] = useState<{ code: string; message: string } | null>(null);
  const [recordedTime, setRecordedTime] = useState<string>();
  const [notice, setNotice] = useState<NoticeKind | null>(null);
  const [busy, setBusy] = useState("");
  const lock = useRef(false);
  const attempt = useRef<{ key: string; gps: Sample; date: string } | null>(null);
  const [retry, setRetry] = useState(false);
  const back = () => navigation.goBack();
  usePreventRemove(!!busy, () => {});

  async function run(label: string, operation: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label);
    setErrorInfo(null);
    try {
      await operation();
    } catch (err) {
      setErrorInfo({ code: "LOCAL", message: err instanceof Error ? err.message : "Silakan coba lagi." });
    } finally {
      lock.current = false;
      setBusy("");
    }
  }

  function retake() {
    if (lock.current) return;
    attempt.current = null;
    setRecordedTime(undefined);
    setNotice(null);
    setErrorInfo(null);
    setPhoto(null);
    setGpsSample(null);
    setRetry(false);
    setLoaded(false);
    setStep("camera");
  }

  function reMeasureGps() {
    void run("Mengukur lokasi…", async () => {
      setGpsSample(await measureGps());
      attempt.current = null;
      setRetry(false);
      setStep("preview");
    });
  }

  async function showRecorded(date: string) {
    setNotice("received");
    if (!date) return;
    try {
      const list = await withDeadline(mobileApiFetch<AttendanceListResponse>(
        "/api/v1/attendance?dateFrom=" + date + "&dateTo=" + date
      ), 15000);
      const day = list.items.find(item => item.work_date_wib === date);
      if (!day) return;
      const id = mode === "in" ? day.effective_in_event_id : day.effective_out_event_id;
      const time = resolveEffectiveTimeLabel(day.attendance_events, id, mode);
      if (/^\d{2}\.\d{2}$/.test(time)) setRecordedTime(time);
    } catch {
      // Recording was already confirmed. A missing timestamp must never unlock retry.
    }
  }

  async function verifyAttempt() {
    const previous = attempt.current;
    if (!previous) return false;
    const data = await withDeadline(refreshToday(), 18000);
    const status = checkRecording(data, previous.date, mode);
    if (status === "received") {
      await showRecorded(previous.date);
    } else if (status === "retry") {
      setNotice(null);
      setRetry(true);
      setErrorInfo({ code: "RETRY", message: "Presensi belum tercatat saat diperiksa. Kirim ulang dengan kunci yang sama." });
    } else {
      setNotice("unknown");
      setErrorInfo({ code: "CHECK", message: "Status belum dapat dipastikan. Periksa kembali sebelum mengirim ulang." });
    }
    return status === "retry";
  }

  function submitAttendance() {
    if (!photo || !loaded || notice || !permission.active || permission.state !== "camera") return;
    void run("Memeriksa foto…", async () => {
      if (retry) {
        setBusy("Memeriksa status…");
        if (!await verifyAttempt()) return;
        setErrorInfo(null);
      }
      try {
        if ((await readPhoto(photo.uri)).base64 !== photo.base64) throw new Error();
      } catch {
        setNotice("invalid");
        return;
      }
      if (!attempt.current) {
        setBusy("Mengambil lokasi…");
        const gps = gpsSample ?? await measureGps();
        setGpsSample(gps);
        attempt.current = { key: Crypto.randomUUID(), gps, date: meToday?.todayWib ?? "" };
      }
      const { gps, key } = attempt.current;
      const fields = { lat: gps.lat, lng: gps.lng, accuracy: gps.accuracy, sampled_at: gps.sampledAtIso, is_mock: gps.isMock };
      const form = new FormData();
      form.append("photo", { uri: photo.uri, name: "presensi_" + mode + ".jpg", type: "image/jpeg" } as unknown as Blob);
      for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
      setBusy("Mengirim presensi…");
      try {
        const res = await withDeadline(mobileApiFetch<AttendanceSubmitResponse>("/api/v1/attendance/" + mode, {
          method: "POST", idempotencyKey: key,
          body: retry ? { photoBase64: photo.base64, ...fields } : form,
          timeoutMs: 35000
        }), 40000);
        if (!confirmed(res, mode)) {
          setNotice("unknown");
          return;
        }
        setResult(res);
        setStep("done");
        void refreshToday();
      } catch (err) {
        if (!(err instanceof ApiHttpError) || err.status === 0 || err.status >= 500 || err.status === 408) {
          setNotice(err instanceof ApiHttpError && err.code === "NETWORK_ERROR" ? "offline" : "unknown");
        } else if (err.code === "ALREADY_RECORDED") {
          void refreshToday();
          await showRecorded(attempt.current.date);
        } else if (err.code === "IDEMPOTENCY_CONFLICT") {
          setNotice("unknown");
        } else if (["INVALID_PHOTO", "PHOTO_REQUIRED"].includes(err.code) || err.status === 413) {
          setNotice("invalid");
        } else {
          setErrorInfo({ code: err.code, message: err.message });
          if (gpsErrors.has(err.code)) setStep("gps_failed");
        }
      }
    });
  }

  if (step === "camera" || (step === "preview" && !notice && permission.state !== "camera")) {
    if (permission.state === "checking") return <CapturePage><ActivityIndicator color={COLORS.white} /></CapturePage>;
    if (permission.state !== "camera") {
      const denied = permission.state !== "permission";
      return (
        <CapturePage>
          <PermissionPanel denied={denied} primary={denied ? permission.settings : permission.request}
            retry={permission.state === "denied" ? permission.request : undefined}
            back={back} busy={permission.asking} message={permission.message} />
        </CapturePage>
      );
    }
    return (
      <CameraStage mode={mode} active={permission.active} back={back}
        onPhoto={file => { setPhoto(file); setStep("preview"); }} />
    );
  }

  if (step === "preview" && photo) {
    const unresolved = notice === "unknown" || notice === "offline";
    const received = notice === "received";
    return (
      <PhotoPreview photo={photo} location={meToday?.location?.name} busy={!!busy} back={back}
        caption={gpsSample ? "GPS sudah diambil" : "GPS diambil saat dikirim"}
        onLoad={() => setLoaded(true)}
        onError={() => { setLoaded(false); if (!attempt.current) setNotice("invalid"); }}>
        {notice && <CaptureNotice kind={notice} mode={mode} time={recordedTime} />}
        {errorInfo && <Text style={s.detail}>{errorInfo.message}</Text>}
        <View style={{ marginTop: 18 }}>
          {received ? <Action light title="Kembali ke beranda" press={busy ? undefined : back} /> :
            unresolved ? <Action light title={busy || "Cek status pengiriman"} busy={!!busy}
              press={() => run("Memeriksa status…", async () => { await verifyAttempt(); })} /> :
            notice !== "invalid" && <Action light title={busy || (retry ? "Kirim ulang" : "Pakai foto & kirim")}
              busy={!!busy} press={loaded && permission.active ? submitAttendance : undefined} />}
          {!unresolved && !received && <Action secondary light title="Ambil ulang" press={busy ? undefined : retake} />}
        </View>
      </PhotoPreview>
    );
  }

  if (step === "gps_failed") {
    return (
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.title}>Lokasi perlu dicek ulang</Text>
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
          <PrimaryButton title="Ukur ulang lokasi" onPress={reMeasureGps} loading={!!busy} />
          <OutlineButton
            title="Ajukan koreksi ke mentor"
            onPress={() =>
              navigation.replace("CorrectionForm", {
                prefillDate: meToday?.todayWib,
                prefillType: mode,
                prefillNote: errorInfo?.message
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
