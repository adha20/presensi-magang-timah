import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createTraceId, type ApiErrorPayload } from "./http";
import { writeAuditLog } from "./audit";

/**
 * Rate limiter S-04 berbasis sliding window di server.
 * Membatasi laju permintaan berulang per aktor / IP serta mencatat penolakan ke audit_logs
 * tanpa menyimpan isi pribadi, token, koordinat GPS, atau teks jurnal.
 */
interface BucketEntry {
  hits: number[];
}

const buckets = new Map<string, BucketEntry>();

export function getDefaultRateLimitMax(): number {
  const parsed = Number(process.env.RATE_LIMIT_MAX_PER_MIN || "60");
  if (!Number.isFinite(parsed) || parsed < 5 || parsed > 1000) {
    return 60;
  }
  return Math.floor(parsed);
}

export function extractClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function evaluateSlidingWindow(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
  nowMs?: number;
}): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const nowMs = params.nowMs ?? Date.now();
  const cutoff = nowMs - params.windowMs;
  const entry = buckets.get(params.key) ?? { hits: [] };
  entry.hits = entry.hits.filter((ts) => ts > cutoff);

  if (entry.hits.length >= params.maxRequests) {
    const oldest = entry.hits[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + params.windowMs - nowMs) / 1000));
    buckets.set(params.key, entry);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  entry.hits.push(nowMs);
  buckets.set(params.key, entry);
  return {
    allowed: true,
    remaining: Math.max(0, params.maxRequests - entry.hits.length),
    retryAfterSeconds: 0
  };
}

export function resetRateLimitStore(): void {
  buckets.clear();
}

export async function enforceRateLimit(params: {
  request: NextRequest;
  scope: string;
  actorId?: string | null;
  maxRequests?: number;
  windowMs?: number;
  auditOnBlock?: boolean;
}): Promise<NextResponse<ApiErrorPayload> | null> {
  const maxRequests = params.maxRequests ?? getDefaultRateLimitMax();
  const windowMs = params.windowMs ?? 60_000;
  const subject = params.actorId ? `user:${params.actorId}` : `ip:${extractClientIp(params.request)}`;
  const key = `${params.scope}:${subject}`;

  const result = evaluateSlidingWindow({ key, maxRequests, windowMs });
  if (result.allowed) {
    return null;
  }

  if (params.auditOnBlock !== false) {
    try {
      await writeAuditLog({
        actorId: params.actorId ?? null,
        action: "rate_limit_exceeded",
        targetType: "api_endpoint",
        targetId: params.scope,
        metadataSafe: {
          limit: maxRequests,
          windowSeconds: Math.round(windowMs / 1000)
        }
      });
    } catch {
      // Abaikan kegagalan audit agar respons 429 tetap terkirim
    }
  }

  return NextResponse.json<ApiErrorPayload>(
    {
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: `Terlalu banyak permintaan. Coba kembali dalam ${result.retryAfterSeconds} detik.`,
        traceId: createTraceId()
      }
    },
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(result.retryAfterSeconds)
      }
    }
  );
}
