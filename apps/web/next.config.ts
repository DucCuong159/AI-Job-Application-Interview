import { existsSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

const rootEnvPath = path.resolve(import.meta.dirname, "../../.env");
if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}

const nextConfig: NextConfig = {
  transpilePackages: ["@career-os/shared"],
  serverExternalPackages: ["@prisma/client", "bcryptjs", "unpdf", "mammoth"]
};

export default nextConfig;
