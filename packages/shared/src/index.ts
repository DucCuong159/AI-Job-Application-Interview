import { z } from "zod";

export const APP_NAME = "AI Career & Interview OS" as const;

export const healthStatusSchema = z.object({
  status: z.literal("ok"),
  service: z.string().trim().min(1, "Service name is required"),
  timestamp: z.iso.datetime(),
});

export type HealthStatus = z.infer<typeof healthStatusSchema>;

/** Creates a validated health status payload for a workspace service. */
export function createHealthStatus(service: string): HealthStatus {
  return healthStatusSchema.parse({
    status: "ok",
    service,
    timestamp: new Date().toISOString(),
  });
}

export {
  INDUSTRIES,
  INDUSTRY_LABELS,
  type IndustryType,
} from "./constants/industries";
export {
  loginSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from "./schemas/auth.schema";
