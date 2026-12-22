import { GoogleGenAI } from "@google/genai";
import { Injectable } from "@nestjs/common";
import {
  INTERVIEW_AUDIO_ALLOWED_MIME_TYPES,
  type InterviewLanguage,
  type TranscribeInterviewResponse,
} from "@career-os/shared";
import type { ApiEnv } from "../../config/env";
import { getApiEnv } from "../../config/env";
import { extractTranscriptionVocabulary } from "../interview/interview-prompts";

export const AUDIO_TRANSCRIPTION_MODEL = "gemini-transcribe-1" as const;

export class SpeechServiceError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode: number) {
    super(message);
    this.name = "SpeechServiceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface TranscribeAudioInput {
  buffer: Buffer;
  mimeType: string;
  language: InterviewLanguage;
  jobTitle?: string;
  companyName?: string;
  jdText?: string;
  signal?: AbortSignal;
}

export interface SpeechServicePort {
  transcribeAudio(input: TranscribeAudioInput): Promise<TranscribeInterviewResponse>;
}

export function normalizeAndValidateAudioMime(rawMime: string): {
  allowedMime: string;
  geminiMime: string;
} {
  const allowedMime = (rawMime.split(";")[0] ?? "").trim().toLowerCase();
  const allowedSet = new Set<string>(INTERVIEW_AUDIO_ALLOWED_MIME_TYPES);
  if (!allowedSet.has(allowedMime)) {
    throw new SpeechServiceError(
      "AUDIO_UNSUPPORTED_MIME",
      `Unsupported audio format (${allowedMime || "unknown"}).`,
      400,
    );
  }
  const geminiMime =
    allowedMime === "audio/mp4" || allowedMime === "audio/x-m4a"
      ? "audio/m4a"
      : allowedMime;
  return { allowedMime, geminiMime };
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

function isRetryableSpeechError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ((error as { name?: unknown }).name === "AbortError") return false;
  const status =
    (error as { status?: unknown; statusCode?: unknown }).status ??
    (error as { statusCode?: unknown }).statusCode;
  if (typeof status === "number" && [429, 500, 502, 503, 504].includes(status)) {
    return true;
  }
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    message.includes("rate limit") ||
    message.includes("quota") ||
    message.includes("429") ||
    message.includes("503") ||
    message.includes("unavailable") ||
    message.includes("overloaded")
  );
}

export function createSpeechService(
  env: Pick<ApiEnv, "AI_PROVIDER_MODE" | "GEMINI_API_KEY" | "AI_REQUEST_TIMEOUT_MS"> &
    Partial<Pick<ApiEnv, "GEMINI_FALLBACK_API_KEY">>,
  primaryClientOverride?: GoogleGenAI,
  fallbackClientOverride?: GoogleGenAI,
): SpeechServicePort {
  if (env.AI_PROVIDER_MODE === "mock") {
    return {
      async transcribeAudio(input) {
        if (!input.buffer || input.buffer.length === 0) {
          throw new SpeechServiceError(
            "AUDIO_FILE_REQUIRED",
            "Audio recording file is required.",
            400,
          );
        }
        normalizeAndValidateAudioMime(input.mimeType);
        const rolePart =
          input.jobTitle && input.companyName
            ? ` cho vị trí ${input.jobTitle} tại ${input.companyName}`
            : "";
        const enRolePart =
          input.jobTitle && input.companyName
            ? ` for ${input.jobTitle} at ${input.companyName}`
            : "";
        const transcript =
          input.language === "VI"
            ? `Em đã trực tiếp triển khai và tối ưu hệ thống${rolePart}.`
            : `I directly owned designing and optimizing the system${enRolePart}.`;
        return {
          transcript,
          provider: "mock",
        };
      },
    };
  }

  if (!env.GEMINI_API_KEY && !primaryClientOverride) {
    throw new Error("GEMINI_API_KEY is required when AI_PROVIDER_MODE=gemini");
  }

  // Gemini Transcribe 1 and transcription_config require the v1beta API version.
  const primaryClient =
    primaryClientOverride ??
    new GoogleGenAI({ apiKey: env.GEMINI_API_KEY, httpOptions: { apiVersion: "v1beta" } });
  const fallbackKey = env.GEMINI_FALLBACK_API_KEY?.trim();
  const hasDistinctFallback = Boolean(fallbackKey && fallbackKey !== env.GEMINI_API_KEY.trim());
  const fallbackClient =
    fallbackClientOverride ??
    (!primaryClientOverride && hasDistinctFallback && fallbackKey
      ? new GoogleGenAI({ apiKey: fallbackKey, httpOptions: { apiVersion: "v1beta" } })
      : null);
  const clientPool: readonly GoogleGenAI[] = fallbackClient
    ? [primaryClient, fallbackClient]
    : [primaryClient];

  return {
    async transcribeAudio(input) {
      if (!input.buffer || input.buffer.length === 0) {
        throw new SpeechServiceError(
          "AUDIO_FILE_REQUIRED",
          "Audio recording file is required.",
          400,
        );
      }
      const { geminiMime } = normalizeAndValidateAudioMime(input.mimeType);
      const customVocabulary =
        input.jobTitle || input.companyName || input.jdText
          ? extractTranscriptionVocabulary({
              jobTitle: input.jobTitle ?? "",
              companyName: input.companyName ?? "",
              jdText: input.jdText ?? "",
            })
          : [];
      const languageCodes = input.language === "VI" ? ["vi-VN", "en-US"] : ["en-US"];
      const audioBase64 = input.buffer.toString("base64");
      const totalBudgetMs = Math.min(env.AI_REQUEST_TIMEOUT_MS, 45_000);
      const deadline = Date.now() + totalBudgetMs;

      let lastError: unknown;
      for (let i = 0; i < clientPool.length; i += 1) {
        const activeClient = clientPool[i];
        if (!activeClient) continue;
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) {
          throw lastError instanceof Error
            ? lastError
            : new DOMException("Speech transcription timed out", "TimeoutError");
        }
        try {
          const requestBody = {
            model: AUDIO_TRANSCRIPTION_MODEL,
            input: [
              {
                type: "audio",
                data: audioBase64,
                mime_type: geminiMime,
              },
            ],
            stream: false,
            store: false,
            automatic_continuation: false,
            generation_config: {
              transcription_config: {
                language_codes: languageCodes,
                mode: "smart",
                ...(customVocabulary.length > 0 ? { custom_vocabulary: customVocabulary } : {}),
              },
            },
          } as unknown as Parameters<GoogleGenAI["interactions"]["create"]>[0];

          const interaction = (await activeClient.interactions.create(requestBody, {
            signal: input.signal,
            timeout_ms: remainingMs,
            retries: { strategy: "none" },
          })) as Parameters<typeof extractInteractionText>[0];

          const transcript = extractInteractionText(interaction).replaceAll("\u0000", "").trim();
          return {
            transcript,
            provider: "gemini",
          };
        } catch (error) {
          lastError = error;
          const hasMore = i < clientPool.length - 1;
          if (!hasMore || input.signal?.aborted || !isRetryableSpeechError(error)) {
            throw error;
          }
        }
      }

      throw lastError instanceof Error ? lastError : new Error("Audio transcription failed");
    },
  };
}

@Injectable()
export class SpeechService implements SpeechServicePort {
  private readonly delegate: SpeechServicePort;

  constructor() {
    this.delegate = createSpeechService(getApiEnv());
  }

  transcribeAudio(input: TranscribeAudioInput): Promise<TranscribeInterviewResponse> {
    return this.delegate.transcribeAudio(input);
  }
}
