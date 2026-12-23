import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  type InterviewLanguage,
  type QuestionLevel,
  type QuestionPracticeFeedback,
  questionPracticeFeedbackSchema,
} from "@career-os/shared";
import {
  assertCompleteInteraction,
  extractInteractionText,
  isFallbackEligibleError,
  stripJsonCodeFences,
  toInteractionsJsonResponseFormat,
} from "../../common/ai/gemini-schema";
import type { ApiEnv } from "../../config/env";
import { STRONG_FALLBACK_MODELS } from "../interview/interview-ai.provider";

export const QUESTION_PRACTICE_AI_PROVIDER_TOKEN = Symbol(
  "QUESTION_PRACTICE_AI_PROVIDER_TOKEN",
);

const PER_ATTEMPT_TIMEOUT_MS = 25_000;

export interface QuestionPracticeEvaluationInput {
  questionText: string;
  language: InterviewLanguage;
  level: QuestionLevel;
  answerText: string;
  cvContext?: string;
  jdContext?: string;
  companyName?: string | null;
  jobTitle?: string | null;
}

export interface QuestionTranslationInput {
  text: string;
  sourceLanguage: InterviewLanguage;
  targetLanguage: InterviewLanguage;
}

const translatedQuestionSchema = z.object({
  translatedText: z.string().trim().min(1).max(1000),
});

export interface QuestionPracticeAiProvider {
  readonly mode: "mock" | "gemini";
  evaluate(
    input: QuestionPracticeEvaluationInput,
    signal?: AbortSignal,
  ): Promise<QuestionPracticeFeedback>;
  translateQuestion(
    input: QuestionTranslationInput,
    signal?: AbortSignal,
  ): Promise<string>;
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

function buildPrompt(params: QuestionPracticeEvaluationInput): {
  systemInstruction: string;
  input: string;
} {
  const languageLabel = params.language === "VI" ? "Vietnamese" : "English";
  const systemInstruction = [
    `You are a strict, constructive Senior Hiring Manager evaluating a single interview practice answer.`,
    `Respond STRICTLY in ${languageLabel} inside the requested JSON schema.`,
    `Rules:`,
    `- scoreOutOf10: integer 0..10 calibrated to the target level (${params.level}).`,
    `- strengths: 1..4 specific things the candidate did well.`,
    `- blindSpots: 1..4 concrete gaps, vague statements, or missing metrics/trade-offs.`,
    `- optimalAnswer: natural, high-signal, concise optimal answer (100..220 words) grounded in the candidate's CV if provided.`,
    `- followUpTip: 1 sharp follow-up question or angle a real interviewer would probe next.`,
  ].join("\n");

  const sections = [
    `Target Level: ${params.level}`,
    `Question: ${params.questionText}`,
    `Candidate Answer:\n${params.answerText}`,
  ];

  if (params.companyName || params.jobTitle) {
    sections.push(
      `Target Role Context: ${params.jobTitle ?? "N/A"} at ${params.companyName ?? "N/A"}`,
    );
  }
  if (params.jdContext) {
    sections.push(`Job Description Excerpt:\n${params.jdContext.slice(0, 1500)}`);
  }
  if (params.cvContext) {
    sections.push(`Candidate CV Excerpt:\n${params.cvContext.slice(0, 1500)}`);
  }

  return { systemInstruction, input: sections.join("\n\n") };
}

export function createMockQuestionPracticeAiProvider(): QuestionPracticeAiProvider {
  return {
    mode: "mock",
    async evaluate(input: QuestionPracticeEvaluationInput): Promise<QuestionPracticeFeedback> {
      const isVi = input.language === "VI";
      const words = input.answerText.trim().split(/\s+/).length;
      const hasMetric = /\d/.test(input.answerText);
      const scoreOutOf10 = Math.min(9, Math.max(4, (words >= 25 ? 6 : 4) + (hasMetric ? 2 : 0)));
      const cvRef = input.cvContext?.trim().slice(0, 90);

      return {
        scoreOutOf10,
        strengths: isVi
          ? ["Đi thẳng vào trọng tâm câu hỏi và giữ thái độ cầu thị."]
          : ["Addresses the question directly with a clear intent."],
        blindSpots: isVi
          ? [
              hasMetric
                ? "Cần làm rõ thêm đánh đổi (trade-offs) và tác động dài hạn."
                : "Thiếu số liệu định lượng cụ thể (baseline trước và sau).",
            ]
          : [
              hasMetric
                ? "Add clearer trade-offs and edge-case handling."
                : "Include quantified before/after metrics to strengthen credibility.",
            ],
        optimalAnswer: isVi
          ? `Trong bối cảnh ${cvRef ? `dự án (${cvRef})` : "thực tế"}, em bắt đầu bằng việc xác định nguyên nhân gốc và đo baseline trước khi chọn giải pháp. Sau khi triển khai và xử lý các edge case chính, em theo dõi kết quả định lượng để xác nhận hiệu quả và chia sẻ lại quy trình cho cả team.`
          : `In ${cvRef ? `my work (${cvRef})` : "practice"}, I start by isolating the root cause and measuring a baseline before choosing a solution. After implementing with explicit edge-case safeguards, I validate the impact with concrete metrics and document the lessons for the team.`,
        followUpTip: isVi
          ? "Chuẩn bị sẵn câu hỏi xoáy tiếp: nếu giải pháp đầu tiên không đạt mục tiêu hoặc tải tăng gấp 5 lần thì bạn điều chỉnh ra sao?"
          : "Expect a follow-up asking how your approach changes if constraints tighten or scale grows 5x.",
      };
    },
    async translateQuestion(input: QuestionTranslationInput): Promise<string> {
      const prefix = input.targetLanguage === "EN" ? "[EN] " : "[VI] ";
      return `${prefix}${input.text.trim()}`.slice(0, 1000);
    },
  };
}

export function createGeminiQuestionPracticeAiProvider(
  env: Pick<ApiEnv, "GEMINI_API_KEY" | "GEMINI_MODEL" | "AI_REQUEST_TIMEOUT_MS"> &
    Partial<Pick<ApiEnv, "GEMINI_FALLBACK_API_KEY">>,
  clientOverride?: GoogleGenAI,
  fallbackClientOverride?: GoogleGenAI,
): QuestionPracticeAiProvider {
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
  const responseFormat = toInteractionsJsonResponseFormat(questionPracticeFeedbackSchema);
  const translationResponseFormat = toInteractionsJsonResponseFormat(translatedQuestionSchema);

  return {
    mode: "gemini",
    async translateQuestion(
      params: QuestionTranslationInput,
      signal?: AbortSignal,
    ): Promise<string> {
      const targetLabel = params.targetLanguage === "VI" ? "Vietnamese" : "English";
      const sourceLabel = params.sourceLanguage === "VI" ? "Vietnamese" : "English";
      const systemInstruction = [
        `You are a professional technical & career interview translator.`,
        `Translate the interview question from ${sourceLabel} to natural, idiomatic ${targetLabel}.`,
        `Preserve technical terms accurately. Return ONLY JSON matching the requested schema.`,
      ].join("\n");

      const deadline = Date.now() + Math.min(env.AI_REQUEST_TIMEOUT_MS, PER_ATTEMPT_TIMEOUT_MS);
      const attempts: Array<{ model: string; activeClient: GoogleGenAI }> = [];
      for (const activeClient of clientPool) {
        for (const model of modelChain) {
          attempts.push({ model, activeClient });
        }
      }

      let lastError: unknown;
      for (let idx = 0; idx < attempts.length; idx += 1) {
        const attempt = attempts[idx];
        if (!attempt) continue;
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) {
          throw lastError instanceof Error
            ? lastError
            : new DOMException("Question translation timed out", "TimeoutError");
        }
        const hasMore = idx < attempts.length - 1;
        const attemptTimeoutMs = hasMore
          ? Math.min(remainingMs, PER_ATTEMPT_TIMEOUT_MS)
          : remainingMs;

        try {
          const interaction = (await attempt.activeClient.interactions.create(
            {
              model: attempt.model,
              input: params.text.trim(),
              system_instruction: systemInstruction,
              store: false,
              response_format: translationResponseFormat,
              generation_config: {
                temperature: 0.1,
                max_output_tokens: 600,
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
          const rawText = extractInteractionText(interaction);
          if (!rawText) {
            throw new Error(`Empty response from ${attempt.model}`);
          }
          const json = JSON.parse(stripJsonCodeFences(rawText)) as unknown;
          return translatedQuestionSchema.parse(json).translatedText;
        } catch (error) {
          lastError = error;
          if (signal?.aborted || !hasMore || !isFallbackEligibleError(error)) {
            throw error;
          }
        }
      }

      throw lastError instanceof Error
        ? lastError
        : new Error("All Gemini models failed for question translation");
    },
    async evaluate(
      params: QuestionPracticeEvaluationInput,
      signal?: AbortSignal,
    ): Promise<QuestionPracticeFeedback> {
      const { systemInstruction, input } = buildPrompt(params);
      const deadline = Date.now() + env.AI_REQUEST_TIMEOUT_MS;
      const attempts: Array<{ model: string; activeClient: GoogleGenAI }> = [];
      for (const activeClient of clientPool) {
        for (const model of modelChain) {
          attempts.push({ model, activeClient });
        }
      }

      let lastError: unknown;
      for (let idx = 0; idx < attempts.length; idx += 1) {
        const attempt = attempts[idx];
        if (!attempt) continue;
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) {
          throw lastError instanceof Error
            ? lastError
            : new DOMException("Question practice AI evaluation timed out", "TimeoutError");
        }

        const hasMore = idx < attempts.length - 1;
        const attemptTimeoutMs = hasMore
          ? Math.min(remainingMs, PER_ATTEMPT_TIMEOUT_MS)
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
                max_output_tokens: 1800,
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
          const rawText = extractInteractionText(interaction);
          if (!rawText) {
            throw new Error(`Empty response from ${attempt.model}`);
          }
          const json = JSON.parse(stripJsonCodeFences(rawText)) as unknown;
          return questionPracticeFeedbackSchema.parse(json);
        } catch (error) {
          lastError = error;
          if (signal?.aborted || !hasMore || !isFallbackEligibleError(error)) {
            throw error;
          }
        }
      }

      throw lastError instanceof Error
        ? lastError
        : new Error("All Gemini models failed for question practice evaluation");
    },
  };
}

export function createQuestionPracticeAiProvider(
  env: ApiEnv,
): QuestionPracticeAiProvider {
  return env.AI_PROVIDER_MODE === "gemini"
    ? createGeminiQuestionPracticeAiProvider(env)
    : createMockQuestionPracticeAiProvider();
}
