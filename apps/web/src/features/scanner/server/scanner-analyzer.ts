import { z } from "zod";
import { INDUSTRIES } from "@career-os/shared";
import { getServerEnv, type ServerEnv } from "@/lib/env";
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

export type XyzSuggestion = z.infer<typeof xyzSuggestionSchema>;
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
  ServerEnv,
  "AI_PROVIDER_MODE" | "GEMINI_API_KEY" | "GEMINI_MODEL" | "AI_REQUEST_TIMEOUT_MS"
>;

/**
 * Creates the configured ScanAnalyzer implementation based on AI_PROVIDER_MODE.
 * Never silently falls back from gemini to mock.
 */
export function createScanAnalyzer(env: AnalyzerEnv = getServerEnv()): ScanAnalyzer {
  if (env.AI_PROVIDER_MODE === "gemini") {
    return createGeminiAnalyzer({
      apiKey: env.GEMINI_API_KEY.trim(),
      primaryModel: env.GEMINI_MODEL,
      timeoutMs: env.AI_REQUEST_TIMEOUT_MS
    });
  }

  return createMockAnalyzer();
}
