import { z } from "zod";

const envSchema = z.object({
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  API_INTERNAL_URL: z.string().url().default("http://localhost:4000"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
});

export type ServerEnv = z.infer<typeof envSchema>;

export function parseEnv(
  rawEnv: Record<string, string | undefined>,
): ServerEnv {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return result.data;
}

let cachedServerEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (process.env.NODE_ENV === "test" || process.env.VITEST === "true") {
    return parseEnv(process.env);
  }
  if (!cachedServerEnv) {
    cachedServerEnv = parseEnv(process.env);
  }
  return cachedServerEnv;
}
