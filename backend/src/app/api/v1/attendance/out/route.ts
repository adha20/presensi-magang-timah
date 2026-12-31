import { NextRequest } from "next/server";
import { handleRegularAttendanceSubmission } from "@/lib/server/regular-attendance";

export async function POST(request: NextRequest) {
  return handleRegularAttendanceSubmission(request, "out");
}
