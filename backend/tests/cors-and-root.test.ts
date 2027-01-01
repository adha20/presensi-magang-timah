import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { GET as rootGet } from "@/app/route";
import { middleware } from "@/middleware";

describe("Backend-only Root & CORS Middleware", () => {
  const origCors = process.env.CORS_ALLOWED_ORIGINS;

  afterEach(() => {
    if (origCors === undefined) {
      delete process.env.CORS_ALLOWED_ORIGINS;
    } else {
      process.env.CORS_ALLOWED_ORIGINS = origCors;
    }
  });

  it("GET / mengembalikan JSON status API backend-only tanpa HTML Web UI", async () => {
    const res = await rootGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      service: "presensi-magang-timah-api",
      status: "ok",
      mode: "backend-only",
      healthEndpoint: "/api/v1/health"
    });
  });

  it("middleware mengembalikan 204 preflight CORS untuk request Web & mendukung CORS_ALLOWED_ORIGINS", () => {
    process.env.CORS_ALLOWED_ORIGINS = "http://localhost:3001,https://*.vercel.app";

    const allowedReq = new NextRequest("http://localhost:3000/api/v1/me", {
      method: "OPTIONS",
      headers: { origin: "https://presensi-timah-web.vercel.app" }
    });
    const allowedRes = middleware(allowedReq);
    expect(allowedRes.status).toBe(204);
    expect(allowedRes.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://presensi-timah-web.vercel.app"
    );
    expect(allowedRes.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");

    const blockedReq = new NextRequest("http://localhost:3000/api/v1/me", {
      method: "OPTIONS",
      headers: { origin: "https://evil-site.example" }
    });
    const blockedRes = middleware(blockedReq);
    expect(blockedRes.status).toBe(204);
    expect(blockedRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});
