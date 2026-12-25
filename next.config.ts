import type { NextConfig } from "next";

if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_WORKSPACE_API_MODE === "legacy") {
  throw new Error("Production frontend builds must use the authenticated backend BFF.");
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
};

export default nextConfig;
