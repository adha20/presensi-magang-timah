import { NextRequest } from "next/server";
import { apiSuccess, apiError } from "@/lib/server/http";
import { toWibDateString, toWibTimeString } from "@/lib/domain/time-wib";

export async function GET(_request: NextRequest) {
  try {
    const now = new Date();
    return apiSuccess({
      status: "ok",
      service: "presensi-magang-timah-api",
      serverTimeUtc: now.toISOString(),
      serverDateWib: toWibDateString(now),
      serverTimeWib: toWibTimeString(now)
    });
  } catch (err) {
    return apiError(500, "HEALTH_CHECK_ERROR", (err as Error).message);
  }
}
