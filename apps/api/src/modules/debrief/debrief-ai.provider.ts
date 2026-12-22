import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  type AssessedLevel,
  type DebriefAiOutput,
  debriefAiOutputSchema,
  type DebriefItemAiOutput,
  DEBRIEF_WEAK_SCORE_THRESHOLD,
} from "@career-os/shared";
import type { ApiEnv } from "../../config/env";
import { STRONG_FALLBACK_MODELS } from "../interview/interview-ai.provider";
import {
  buildDebriefEvaluationPrompt,
  type DebriefEvaluationPromptInput,
} from "./debrief-prompts";

export const DEBRIEF_AI_PROVIDER_TOKEN = Symbol("DEBRIEF_AI_PROVIDER_TOKEN");
export const DEBRIEF_AI_BATCH_SIZE = 10;
const DEBRIEF_PER_ATTEMPT_TIMEOUT_MS = 25_000;

const LEVEL_RANK: Record<AssessedLevel, number> = {
  JUNIOR: 1,
  MID: 2,
  SENIOR: 3,
  LEAD: 4,
};

const RANK_TO_LEVEL: Record<number, AssessedLevel> = {
  1: "JUNIOR",
  2: "MID",
  3: "SENIOR",
  4: "LEAD",
};

export interface DebriefAiProvider {
  readonly mode: "mock" | "gemini";
  evaluate(context: DebriefEvaluationPromptInput, signal?: AbortSignal): Promise<DebriefAiOutput>;
}

function buildModelChain(primaryModel: string): string[] {
  const unique = new Set<string>();
  if (primaryModel.trim().length > 0) {
    unique.add(primaryModel.trim());
  }
  for (const model of STRONG_FALLBACK_MODELS) {
    unique.add(model);
  }
  return Array.from(unique);
}

const GEMINI_EXCLUDED_SCHEMA_KEYS = new Set([
  "$schema",
  "minLength",
  "maxLength",
  "minimum",
  "maximum",
  "minItems",
  "maxItems",
  "additionalProperties",
]);

function stripSchemaBoundsForGemini(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(stripSchemaBoundsForGemini);
  }
  if (!node || typeof node !== "object") {
    return node;
  }
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (GEMINI_EXCLUDED_SCHEMA_KEYS.has(key)) {
      continue;
    }
    cleaned[key] = stripSchemaBoundsForGemini(value);
  }
  return cleaned;
}

function toInteractionsJsonResponseFormat(zodSchema: z.ZodType) {
  const schema = stripSchemaBoundsForGemini(z.toJSONSchema(zodSchema)) as Record<
    string,
    unknown
  >;
  return {
    type: "text" as const,
    mime_type: "application/json" as const,
    schema,
  };
}

function extractFirstCvSnippet(cvText: string): string {
  const lines = cvText
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*#\s]+/, "").trim())
    .filter((line) => line.length >= 16);
  return lines[0] ?? "core project experience documented on my CV";
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("```")) {
    return trimmed;
  }
  return trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function extractTextFromSteps(steps: unknown): string {
  if (!Array.isArray(steps)) {
    return "";
  }
  const parts: string[] = [];
  for (const step of steps) {
    if (!step || typeof step !== "object") continue;
    if ((step as { type?: unknown }).type !== "model_output") continue;
    const content = (step as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const item of content) {
      if (
        item &&
        typeof item === "object" &&
        (item as { type?: unknown }).type === "text" &&
        typeof (item as { text?: unknown }).text === "string"
      ) {
        parts.push((item as { text: string }).text);
      }
    }
  }
  return parts.join("");
}

function extractInteractionText(interaction: {
  output_text?: unknown;
  outputs?: unknown;
  steps?: unknown;
}): string {
  if (typeof interaction.output_text === "string" && interaction.output_text.trim().length > 0) {
    return interaction.output_text.trim();
  }
  const fromSteps = extractTextFromSteps(interaction.steps);
  if (fromSteps.trim().length > 0) {
    return fromSteps.trim();
  }
  if (Array.isArray(interaction.outputs)) {
    const parts: string[] = [];
    for (const output of interaction.outputs) {
      if (
        output &&
        typeof output === "object" &&
        (output as { type?: unknown }).type === "text" &&
        typeof (output as { text?: unknown }).text === "string"
      ) {
        parts.push((output as { text: string }).text);
      }
    }
    if (parts.length > 0) {
      return parts.join("").trim();
    }
  }
  return "";
}

function assertCompleteInteraction(interaction: {
  status?: unknown;
  finish_reason?: unknown;
  finishReason?: unknown;
}): void {
  if (interaction.status === "incomplete") {
    throw new Error("Gemini debrief response was incomplete");
  }
  const finishReason = String(
    interaction.finish_reason ?? interaction.finishReason ?? "",
  ).toUpperCase();
  if (
    finishReason === "MAX_TOKENS" ||
    finishReason === "SAFETY" ||
    finishReason === "RECITATION" ||
    finishReason === "CONTENT_FILTER"
  ) {
    throw new Error(`Gemini debrief response terminated abnormally (${finishReason})`);
  }
}

function isFallbackEligibleError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ((error as { name?: unknown }).name === "AbortError") return false;
  const status =
    (error as { status?: unknown; statusCode?: unknown }).status ??
    (error as { statusCode?: unknown }).statusCode;
  if (typeof status === "number" && [404, 429, 500, 502, 503, 504].includes(status)) {
    return true;
  }
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes("incomplete") ||
    message.includes("max_tokens") ||
    message.includes("safety") ||
    message.includes("rate limit") ||
    message.includes("quota") ||
    message.includes("overloaded") ||
    message.includes("unavailable") ||
    message.includes("timeout") ||
    message.includes("429") ||
    message.includes("503")
  );
}

function averageAssessedLevel(items: readonly DebriefItemAiOutput[]): AssessedLevel {
  if (items.length === 0) return "MID";
  const avgRank = Math.round(
    items.reduce((sum, item) => sum + LEVEL_RANK[item.assessedLevel], 0) / items.length,
  );
  return RANK_TO_LEVEL[Math.min(4, Math.max(1, avgRank))] ?? "MID";
}

function chunkItems<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function createMockDebriefAiProvider(): DebriefAiProvider {
  return {
    mode: "mock",
    async evaluate(context, signal) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const isVi = context.language === "VI";
      const cvSnippet = extractFirstCvSnippet(context.cvText);

      const evaluatedItems: DebriefItemAiOutput[] = context.items.map((item) => {
        const length = item.candidateAnswer.trim().length;
        const score = length >= 110 ? 82 : length >= 50 ? 68 : 54;
        const assessedLevel: AssessedLevel =
          score >= 85 ? "SENIOR" : score >= 70 ? "MID" : "JUNIOR";
        const isWeak = score < DEBRIEF_WEAK_SCORE_THRESHOLD;

        return {
          orderIndex: item.orderIndex,
          score,
          assessedLevel,
          critique: isVi
            ? isWeak
              ? "Câu trả lời còn ngắn và thiếu số liệu định lượng hoặc vai trò sở hữu trực tiếp."
              : "Câu trả lời mạch lạc, có ngữ cảnh thực tế; có thể bổ sung thêm bài học đánh đổi (trade-offs)."
            : isWeak
              ? "The answer is too brief and misses concrete metrics or clear personal ownership."
              : "Clear structure grounded in real experience; strengthen further with trade-offs.",
          redFlags: isWeak
            ? [
                isVi
                  ? "Thiếu bối cảnh và kết quả đo lường cụ thể (trước/sau)."
                  : "Missing concrete before/after metrics and ownership scope.",
              ]
            : [],
          missingPoints: isWeak
            ? [
                isVi
                  ? "Chưa nêu con số tác động thực tế (%, latency, chi phí hoặc SLA)."
                  : "Did not state measurable business or engineering impact.",
              ]
            : [],
          goldenAnswer: isVi
            ? `Trong dự án "${cvSnippet}", em trực tiếp phụ trách phân tích bài toán và triển khai giải pháp tối ưu cho ${context.companyName}. Em đo lường baseline trước-sau rõ ràng, xử lý các tình huống ngoại lệ (edge cases) và đảm bảo kết quả bàn giao ổn định.`
            : `In my work on "${cvSnippet}", I personally owned scoping trade-offs, executing the core solution, and tracking before/after metrics. That structured approach delivered measurable improvements while keeping edge-case risks low.`,
        };
      });

      const assessedLevel = averageAssessedLevel(evaluatedItems);
      const summary = isVi
        ? `Tổng kết ${evaluatedItems.length} câu hỏi ở vòng ${context.roundType}: mức năng lực ước tính ${assessedLevel}. Hãy ưu tiên ôn lại các câu dưới ${DEBRIEF_WEAK_SCORE_THRESHOLD} điểm.`
        : `Evaluated ${evaluatedItems.length} real Q&A items for ${context.roundType}: assessed level is ${assessedLevel}. Focus revision on answers scoring below ${DEBRIEF_WEAK_SCORE_THRESHOLD}.`;

      return {
        assessedLevel,
        summary,
        items: evaluatedItems,
      };
    },
  };
}

export function createGeminiDebriefAiProvider(
  env: Pick<ApiEnv, "GEMINI_API_KEY" | "GEMINI_MODEL" | "AI_REQUEST_TIMEOUT_MS"> &
    Partial<Pick<ApiEnv, "GEMINI_FALLBACK_API_KEY">>,
  clientOverride?: GoogleGenAI,
  fallbackClientOverride?: GoogleGenAI,
): DebriefAiProvider {
  if (!env.GEMINI_API_KEY && !clientOverride) {
    throw new Error("GEMINI_API_KEY is required when AI_PROVIDER_MODE=gemini");
  }

  const primaryClient = clientOverride ?? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  const fallbackKey = env.GEMINI_FALLBACK_API_KEY?.trim();
  const hasDistinctFallback = Boolean(fallbackKey && fallbackKey !== env.GEMINI_API_KEY.trim());
  const fallbackClient =
    fallbackClientOverride ??
    (!clientOverride && hasDistinctFallback && fallbackKey
      ? new GoogleGenAI({ apiKey: fallbackKey })
      : null);
  const clientPool: readonly GoogleGenAI[] = fallbackClient
    ? [primaryClient, fallbackClient]
    : [primaryClient];

  const modelChain = buildModelChain(env.GEMINI_MODEL);
  const responseFormat = toInteractionsJsonResponseFormat(debriefAiOutputSchema);

  async function evaluateSingleBatch(
    batchContext: DebriefEvaluationPromptInput,
    deadline: number,
    signal?: AbortSignal,
  ): Promise<DebriefAiOutput> {
    const { systemInstruction, input } = buildDebriefEvaluationPrompt(batchContext);
    const maxOutputTokens = Math.min(8192, Math.max(2400, batchContext.items.length * 700));
    const attempts: Array<{ model: string; activeClient: GoogleGenAI }> = [];
    for (const activeClient of clientPool) {
      for (const model of modelChain) {
        attempts.push({ model, activeClient });
      }
    }

    let lastError: unknown;
    for (let index = 0; index < attempts.length; index += 1) {
      const attempt = attempts[index];
      if (!attempt) continue;
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        throw lastError instanceof Error
          ? lastError
          : new DOMException("Debrief AI evaluation timed out", "TimeoutError");
      }

      const hasMore = index < attempts.length - 1;
      const attemptTimeoutMs = hasMore
        ? Math.min(remainingMs, DEBRIEF_PER_ATTEMPT_TIMEOUT_MS)
        : remainingMs;

      try {
        const interaction = (await attempt.activeClient.interactions.create(
          {
            model: attempt.model,
            input,
            system_instruction: systemInstruction,
            store: false,
            response_format: responseFormat,
            generation_config: {
              temperature: 0.25,
              max_output_tokens: maxOutputTokens,
            },
          },
          {
            signal,
            timeout_ms: attemptTimeoutMs,
            retries: { strategy: "none" },
          },
        )) as {
          status?: unknown;
          finish_reason?: unknown;
          finishReason?: unknown;
          output_text?: unknown;
          outputs?: unknown;
          steps?: unknown;
        };

        assertCompleteInteraction(interaction);
        const raw = stripJsonCodeFences(extractInteractionText(interaction));
        const parsed = JSON.parse(raw) as unknown;
        return debriefAiOutputSchema.parse(parsed);
      } catch (error) {
        lastError = error;
        if (!hasMore || signal?.aborted || !isFallbackEligibleError(error)) {
          throw error;
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error("Debrief AI evaluation failed");
  }

  return {
    mode: "gemini",
    async evaluate(context, signal) {
      const deadline = Date.now() + Math.max(env.AI_REQUEST_TIMEOUT_MS, 5_000);
      const batches =
        context.items.length > DEBRIEF_AI_BATCH_SIZE
          ? chunkItems(context.items, DEBRIEF_AI_BATCH_SIZE)
          : [context.items];

      const batchResults: DebriefAiOutput[] = [];
      for (const batchItems of batches) {
        const result = await evaluateSingleBatch({ ...context, items: batchItems }, deadline, signal);
        batchResults.push(result);
      }

      if (batchResults.length === 1 && batchResults[0]) {
        return batchResults[0];
      }

      const mergedItems = batchResults
        .flatMap((batch) => batch.items)
        .sort((a, b) => a.orderIndex - b.orderIndex);
      const assessedLevel = averageAssessedLevel(mergedItems);
      const summary = batchResults
        .map((batch) => batch.summary.trim())
        .filter(Boolean)
        .join(" ")
        .slice(0, 2000);

      return {
        assessedLevel,
        summary,
        items: mergedItems,
      };
    },
  };
}

export function createDebriefAiProvider(
  env: Pick<ApiEnv, "AI_PROVIDER_MODE" | "GEMINI_API_KEY" | "GEMINI_MODEL" | "AI_REQUEST_TIMEOUT_MS"> &
    Partial<Pick<ApiEnv, "GEMINI_FALLBACK_API_KEY">>,
  clientOverride?: GoogleGenAI,
  fallbackClientOverride?: GoogleGenAI,
): DebriefAiProvider {
  if (env.AI_PROVIDER_MODE === "gemini") {
    return createGeminiDebriefAiProvider(env, clientOverride, fallbackClientOverride);
  }
  return createMockDebriefAiProvider();
}
