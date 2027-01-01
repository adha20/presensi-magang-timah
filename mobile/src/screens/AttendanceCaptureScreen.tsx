import React, { useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { AttendanceReceipt } from "@/features/mobile-core/capture/AttendanceReceipt";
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
import { receiptDate, recordedLocation, type ReceiptData } from "@/features/mobile-core/capture/receipt";
import { LocationView } from "@/features/mobile-core/capture/LocationView";
import { resolveEffectiveTimeLabel } from "@/utils/format";
import { Action, CaptureNotice, CapturePage, PermissionPanel, s, type NoticeKind } from "@/features/mobile-core/capture/CaptureUi";
import { useCapturePermission } from "@/features/mobile-core/capture/useCapturePermission";
import { captureRejection, checkRecording, confirmed } from "@/features/mobile-core/capture/rules";
import { readPhoto } from "@/features/mobile-core/capture/photo";
import { LocationSettingsError, locationMetrics, measureGps, sampleIssue } from "@/features/mobile-core/capture/gps";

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
  const [result, setResult] = useState<ReceiptData | null>(null);
  const [errorInfo, setErrorInfo] = useState<{ code: string; message: string; settings?: LocationSettingsError["target"] } | null>(null);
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
      setErrorInfo({ code: "LOCAL", settings: err instanceof LocationSettingsError ? err.target : undefined, message: err instanceof Error ? err.message : "Silakan coba lagi." });
    } finally {
      lock.current = false;
      setBusy("");
    }
  }

  function retake() {
    if (!lock.current) resetCapture();
  }

  function resetCapture() {
    attempt.current = null;
    setFaceFailure(null);
    setRecordedTime(undefined);
    setNotice(null);
    setErrorInfo(null);
    setPhoto(null);
    setGpsSample(null);
    setRetry(false);
    setLoaded(false);
    setStep("camera");
  }

  const [faceFailure, setFaceFailure] = useState<string | null>(null);
  const date = meToday?.todayWib;
  const access = meToday?.internship.accessMode;
  const canCorrect = date && (access === "active" || access === "grace_period");
  function correct(category: "gps_inaccurate" | "face_verification", note?: string) {
    if (canCorrect && !lock.current) navigation.replace("CorrectionForm", {
      prefillDate: date, prefillType: mode, prefillNote: note, prefillReasonCategory: category
    });
  }

  const office = meToday?.location ?? null;

  function invalidPhotoNotice() {
    return gpsSample && sampleIssue(gpsSample, office) ? "restart" : "invalid";
  }

  async function photoIntact() {
    if (!photo) return false;
    try {
      return (await readPhoto(photo.uri)).base64 === photo.base64;
    } catch {
      return false;
    }
  }

  async function freshSample(previous: Sample | null, forceNew = false) {
    let sample: Sample;
    try {
      sample = previous ?? await measureGps(!forceNew);
    } catch (error) {
      setGpsSample(null);
      setStep("gps_failed");
      throw error;
    }
    setGpsSample(sample);
    const issue = sampleIssue(sample, office);
    if (issue) {
      setStep("gps_failed");
      setErrorInfo({ code: issue, message: "" });
      return null;
    }
    return sample;
  }

  function reMeasureGps() {
    void run("Mengukur lokasi…", async () => {
      if (!await photoIntact()) {
        // A server GPS rejection alone does not prove a second local failure.
        setNotice(invalidPhotoNotice());
        setStep("preview");
        return;
      }
      if (!await freshSample(null, true)) return;
      attempt.current = null;
      setRetry(false);
      setStep("preview");
    });
  }

  function attendanceFor(date: string) {
    return withDeadline(mobileApiFetch<AttendanceListResponse>(
      "/api/v1/attendance?dateFrom=" + date + "&dateTo=" + date
    ), 15000);
  }

  async function showRecorded(date: string) {
    setNotice("received");
    if (!date) return;
    try {
      const list = await attendanceFor(date);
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
    } else if (status === "retry" && sampleIssue(previous.gps, office)) {
      // Changing GPS changes the request hash. Never replace an unresolved attempt.
      setNotice("unknown");
      setErrorInfo({ code: "CHECK", message: "GPS lama tidak dapat dipakai ulang. Periksa status di Beranda sebelum memulai lagi." });
      return false;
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
      if (!await photoIntact()) {
        if (retry) {
          setNotice("unknown");
          setErrorInfo({ code: "CHECK", message: "Foto awal tidak tersedia. Periksa status di Beranda." });
        } else {
          setNotice(invalidPhotoNotice());
        }
        return;
      }
      if (!attempt.current) {
        setBusy("Mengambil lokasi…");
        const gps = await freshSample(gpsSample);
        if (!gps) return;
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
        const date = receiptDate(res.serverTimeUtc);
        setResult({ ...res, date, name: meToday?.actor.fullName, accuracy: gps.accuracy, radius: null });
        if (date) {
          void attendanceFor(date).then(list => {
            const snapshot = recordedLocation(list.items, res);
            if (snapshot) setResult(current => current && ({
              ...current, ...snapshot, accuracy: snapshot.accuracy ?? current.accuracy
            }));
          }).catch(() => {
            // The receipt is confirmed even when the optional location lookup fails.
          });
        }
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
        } else {
          const recovery = captureRejection(err.code, err.status);
          if (recovery) {
            attempt.current = null;
            setRetry(false);
          }
          if (recovery === "camera") {
            resetCapture();
          } else if (recovery === "location") {
            setErrorInfo({ code: err.code, message: err.message });
            setStep("gps_failed");
          } else if (recovery) {
            if (err.status === 422 && (err.code.startsWith("FACE_") || err.code === "INVALID_PHOTO")) {
              setFaceFailure(err.message);
            }
            setNotice(recovery);
          } else {
            setErrorInfo({ code: err.code, message: err.message });
          }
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
    const leave = notice === "received" || notice === "enrollment" || notice === "service";
    return (
      <PhotoPreview photo={photo} location={meToday?.location?.name} busy={!!busy} back={back}
        feedback={notice && <CaptureNotice kind={notice} mode={mode} time={recordedTime} />}
        caption={gpsSample ? "GPS sudah diambil" : "GPS diambil saat dikirim"}
        onLoad={() => setLoaded(true)}
        onError={() => { setLoaded(false); if (!attempt.current) setNotice(current => current ?? invalidPhotoNotice()); }}>
        {errorInfo && <Text style={s.detail}>{errorInfo.message}</Text>}
        <View style={{ marginTop: 18 }}>
          {leave ? <Action light hideCheck={notice !== "received"} title="Kembali ke beranda" press={busy ? undefined : back} /> :
            unresolved ? <Action light title={busy || "Cek status pengiriman"} busy={!!busy}
              press={() => run("Memeriksa status…", async () => { await verifyAttempt(); })} /> :
            !notice && <Action light title={busy || (retry ? "Kirim ulang" : "Pakai foto & kirim")}
              busy={!!busy} press={loaded && permission.active ? submitAttendance : undefined} />}
          {!unresolved && !leave && !retry && (
            <Action secondary light title={notice === "restart" ? "Ulangi presensi" : "Ambil ulang"}
              press={busy ? undefined : retake} />
          )}
          {faceFailure && canCorrect && (
            <Action secondary light title="Ajukan koreksi ke mentor"
              press={busy ? undefined : () => correct("face_verification", faceFailure)} />
          )}
        </View>
      </PhotoPreview>
    );
  }

  if (step === "gps_failed") {
    return <LocationView {...locationMetrics(office, gpsSample)} name={office?.name}
      busy={!!busy} back={back} measure={reMeasureGps} settings={errorInfo?.settings}
      code={errorInfo?.code ?? "LOCAL"} message={errorInfo?.message}
      correct={canCorrect ? () => correct("gps_inaccurate", errorInfo?.message) : undefined} />;
  }

  return result ? <AttendanceReceipt data={result} home={back} /> : null;
}
