import { NextRequest, NextResponse } from "next/server";

const ALLOWED_METHODS = "GET, POST, PATCH, PUT, DELETE, OPTIONS";
const ALLOWED_HEADERS = "Authorization, Content-Type, Idempotency-Key, X-Requested-With";

function matchesOriginRule(rule: string, origin: string): boolean {
  if (rule === "*") return true;
  if (rule === origin) return true;
  const wildcardIdx = rule.indexOf("://*.");
  if (wildcardIdx !== -1) {
    const schemePrefix = rule.slice(0, wildcardIdx + 3);
    const domainSuffix = rule.slice(wildcardIdx + 4); // ".example.com"
    if (origin.startsWith(schemePrefix) && origin.endsWith(domainSuffix)) {
      return origin.length > schemePrefix.length + domainSuffix.length;
    }
  }
  return false;
}

export function resolveAllowedCorsOrigin(requestOrigin: string | null): string | null {
  const configured = (process.env.CORS_ALLOWED_ORIGINS || "").trim();
  if (!configured || configured === "*") {
    return requestOrigin ?? "*";
  }
  if (!requestOrigin) {
    return null;
  }
  const rules = configured
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return rules.some((rule) => matchesOriginRule(rule, requestOrigin)) ? requestOrigin : null;
}

export function buildCorsHeaders(requestOrigin: string | null): Headers {
  const headers = new Headers();
  const allowedOrigin = resolveAllowedCorsOrigin(requestOrigin);
  if (allowedOrigin) {
    headers.set("Access-Control-Allow-Origin", allowedOrigin);
    if (allowedOrigin !== "*") {
      headers.set("Access-Control-Allow-Credentials", "true");
      headers.set("Vary", "Origin");
    }
  }
  headers.set("Access-Control-Allow-Methods", ALLOWED_METHODS);
  headers.set("Access-Control-Allow-Headers", ALLOWED_HEADERS);
  headers.set("Access-Control-Max-Age", "86400");
  return headers;
}

export function middleware(request: NextRequest) {
  const origin = request.headers.get("origin");
  const corsHeaders = buildCorsHeaders(origin);

  if (request.method === "OPTIONS") {
    return new NextResponse(null, {
      status: 204,
      headers: corsHeaders
    });
  }

  const response = NextResponse.next();
  corsHeaders.forEach((value, key) => {
    response.headers.set(key, value);
  });
  return response;
}

export const config = {
  matcher: ["/", "/api/:path*"]
};
