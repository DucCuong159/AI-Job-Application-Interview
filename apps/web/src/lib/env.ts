import { z } from "zod";

const envSchema = z
  .object({
    DATABASE_URL: z.string().trim().min(1, "DATABASE_URL is required"),
    JWT_ACCESS_SECRET: z
      .string()
      .min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
    JWT_REFRESH_SECRET: z
      .string()
      .min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
    AI_PROVIDER_MODE: z.enum(["gemini", "mock"]).default("mock"),
    GEMINI_API_KEY: z.string().optional().default(""),
    GEMINI_MODEL: z.string().trim().min(1).default("gemini-4-hydrogen"),
    AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
    NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000")
  })
  .superRefine((data, ctx) => {
    if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_REFRESH_SECRET"],
        message: "JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct"
      });
    }

    const hasGeminiKey = data.GEMINI_API_KEY.trim().length > 0;

    if (data.AI_PROVIDER_MODE === "gemini" && !hasGeminiKey) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["GEMINI_API_KEY"],
        message: 'GEMINI_API_KEY is required when AI_PROVIDER_MODE is "gemini"'
      });
    }
  });

export type ServerEnv = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: Record<string, string | undefined>): ServerEnv {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return result.data;
}

export function getServerEnv(): ServerEnv {
  return parseEnv(process.env);
}

