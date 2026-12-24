import type { NextConfig } from "next";
import { buildSecurityHeaders } from "./src/lib/http-security";

const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: "26mb" } },
  async headers() {
    const security = [...buildSecurityHeaders(process.env.NODE_ENV === "production")];
    return [
      {
        source: "/(.*)",
        headers: security,
      },
    ];
  },
};

export default nextConfig;
