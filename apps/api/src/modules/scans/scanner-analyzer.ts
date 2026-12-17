import { z } from "zod";
import { INDUSTRIES, type XyzSuggestion } from "@career-os/shared";
import { getApiEnv, type ApiEnv } from "../../config/env";
import { createGeminiAnalyzer } from "./gemini-analyzer";
import { createMockAnalyzer } from "./mock-analyzer";

export const xyzSuggestionSchema = z.object({
  sectionContext: z.string().max(120).nullable().optional(),
  original: z.string(),
  rewritten: z.string(),
  reason: z.string()
});

export const aiScanOutputSchema = z.object({
  language: z.enum(["EN", "VI"]),
  industry: z.enum(INDUSTRIES),
  companyName: z.string().nullable(),
  jobTitle: z.string().nullable(),
  jobTitleAliases: z.array(z.string()).optional(),
  jdKeywords: z.array(z.string()),
  xyzSuggestions: z.array(xyzSuggestionSchema),
  summary: z.string().min(1).max(2000),
  formattedCvText: z.string().optional()
});

export type { XyzSuggestion };
export type AiScanOutput = z.infer<typeof aiScanOutputSchema>;

export interface AnalyzeInput {
  cvText: string;
  jdText: string;
  signal?: AbortSignal;
}

export interface ScanAnalyzer {
  analyze(input: AnalyzeInput): Promise<AiScanOutput>;
}

export type AnalyzerEnv = Pick<
  ApiEnv,
  "AI_PROVIDER_MODE" | "GEMINI_API_KEY" | "GEMINI_MODEL" | "AI_REQUEST_TIMEOUT_MS"
>;

export function createScanAnalyzer(env: AnalyzerEnv = getApiEnv()): ScanAnalyzer {
  if (env.AI_PROVIDER_MODE === "gemini") {
    return createGeminiAnalyzer({
      apiKey: env.GEMINI_API_KEY.trim(),
      primaryModel: env.GEMINI_MODEL,
      timeoutMs: env.AI_REQUEST_TIMEOUT_MS
    });
  }

  return createMockAnalyzer();
}
