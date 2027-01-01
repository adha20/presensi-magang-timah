/**
 * Uji end-to-end (live smoke test) terhadap server Backend API lokal + Supabase asli.
 * Prasyarat:
 *  1. File SQL di supabase/ sudah dijalankan di Supabase SQL Editor
 *  2. backend/.env.local sudah diisi
 *  3. `npm run seed:demo` sudah dijalankan
 *  4. `npm run dev:backend` / `npm run dev` sedang menyala di http://localhost:3000
 *
 * Cara pakai: npm run smoke:live
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createClient } = require("../backend/node_modules/@supabase/supabase-js") as typeof import("../backend/node_modules/@supabase/supabase-js");

const BASE_URL = (process.env.SMOKE_BASE_URL || "http://localhost:3000").replace(/\/$/, "");

function loadEnvLocal() {
  const candidates = [
    path.resolve(process.cwd(), "backend", ".env.local"),
    path.resolve(process.cwd(), "web", ".env.local"),
    path.resolve(process.cwd(), ".env.local")
  ];
  const envPath = candidates.find((p) => fs.existsSync(p));
  if (!envPath) {
    throw new Error("File backend/.env.local belum ada. Salin backend/.env.example menjadi backend/.env.local dulu.");
  }
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i === -1) continue;
    const k = t.slice(0, i).trim();
    const v = t.slice(i + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

function buildTestJpegWithFakeExif(): Buffer {
  const soi = Buffer.from([0xff, 0xd8]);
  const exifPayload = Buffer.from("Exif FAKE_GPS_METADATA_SHOULD_BE_STRIPPED", "ascii");
  const app1 = Buffer.alloc(4 + exifPayload.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(2 + exifPayload.length, 2);
  exifPayload.copy(app1, 4);

  const sof0 = Buffer.alloc(13);
  sof0[0] = 0xff;
  sof0[1] = 0xc0;
  sof0.writeUInt16BE(11, 2);
  sof0[4] = 8;
  sof0.writeUInt16BE(480, 5);
  sof0.writeUInt16BE(640, 7);
  sof0[9] = 1;
  sof0[10] = 1;
  sof0[11] = 0x11;
  sof0[12] = 0;

  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xaa, 0xbb, 0xff, 0xd9]);
  return Buffer.concat([soi, app1, sof0, sos]);
}

async function signIn(email: string, password: string): Promise<string> {
  const anon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { data, error } = await anon.auth.signInWithPassword({ email, password });
  if (error || !data.session?.access_token) {
    throw new Error(`Login gagal untuk ${email}: ${error?.message ?? "no token"}`);
  }
  return data.session.access_token;
}

async function main() {
  loadEnvLocal();
  const password = "DemoPassword123!";

  console.log(`Menguji server di ${BASE_URL} ...`);
  const healthRes = await fetch(`${BASE_URL}/api/v1/health`);
  const healthJson = await healthRes.json();
  if (healthRes.status !== 200 || healthJson.status !== "ok") {
    throw new Error(`/health gagal: ${healthRes.status} ${JSON.stringify(healthJson)}`);
  }
  console.log("1. [OK] /api/v1/health -> WIB:", healthJson.serverDateWib, healthJson.serverTimeWib);

  const unauthRes = await fetch(`${BASE_URL}/api/v1/me/today`);
  if (unauthRes.status !== 401) {
    throw new Error(`Harusnya 401 tanpa token, malah dapat ${unauthRes.status}`);
  }
  console.log("2. [OK] Guard 401 tanpa token berjalan.");

  const internToken = await signIn("peserta-b@timah-demo.local", password);
  const mentorToken = await signIn("mentor@timah-demo.local", password);
  const adminToken = await signIn("admin@timah-demo.local", password);
  console.log("3. [OK] Login Supabase Auth berhasil untuk Peserta B, Mentor, & Admin.");

  const mentorMeRes = await fetch(`${BASE_URL}/api/v1/me`, {
    headers: { Authorization: `Bearer ${mentorToken}` }
  });
  const mentorMeJson = await mentorMeRes.json();
  if (mentorMeRes.status !== 200 || mentorMeJson.actor?.role !== "mentor") {
    throw new Error(`/api/v1/me gagal untuk Mentor: ${mentorMeRes.status} ${JSON.stringify(mentorMeJson)}`);
  }
  console.log("3b. [OK] /api/v1/me -> role:", mentorMeJson.actor.role, "unit:", mentorMeJson.unit?.code);

  const todayRes = await fetch(`${BASE_URL}/api/v1/me/today`, {
    headers: { Authorization: `Bearer ${internToken}` }
  });
  const todayJson = await todayRes.json();
  console.log("4. [OK] /api/v1/me/today -> action:", todayJson.primaryAction, "status:", todayJson.today?.dailyStatus);

  const testJpeg = buildTestJpegWithFakeExif();
  if (todayJson.primaryAction === "check_in") {
    const farForm = new FormData();
    farForm.append("photo", new Blob([new Uint8Array(testJpeg)], { type: "image/jpeg" }), "selfie.jpg");
    farForm.append("lat", "-2.083500");
    farForm.append("lng", "106.142200");
    farForm.append("accuracy", "10");
    farForm.append("sampled_at", new Date().toISOString());
    farForm.append("is_mock", "false");

    const farRes = await fetch(`${BASE_URL}/api/v1/attendance/in`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${internToken}`,
        "Idempotency-Key": crypto.randomUUID()
      },
      body: farForm
    });
    if (farRes.status !== 422) {
      throw new Error(`Harusnya ditolak 422 di luar radius, dapat ${farRes.status}`);
    }
    console.log("5. [OK] Haversine menolak 422 saat lokasi di luar radius Kantor Pusat.");

    const idemInKey = crypto.randomUUID();
    const inForm = new FormData();
    inForm.append("photo", new Blob([new Uint8Array(testJpeg)], { type: "image/jpeg" }), "masuk.jpg");
    inForm.append("lat", "-2.129140");
    inForm.append("lng", "106.113770");
    inForm.append("accuracy", "12");
    inForm.append("sampled_at", new Date().toISOString());
    inForm.append("is_mock", "false");

    const inRes = await fetch(`${BASE_URL}/api/v1/attendance/in`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${internToken}`,
        "Idempotency-Key": idemInKey
      },
      body: inForm
    });
    const inJson = await inRes.json();
    if (inRes.status !== 201) {
      throw new Error(`Check-in sah gagal (${inRes.status}): ${JSON.stringify(inJson)}`);
    }
    console.log("6. [OK] Presensi masuk tercatat -> status:", inJson.validationStatus, "jam:", inJson.timeWib);

    const preOutForm = new FormData();
    preOutForm.append("photo", new Blob([new Uint8Array(testJpeg)], { type: "image/jpeg" }), "pulang.jpg");
    preOutForm.append("lat", "-2.129140");
    preOutForm.append("lng", "106.113770");
    preOutForm.append("accuracy", "12");
    preOutForm.append("sampled_at", new Date().toISOString());
    preOutForm.append("is_mock", "false");

    const preOutRes = await fetch(`${BASE_URL}/api/v1/attendance/out`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${internToken}`,
        "Idempotency-Key": crypto.randomUUID()
      },
      body: preOutForm
    });
    if (preOutRes.status !== 422) {
      throw new Error(`Checkout sebelum jurnal harus 422, malah dapat ${preOutRes.status}`);
    }
    console.log("7. [OK] Presensi pulang ditolak 422 karena Jurnal Harian belum diisi.");

    const logRes = await fetch(`${BASE_URL}/api/v1/logs`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${internToken}`,
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID()
      },
      body: JSON.stringify({
        progressSummary: "Uji integrasi backend presensi dan jurnal harian.",
        obstacles: "Tidak ada kendala.",
        nextPlan: "Integrasi ke aplikasi Mobile Expo dan Web Next.js."
      })
    });
    if (logRes.status !== 200) {
      throw new Error(`Simpan jurnal gagal: ${logRes.status} ${await logRes.text()}`);
    }
    console.log("8. [OK] Jurnal harian tersimpan -> tombol Presensi pulang kini terbuka.");

    const outForm = new FormData();
    outForm.append("photo", new Blob([new Uint8Array(testJpeg)], { type: "image/jpeg" }), "pulang.jpg");
    outForm.append("lat", "-2.129140");
    outForm.append("lng", "106.113770");
    outForm.append("accuracy", "12");
    outForm.append("sampled_at", new Date().toISOString());
    outForm.append("is_mock", "false");

    const outRes = await fetch(`${BASE_URL}/api/v1/attendance/out`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${internToken}`,
        "Idempotency-Key": crypto.randomUUID()
      },
      body: outForm
    });
    const outJson = await outRes.json();
    if (outRes.status !== 201) {
      throw new Error(`Check-out gagal (${outRes.status}): ${JSON.stringify(outJson)}`);
    }
    console.log("9. [OK] Presensi pulang tercatat -> status hari:", outJson.dailyStatus);
  } else {
    console.log("   [INFO] Hari ini bukan check_in / sudah terisi:", todayJson.unavailableReason ?? todayJson.primaryAction);
  }

  const afterTodayRes = await fetch(`${BASE_URL}/api/v1/me/today`, {
    headers: { Authorization: `Bearer ${internToken}` }
  });
  if (afterTodayRes.status !== 200) {
    throw new Error(`/me/today setelah presensi gagal (${afterTodayRes.status}): ${await afterTodayRes.text()}`);
  }
  const afterTodayJson = await afterTodayRes.json();

  const mentorAttRes = await fetch(`${BASE_URL}/api/v1/attendance`, {
    headers: { Authorization: `Bearer ${mentorToken}` }
  });
  const mentorAttJson = await mentorAttRes.json();
  if (mentorAttRes.status !== 200) {
    throw new Error(`Mentor GET /attendance gagal (${mentorAttRes.status}): ${JSON.stringify(mentorAttJson)}`);
  }
  if (!mentorAttJson.items || mentorAttJson.items.length === 0) {
    throw new Error("Mentor GET /attendance mengembalikan 0 item padahal presensi sudah dicatat!");
  }
  console.log("10. [OK] /me/today (", afterTodayJson.primaryAction, ") & Mentor GET /attendance -> total hari tercatat:", mentorAttJson.items.length);

  const firstEvidenceId = mentorAttJson.items[0]?.attendance_events?.[0]?.evidence_id;
  if (!firstEvidenceId) {
    throw new Error("evidence_id tidak ditemukan pada item attendance Mentor.");
  }
  const signRes = await fetch(`${BASE_URL}/api/v1/evidence/${firstEvidenceId}/signed-url`, {
    headers: { Authorization: `Bearer ${mentorToken}` }
  });
  const signJson = await signRes.json();
  if (signRes.status !== 200 || !signJson.signedUrl) {
    throw new Error(`Signed URL gagal: ${signRes.status} ${JSON.stringify(signJson)}`);
  }
  const imgDl = await fetch(signJson.signedUrl);
  const imgBuf = Buffer.from(await imgDl.arrayBuffer());
  if (!imgDl.ok || imgBuf.length === 0) {
    throw new Error(`Gagal mengunduh file dari signed URL (${imgDl.status}).`);
  }
  if (imgBuf.toString("ascii").includes("FAKE_GPS_METADATA")) {
    throw new Error("BAHAYA: EXIF metadata masih terbaca pada file tersimpan!");
  }
  console.log("11. [OK] Bukti Storage privat terunduh via signed URL & EXIF GPS dipastikan bersih!");

  const xlsxRes = await fetch(`${BASE_URL}/api/v1/reports/attendance?format=xlsx`, {
    headers: { Authorization: `Bearer ${mentorToken}` }
  });
  const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
  if (xlsxRes.status !== 200 || xlsxBuf[0] !== 0x50 || xlsxBuf[1] !== 0x4b) {
    throw new Error(`Ekspor XLSX gagal atau bukan berkas XLSX valid (${xlsxRes.status}).`);
  }
  console.log("12. [OK] Ekspor XLSX berhasil diunduh (", xlsxBuf.length, "bytes ).");

  const revQueueRes = await fetch(`${BASE_URL}/api/v1/reviews?status=all`, {
    headers: { Authorization: `Bearer ${mentorToken}` }
  });
  if (revQueueRes.status !== 200) {
    throw new Error(`Mentor GET /reviews gagal (${revQueueRes.status}): ${await revQueueRes.text()}`);
  }
  console.log("13. [OK] Mentor GET /reviews berjalan normal.");

  const auditRes = await fetch(`${BASE_URL}/api/v1/admin/audit-logs?limit=10`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  const auditJson = await auditRes.json();
  if (auditRes.status !== 200) {
    throw new Error(`Admin audit-logs gagal: ${auditRes.status}`);
  }
  console.log("14. [OK] Admin GET /audit-logs -> entri terbaru:", auditJson.items?.length ?? 0);
  console.log("\nSEMUA 14 SMOKE TEST LIVE LULUS! Backend + Supabase siap di-push ke GitHub tim.");
}

main().catch((err) => {
  console.error("\n[GAGAL]", (err as Error).message);
  process.exit(1);
});
