import { GoogleGenAI } from "@google/genai";
import type { EmailLanguage } from "@career-os/shared";
import type { z } from "zod";
import {
  extractInteractionText,
  isFallbackEligibleError,
  isTimeoutError,
  type CreateInteractionFn
} from "./gemini-analyzer";

export const OUTREACH_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"] as const;

export interface OutreachPromptParams {
  cvText: string;
  jdText: string;
  companyName: string;
  jobTitle: string;
  language: EmailLanguage;
}

export interface RunStructuredOutreachOptions<T> {
  apiKey: string;
  systemInstruction: string;
  params: OutreachPromptParams;
  jsonSchema: Record<string, unknown>;
  responseSchema: z.ZodType<T>;
  temperature: number;
  generatorLabel: string;
  timeoutMs?: number;
  createInteractionFn?: CreateInteractionFn;
  signal?: AbortSignal;
}

/** Extracts a clean candidate display name from the top lines of CV text. */
export function extractCandidateNameFromCv(cvText: string): string {
  for (const rawLine of cvText.split(/\r?\n/)) {
    const clean = rawLine.replace(/^#{1,3}\s+/, "").trim();
    if (clean.length >= 2 && clean.length <= 60 && !clean.includes("@")) {
      return clean;
    }
  }
  return "Candidate";
}

/** Formats untrusted CV, JD, company, and job title fields into tagged XML prompt blocks. */
export function buildOutreachPrompt(params: OutreachPromptParams): string {
  return [
    `<target_language>${params.language}</target_language>`,
    `<company>${params.companyName}</company>`,
    `<job_title>${params.jobTitle}</job_title>`,
    `<cv>\n${params.cvText.slice(0, 6000)}\n</cv>`,
    `<jd>\n${params.jdText.slice(0, 4000)}\n</jd>`
  ].join("\n");
}

/**
 * Executes a structured JSON outreach generation call via `@google/genai` Interactions API
 * with bounded deadline budgeting and fallback on transient 429/5xx/timeout errors.
 */
export async function runStructuredOutreachInteraction<T>(
  options: RunStructuredOutreachOptions<T>
): Promise<T> {
  const totalTimeoutMs = options.timeoutMs ?? 20_000;
  const deadline = Date.now() + totalTimeoutMs;
  const runInteraction: CreateInteractionFn =
    options.createInteractionFn ??
    (() => {
      const ai = new GoogleGenAI({ apiKey: options.apiKey });
      return (p, reqOpts) => ai.interactions.create(p, reqOpts);
    })();

  const inputPrompt = buildOutreachPrompt(options.params);

  for (const [index, modelId] of OUTREACH_MODELS.entries()) {
    if (options.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    const remainingMs = deadline - Date.now();
    if (remainingMs < 3_000) {
      break;
    }

    const hasNext = index < OUTREACH_MODELS.length - 1;
    const attemptTimeoutMs =
      hasNext && remainingMs > 10_000
        ? Math.max(5_000, Math.floor(remainingMs * 0.65))
        : remainingMs;

    const timeoutSignal = AbortSignal.timeout(attemptTimeoutMs);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

    try {
      const interaction = await runInteraction(
        {
          model: modelId,
          system_instruction: options.systemInstruction,
          input: inputPrompt,
          store: false,
          generation_config: {
            temperature: options.temperature,
            thinking_level: "low"
          },
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: options.jsonSchema
          }
        },
        {
          timeout_ms: attemptTimeoutMs,
          retries: { strategy: "none" },
          signal
        }
      );

      const raw = extractInteractionText(interaction);
      return options.responseSchema.parse(JSON.parse(raw));
    } catch (error: unknown) {
      const canFallback =
        hasNext &&
        !options.signal?.aborted &&
        (isTimeoutError(error) || isFallbackEligibleError(error)) &&
        deadline - Date.now() >= 3_000;
      if (!canFallback) {
        throw error;
      }
    }
  }

  throw new Error(`${options.generatorLabel} exhausted fallback models`);
}
