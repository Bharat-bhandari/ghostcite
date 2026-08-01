import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Traces the minimal server into .next/standalone for the Docker image.
  output: "standalone",
};

export default nextConfig;
