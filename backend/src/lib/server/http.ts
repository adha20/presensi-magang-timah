import crypto from "node:crypto";
import { NextResponse } from "next/server";

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    traceId: string;
  };
}

export function createTraceId(): string {
  return crypto.randomUUID();
}

export function apiSuccess<T>(data: T, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

export function apiError(
  status: number,
  code: string,
  message: string,
  traceId = createTraceId()
) {
  return NextResponse.json<ApiErrorPayload>(
    {
      error: {
        code,
        message,
        traceId
      }
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store"
      }
    }
  );
}
