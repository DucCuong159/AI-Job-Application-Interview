import { z } from "zod";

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

/**
 * Strips JSON Schema constraint keywords that can cause Gemini Interactions API
 * HTTP 400 FSM state-space overflows; strict bounds are enforced via Zod after parsing.
 */
export function stripSchemaBoundsForGemini(node: unknown): unknown {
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

export function toInteractionsJsonResponseFormat(zodSchema: z.ZodType) {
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

export function stripJsonCodeFences(raw: string): string {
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

export function extractInteractionText(interaction: {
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

export function assertCompleteInteraction(interaction: {
  status?: unknown;
  finish_reason?: unknown;
  finishReason?: unknown;
}): void {
  if (interaction.status === "incomplete") {
    throw new Error("Gemini response was incomplete");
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
    throw new Error(`Gemini response terminated abnormally (${finishReason})`);
  }
}

export function isFallbackEligibleError(error: unknown): boolean {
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
