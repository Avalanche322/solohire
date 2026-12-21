import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  // Every page shows live data from a local database, so nothing is prerendered or cached.
  serverExternalPackages: ["@anthropic-ai/claude-agent-sdk", "pg", "unpdf", "playwright-core"],
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};

export default nextConfig;
