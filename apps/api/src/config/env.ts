import { z } from "zod";

const apiEnvSchema = z
  .object({
    DATABASE_URL: z.string().trim().min(1, "DATABASE_URL is required"),
    REDIS_URL: z
      .string()
      .trim()
      .min(1, "REDIS_URL is required")
      .default("redis://localhost:6379"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    JWT_ACCESS_SECRET: z
      .string()
      .min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
    JWT_REFRESH_SECRET: z
      .string()
      .min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
    AI_PROVIDER_MODE: z.enum(["gemini", "mock"]).default("mock"),
    GEMINI_API_KEY: z.string().optional().default(""),
    GEMINI_FALLBACK_API_KEY: z.string().trim().optional().default(""),
    GEMINI_MODEL: z.string().trim().min(1).default("gemini-4-hydrogen"),
    AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
    NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  })
  .superRefine((data, ctx) => {
    if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_REFRESH_SECRET"],
        message: "JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct",
      });
    }

    if (
      data.AI_PROVIDER_MODE === "gemini" &&
      data.GEMINI_API_KEY.trim().length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["GEMINI_API_KEY"],
        message: 'GEMINI_API_KEY is required when AI_PROVIDER_MODE is "gemini"',
      });
    }
  });

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function parseApiEnv(
  rawEnv: Record<string, string | undefined>,
): ApiEnv {
  const result = apiEnvSchema.safeParse(rawEnv);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid API environment configuration: ${formatted}`);
  }
  return result.data;
}

let cachedApiEnv: ApiEnv | null = null;

export function getApiEnv(): ApiEnv {
  if (process.env.NODE_ENV === "test" || process.env.VITEST === "true") {
    return parseApiEnv(process.env);
  }
  if (!cachedApiEnv) {
    cachedApiEnv = parseApiEnv(process.env);
  }
  return cachedApiEnv;
}
