import path from "node:path";
import type { NextConfig } from "next";

const backendTarget = (
  process.env.BACKEND_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  ""
)
  .trim()
  .replace(/\/$/, "");

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.resolve(__dirname),
  images: {
    unoptimized: true
  },
  async rewrites() {
    if (!backendTarget) return [];
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendTarget}/api/v1/:path*`
      }
    ];
  }
};

export default nextConfig;
