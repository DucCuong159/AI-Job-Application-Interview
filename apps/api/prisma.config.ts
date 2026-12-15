import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "prisma/config";

const rootEnvPath = path.resolve(import.meta.dirname, "../../.env");
const appEnvPath = path.resolve(import.meta.dirname, ".env");

if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}
if (existsSync(appEnvPath)) {
  process.loadEnvFile(appEnvPath);
}

// `prisma validate` and `prisma generate` never open a DB connection,
// so supply a syntactically valid placeholder if `.env` has not been created yet.
if (
  !process.env.DATABASE_URL &&
  (process.argv.includes("validate") || process.argv.includes("generate"))
) {
  process.env.DATABASE_URL = "postgresql://placeholder:placeholder@localhost:5432/placeholder";
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    seed: "tsx prisma/seed.ts"
  }
});
