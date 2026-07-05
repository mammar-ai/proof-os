import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the workspace root to this repo. Without this, Next.js can
  // mis-infer the root from an unrelated lockfile in a parent directory
  // (e.g. a sibling project under Downloads/) on a shared machine.
  turbopack: {
    root: path.join(__dirname, "..", ".."),
  },
};

export default nextConfig;
