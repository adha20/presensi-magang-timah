import { apiSuccess } from "@/lib/server/http";
import { toWibDateString, toWibTimeString } from "@/lib/domain/time-wib";

/** Root endpoint khusus Backend API agar status layanan terlihat tanpa merender Web UI. */
export async function GET() {
  const now = new Date();
  return apiSuccess({
    service: "presensi-magang-timah-api",
    status: "ok",
    mode: "backend-only",
    healthEndpoint: "/api/v1/health",
    serverTimeUtc: now.toISOString(),
    serverDateWib: toWibDateString(now),
    serverTimeWib: toWibTimeString(now)
  });
}
