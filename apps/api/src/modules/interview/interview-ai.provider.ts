import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  getStageBlueprint,
  INDUSTRY_INTERVIEW_ADAPTERS,
  interviewHintSchema,
  interviewScorecardSchema,
  interviewTurnFeedbackSchema,
  type HireVerdict,
  type InterviewHint,
  type InterviewLanguage,
  type InterviewRoundType,
  type InterviewScorecardPayload,
  type InterviewTurnFeedback,
  type ScorecardDimension
} from "@career-os/shared";
import type { ApiEnv } from "../../config/env";
import {
  buildHintPromptInput,
  buildInterviewerSystemInstruction,
  buildInterviewerTurnInput,
  buildScorecardPromptInput,
  buildTurnFeedbackPromptInput,
  extractTranscriptionVocabulary,
  type InterviewPromptContext
} from "./interview-prompts";

export type InterviewAiHintContext = Omit<InterviewPromptContext, "turnKind"> & {
  targetQuestion: string;
};

export type InterviewAiTurnFeedbackContext = Omit<InterviewPromptContext, "turnKind"> & {
  targetQuestion: string;
  candidateAnswer: string;
};

export type InterviewAiEvaluateContext = Omit<InterviewPromptContext, "stageOrder" | "turnKind">;

export interface InterviewAiTranscribeContext {
  audioBase64: string;
  mimeType: string;
  language: InterviewLanguage;
  jobTitle: string;
  companyName: string;
  jdText: string;
}

export interface InterviewModelStatus {
  id: string;
  label: string;
  status: "available" | "rate_limited" | "overloaded" | "error";
  lastLatencyMs: number | null;
  updatedAt: string | null;
}

export interface InterviewAiProvider {
  readonly mode: "mock" | "gemini";
  getModelStatuses(): InterviewModelStatus[];
  generateOpeningQuestion(
    context: InterviewPromptContext,
    signal?: AbortSignal
  ): Promise<string>;
  streamNextTurn(
    context: InterviewPromptContext,
    onToken: (delta: string) => void,
    signal?: AbortSignal
  ): Promise<string>;
  generateHint(
    context: InterviewAiHintContext,
    signal?: AbortSignal
  ): Promise<InterviewHint>;
  evaluateTurnAnswer(
    context: InterviewAiTurnFeedbackContext,
    signal?: AbortSignal
  ): Promise<InterviewTurnFeedback>;
  evaluateSession(
    context: InterviewAiEvaluateContext,
    signal?: AbortSignal
  ): Promise<InterviewScorecardPayload>;
  transcribeAudio(
    context: InterviewAiTranscribeContext,
    signal?: AbortSignal
  ): Promise<string>;
}

export const STRONG_FALLBACK_MODELS = [
  "gemini-4-hydrogen",
  "gemini-helium",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite"
] as const;

const LITE_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
  "gemini-helium",
  "gemini-4-hydrogen"
] as const;

export const AUDIO_TRANSCRIPTION_MODEL = "gemini-transcribe-1" as const;

export type InterviewModelTier = "strong" | "lite";

export function resolveModelTierForTurn(
  roundType?: InterviewRoundType,
  stageOrder?: number
): InterviewModelTier {
  if (roundType === "SPECIALIST_TECHNICAL" && (stageOrder === 2 || stageOrder === 3)) {
    return "strong";
  }
  return "lite";
}

export function buildInterviewModelChain(
  primaryModel: string,
  tierOrRound?: InterviewModelTier | InterviewRoundType
): string[] {
  const tier: InterviewModelTier =
    tierOrRound === "strong" || tierOrRound === "lite"
      ? tierOrRound
      : resolveModelTierForTurn(tierOrRound);
  const unique = new Set<string>();
  const ordered = tier === "strong" ? STRONG_FALLBACK_MODELS : LITE_FALLBACK_MODELS;

  if (primaryModel.trim().length > 0 && tier === "lite") {
    unique.add(primaryModel.trim());
  }
  for (const model of ordered) {
    unique.add(model);
  }
  if (primaryModel.trim().length > 0 && tier === "strong") {
    unique.add(primaryModel.trim());
  }
  return Array.from(unique);
}

function toInteractionsJsonResponseFormat(zodSchema: z.ZodType) {
  const schema = { ...(z.toJSONSchema(zodSchema) as Record<string, unknown>) };
  delete schema.$schema;
  return {
    type: "text" as const,
    mime_type: "application/json" as const,
    schema
  };
}

function getHttpStatusCode(error: unknown): number | null {
  if (!error || typeof error !== "object") {
    return null;
  }
  const maybeStatus = (error as { status?: unknown; statusCode?: unknown }).status ??
    (error as { statusCode?: unknown }).statusCode;
  return typeof maybeStatus === "number" ? maybeStatus : null;
}

export function isTimeoutLikeError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const name = (error as { name?: unknown }).name;
  return (
    name === "TimeoutError" ||
    name === "ContinuationTimeoutError" ||
    name === "RequestTimeoutError" ||
    name === "APIConnectionTimeoutError"
  );
}

export function isAbortOrTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const name = (error as { name?: unknown }).name;
  return name === "AbortError" || isTimeoutLikeError(error);
}

export function isFallbackEligibleError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const name = (error as { name?: unknown }).name;
  if (name === "AbortError") {
    return false;
  }
  if (error instanceof SyntaxError) {
    return true;
  }
  if (isTimeoutLikeError(error)) {
    return true;
  }
  const status = getHttpStatusCode(error);
  if (status !== null && [404, 429, 500, 502, 503, 504].includes(status)) {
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
    message.includes("rpd") ||
    message.includes("rpm") ||
    message.includes("tpm") ||
    message.includes("resource_exhausted") ||
    message.includes("overloaded") ||
    message.includes("unavailable") ||
    message.includes("high demand") ||
    message.includes("try again later") ||
    message.includes("not found") ||
    message.includes("429") ||
    message.includes("503")
  );
}

function assertCompleteInteraction(interaction: {
  status?: unknown;
  finish_reason?: unknown;
  finishReason?: unknown;
}): void {
  if (interaction.status === "incomplete") {
    throw new Error("Gemini interview response was incomplete");
  }
  const finishReason = String(
    interaction.finish_reason ?? interaction.finishReason ?? ""
  ).toUpperCase();
  if (
    finishReason === "MAX_TOKENS" ||
    finishReason === "SAFETY" ||
    finishReason === "RECITATION" ||
    finishReason === "CONTENT_FILTER"
  ) {
    throw new Error(`Gemini interview response terminated abnormally (${finishReason})`);
  }
}

function extractTextFromSteps(steps: unknown): string {
  if (!Array.isArray(steps)) {
    return "";
  }
  const parts: string[] = [];
  for (const step of steps) {
    if (!step || typeof step !== "object") {
      continue;
    }
    const stepType = (step as { type?: unknown }).type;
    if (stepType !== "model_output") {
      continue;
    }
    const content = (step as { content?: unknown }).content;
    if (Array.isArray(content)) {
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
  }
  return parts.join("");
}

function extractInteractionResponseText(interaction: {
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
    const outputParts: string[] = [];
    for (const output of interaction.outputs) {
      if (
        output &&
        typeof output === "object" &&
        (output as { type?: unknown }).type === "text" &&
        typeof (output as { text?: unknown }).text === "string"
      ) {
        outputParts.push((output as { text: string }).text);
      }
    }
    if (outputParts.length > 0) {
      return outputParts.join("").trim();
    }
  }
  return "";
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

function extractFirstCvSnippet(cvText: string): string {
  const lines = cvText
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*#\s]+/, "").trim())
    .filter((line) => line.length >= 16);
  return lines[0] ?? "Core experience documented on your resume";
}

function chunkTextForMockStreaming(text: string): string[] {
  const words = text.split(/(\s+)/);
  const chunks: string[] = [];
  let buffer = "";
  for (const token of words) {
    buffer += token;
    if (buffer.length >= 18) {
      chunks.push(buffer);
      buffer = "";
    }
  }
  if (buffer.length > 0) {
    chunks.push(buffer);
  }
  return chunks;
}

export function createMockInterviewAiProvider(): InterviewAiProvider {
  function buildMockQuestion(context: InterviewPromptContext): string {
    const adapter = INDUSTRY_INTERVIEW_ADAPTERS[context.industry];
    const stage = getStageBlueprint(context.roundType, context.stageOrder);
    const isVi = context.language === "VI";
    const cvSnippet = extractFirstCvSnippet(context.cvText);
    const lastCandidateTurn = [...context.transcript]
      .reverse()
      .find((item) => item.role === "CANDIDATE");

    if (context.transcript.length === 0) {
      if (context.roundType === "OFFER_NEGOTIATION") {
        const offerLabel =
          context.salaryContext?.initialOffer ??
          (isVi ? "mức base theo khung chuẩn của vị trí" : "our initial benchmark offer package");
        const basis = context.salaryContext?.basis ?? "GROSS";
        return isVi
          ? `Chào bạn, cảm ơn bạn đã hoàn thành rất tốt các vòng trước tại ${context.companyName} cho vị trí ${context.jobTitle}. Hiện phòng Nhân sự dự kiến đề xuất gói khởi điểm ở mức ${offerLabel} (${basis}). Trước khi chốt văn bản, bạn chia sẻ kỳ vọng cụ thể của mình để tôi có đủ cơ sở trình sếp bộ phận và Tài chính nhé?`
          : `Welcome! We received great feedback from the panel at ${context.companyName} for the ${context.jobTitle} role. Our initial proposal starts around ${offerLabel} (${basis}). Could you share your target compensation expectations and rationale so I can best represent your case internally?`;
      }

      return isVi
        ? `Chào bạn, tôi đại diện bộ phận tuyển dụng tại ${context.companyName} cho vị trí ${context.jobTitle}. Chúng ta bắt đầu ở Chặng ${stage.stageOrder}: ${stage.titleVi}. Bạn hãy giới thiệu ngắn gọn trong 1-1.5 phút về nền tảng của bạn và điểm sáng liên quan nhất tới "${cvSnippet}"?`
        : `Hello and welcome to the ${context.jobTitle} interview at ${context.companyName}. Starting with Stage ${stage.stageOrder} (${stage.titleEn}), could you give a crisp 60-90 second introduction highlighting how your background connects to "${cvSnippet}"?`;
    }

    if (context.turnKind === "FOLLOW_UP") {
      const snippet = lastCandidateTurn?.content.slice(0, 90) ?? cvSnippet;
      if (context.roundType === "OFFER_NEGOTIATION") {
        const expected = context.salaryContext?.expectedSalary ?? (isVi ? "mức bạn đề xuất" : "your target figure");
        return isVi
          ? `Tôi ghi nhận điểm bạn vừa nêu ("${snippet}..."). Tuy nhiên ngân sách hiện tại cho ${context.jobTitle} đang có trần khá chặt so với ${expected} (${context.salaryContext?.basis ?? "GROSS"}). Nếu tôi giúp bạn trình lên Hiring Manager và Tài chính, đâu là 2 bằng chứng định lượng thuyết phục nhất về giá trị bạn sẽ tạo ra trong 90 ngày đầu?`
          : `I appreciate you sharing "${snippet}...". Since finance holds strict band caps relative to ${expected} (${context.salaryContext?.basis ?? "GROSS"}), what concrete 90-day impact metrics can I take back to the Hiring Manager and Finance to justify advocating above our initial band?`;
      }

      return isVi
        ? `Cảm ơn bạn đã chia sẻ về "${snippet}...". Đi sâu hơn một chút: trong tình huống đó, trực tiếp bạn đã tự quyết định phương án nào, đo lường kết quả ra sao và đã xử lý rủi ro/rollback thế nào?`
        : `Thanks for explaining "${snippet}...". Going deeper into your ownership there: what specific trade-offs did you drive personally, how did you measure the outcome, and how did you handle edge-case failures?`;
    }

    if (context.roundType === "SPECIALIST_TECHNICAL" && context.stageOrder === 3) {
      return isVi
        ? `Chuyển sang Chặng ${stage.stageOrder}: ${stage.titleVi}. Theo đặc thù ${adapter.domainLabel}, hãy phân tích cách bạn giải quyết bài toán thực tế sau: ${adapter.practicalCaseFocusVi}`
        : `Moving to Stage ${stage.stageOrder}: ${stage.titleEn}. Within ${adapter.domainLabel}, walk us through how you would approach this scenario: ${adapter.practicalCaseFocusEn}`;
    }

    return isVi
      ? `Tiếp nối Chặng ${stage.stageOrder} (${stage.titleVi}), dựa trên yêu cầu của JD tại ${context.companyName}, bạn có thể chia sẻ một tình huống thực tế thể hiện năng lực "${stage.focusVi}" và kết quả định lượng bạn đạt được?`
      : `Continuing Stage ${stage.stageOrder} (${stage.titleEn}) for ${context.companyName}, can you share a concrete example from your background demonstrating "${stage.focusEn}" along with measurable outcomes?`;
  }

  return {
    mode: "mock",
    getModelStatuses() {
      return STRONG_FALLBACK_MODELS.map((id) => ({
        id,
        label: id,
        status: "available" as const,
        lastLatencyMs: 12,
        updatedAt: null
      }));
    },
    async generateOpeningQuestion(context, signal) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      return buildMockQuestion(context);
    },
    async streamNextTurn(context, onToken, signal) {
      const fullText = buildMockQuestion(context);
      for (const chunk of chunkTextForMockStreaming(fullText)) {
        if (signal?.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        onToken(chunk);
        await new Promise((resolve) => setTimeout(resolve, 4));
      }
      return fullText;
    },
    async generateHint(context, signal) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const isVi = context.language === "VI";
      const cvEvidence = extractFirstCvSnippet(context.cvText);

      if (context.roundType === "OFFER_NEGOTIATION") {
        return {
          outline: isVi
            ? [
                "Thể hiện sự trân trọng offer và thiện chí đồng hành lâu dài cùng công ty.",
                "Neo con số Gross/Net rõ ràng kèm 2 kết quả định lượng đã chứng minh qua CV & các vòng trước.",
                "Nhờ HR tư vấn cấu trúc tổng thu nhập (thử việc, review 6 tháng, thưởng) để cùng trình cấp trên."
              ]
            : [
                "Express genuine enthusiasm for the role before discussing compensation deltas.",
                "Anchor your Gross/Net number using 2 quantified achievements from your CV and technical panel feedback.",
                "Invite HR to co-design a justifiable package (base + probation/review milestones) for Finance sign-off."
              ],
          sampleAnswer: isVi
            ? `Em rất hào hứng với cơ hội ${context.jobTitle} tại ${context.companyName}. Dựa trên kinh nghiệm thực tế như "${cvEvidence}" cùng đánh giá tích cực ở vòng chuyên môn, em kỳ vọng mức ${context.salaryContext?.expectedSalary ?? "cạnh tranh theo Gross"} để yên tâm đóng góp dài hạn. Chị/anh HR có thể chia sẻ thêm phần nào mình linh hoạt được để cùng em trình sếp bộ phận phương án hợp lý nhất ạ?`
            : `I'm very excited about joining ${context.companyName} as ${context.jobTitle}. Given my track record such as "${cvEvidence}" and strong panel alignment, I'm targeting ${context.salaryContext?.expectedSalary ?? "our aligned Gross benchmark"}. Could we explore how to frame this value—or balance base and a 6-month performance review—so you feel confident advocating with the Hiring Manager?`,
          keyEvidenceFromCv: [cvEvidence]
        };
      }

      return {
        outline: isVi
          ? [
              "Mở đầu 1 câu theo bối cảnh + vai trò sở hữu trực tiếp (Situation/Task).",
              "Nêu rõ 1-2 quyết định chuyên môn và lý do đánh đổi (Action).",
              "Chốt bằng số liệu cụ thể trước/sau lấy từ CV (Result)."
            ]
          : [
              "Set brief context clarifying your exact ownership scope (Situation/Task).",
              "Highlight 1-2 concrete execution trade-offs or failure-mode safeguards (Action).",
              "Close with verifiable before/after metrics grounded in your CV (Result)."
            ],
        sampleAnswer: isVi
          ? `Trong dự án gần nhất ("${cvEvidence}"), em trực tiếp phụ trách giải pháp từ bước phân tích ràng buộc tới release và theo dõi sau triển khai. Thay vì làm thủ công dễ lỗi, em tối ưu kiến trúc và đo lường trước-sau rõ ràng, giúp cải thiện hiệu suất và giảm rủi ro vận hành.`
          : `In my recent role involving "${cvEvidence}", I took end-to-end ownership from scoping trade-offs through production release and monitoring. By structuring the workflow carefully and tracking before/after metrics, we achieved measurable reliability and speed gains.`,
        keyEvidenceFromCv: [cvEvidence]
      };
    },
    async evaluateTurnAnswer(context, signal) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const isVi = context.language === "VI";
      const cvEvidence = extractFirstCvSnippet(context.cvText);
      const trimmedAnswer = context.candidateAnswer.trim();
      const lowerAnswer = trimmedAnswer.toLowerCase();
      const isSkipped =
        lowerAnswer.includes("bỏ qua câu hỏi") ||
        lowerAnswer.includes("skipped this question") ||
        trimmedAnswer.length === 0;
      const scoreOutOf10 = isSkipped
        ? 0
        : trimmedAnswer.length >= 140
          ? 8
          : trimmedAnswer.length >= 60
            ? 7
            : 5;

      return {
        scoreOutOf10,
        strengths: isSkipped
          ? [
              isVi
                ? "Trung thực bỏ qua khi chưa sẵn sàng, tránh trả lời lan man sai trọng tâm."
                : "Skipped transparently rather than guessing or rambling off-topic."
            ]
          : [
              isVi
                ? "Trả lời đi đúng trọng tâm câu hỏi và giữ thái độ chủ động."
                : "Addressed the interviewer's question directly with structured clarity.",
              isVi
                ? `Liên kết được bối cảnh thực tế cho vị trí ${context.jobTitle}.`
                : `Connected practical experience to the ${context.jobTitle} scope.`
            ],
        blindSpots: isSkipped
          ? [
              isVi
                ? "Ứng viên đã bỏ qua câu hỏi này — hãy tham khảo câu trả lời mẫu bên dưới để chuẩn bị sẵn cho buổi phỏng vấn thật."
                : "Question was skipped — review the optimal sample answer below to prepare for the real interview."
            ]
          : [
              isVi
                ? "Chưa nêu rõ số liệu đo lường trước/sau và phần đóng góp trực tiếp của cá nhân."
                : "Missing explicit before/after metrics and clear delineation of personal ownership vs team.",
              isVi
                ? "Nên bổ sung ngắn gọn 1 rủi ro hoặc bài học rút ra để tăng độ tin cậy."
                : "Could tighten STAR outcome framing with one concrete trade-off or lesson learned."
            ],
        optimalAnswer: isVi
          ? `Trong dự án "${cvEvidence}", em trực tiếp chịu trách nhiệm phân tích bài toán và triển khai giải pháp tối ưu cho ${context.companyName}. Thay vì xử lý cảm tính, em đo lường baseline trước-sau rõ ràng, giúp cải thiện hiệu quả vận hành thực tế và giảm rủi ro khi mở rộng.`
          : `In my work on "${cvEvidence}", I personally owned scoping the trade-offs, executing the core solution, and tracking before/after metrics. That structured approach delivered measurable improvements while keeping edge-case risks low.`
      };
    },
    async evaluateSession(context, signal) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const isVi = context.language === "VI";
      const candidateTurns = context.transcript.filter((item) => item.role === "CANDIDATE");
      const isSkippedTurn = (content: string) => {
        const lower = content.toLowerCase();
        return (
          lower.includes("skipped this question") ||
          lower.includes("bỏ qua câu hỏi")
        );
      };
      const nonSkippedTurns = candidateTurns.filter((item) => !isSkippedTurn(item.content));
      const skippedTurns = candidateTurns.filter((item) => isSkippedTurn(item.content));
      const answeredCount = nonSkippedTurns.length;
      const avgLength =
        answeredCount > 0
          ? nonSkippedTurns.reduce((sum, item) => sum + item.content.length, 0) / answeredCount
          : 0;

      const baseScore = Math.min(
        92,
        Math.max(48, Math.round(58 + Math.min(20, answeredCount * 6) + Math.min(14, avgLength / 20)))
      );
      const hireVerdict: HireVerdict =
        baseScore >= 85
          ? "STRONG_HIRE"
          : baseScore >= 72
            ? "HIRE"
            : baseScore >= 58
              ? "LEAN_HIRE"
              : "NO_HIRE";

      const dimensions: ScorecardDimension[] = [
        {
          key: "jd_alignment",
          label: isVi ? "Độ khớp JD & Bối cảnh" : "JD & Role Alignment",
          score: Math.min(100, baseScore + 2),
          summary: isVi
            ? `Đáp ứng khá sát yêu cầu vị trí ${context.jobTitle} tại ${context.companyName}.`
            : `Demonstrates relevant alignment with ${context.jobTitle} expectations at ${context.companyName}.`
        },
        {
          key: "execution_depth",
          label: isVi ? "Chiều sâu Chuyên môn & Quy trình" : "Execution Depth & Delivery",
          score: baseScore,
          summary: isVi
            ? "Có dẫn chứng triển khai thực tế; cần nhấn mạnh thêm chỉ số đo lường trước/sau và rollback."
            : "Covers practical delivery examples; can sharpen quantifiable metrics and rollback details."
        },
        {
          key: "communication",
          label: isVi ? "Tư duy Cấu trúc & Giao tiếp" : "Communication & Structure",
          score: Math.max(45, baseScore - 2),
          summary: isVi
            ? "Trả lời đi thẳng trọng tâm, giữ nhịp hội thoại tự nhiên."
            : "Clear, direct communication maintaining logical STAR structure."
        }
      ];

      const cvEvidence = extractFirstCvSnippet(context.cvText);
      const evidenceItems = [...nonSkippedTurns.slice(0, 2), ...skippedTurns.slice(0, 2)].map(
        (turn, idx) => {
          const previousQuestion = context.transcript
            .slice(0, context.transcript.indexOf(turn))
            .reverse()
            .find((item) => item.role === "INTERVIEWER");
          const skipped = isSkippedTurn(turn.content);
          const assessment: "STRONG" | "ADEQUATE" | "WEAK" = skipped
            ? "WEAK"
            : turn.content.length >= 60
              ? "STRONG"
              : "ADEQUATE";
          const scoreOutOf10 = skipped ? 0 : assessment === "STRONG" ? 8 : 6;
          return {
            questionExcerpt: (previousQuestion?.content ?? "Interview prompt").slice(0, 140),
            candidateExcerpt: turn.content.slice(0, 160),
            assessment,
            scoreOutOf10,
            strengths: skipped
              ? []
              : [
                  isVi
                    ? "Bám sát trọng tâm câu hỏi và dẫn chứng được kinh nghiệm thực tế."
                    : "Stayed focused on the prompt with relevant experience."
                ],
            blindSpots: skipped
              ? [
                  isVi
                    ? "Ứng viên bỏ qua câu hỏi này — cần chuẩn bị sẵn câu trả lời mẫu bên dưới."
                    : "Candidate skipped this question — review the optimal sample answer below."
                ]
              : [
                  isVi
                    ? "Nên bổ sung thêm số liệu đo lường trước/sau và đánh đổi kỹ thuật."
                    : "Add explicit before/after metrics and concrete trade-offs."
                ],
            feedback: skipped
              ? isVi
                ? "Câu hỏi bị bỏ qua; xem câu trả lời mẫu tối ưu bên dưới để học cách trả lời."
                : "Question was skipped; study the optimal sample answer below."
              : isVi
                ? `Lượt trả lời #${idx + 1} bám sát câu hỏi; nên bổ sung thêm 1 con số định lượng cụ thể.`
                : `Response #${idx + 1} stays on-topic; strengthen further with one concrete before/after metric.`,
            ...(assessment !== "STRONG" || skipped
              ? {
                  suggestedAnswer: isVi
                    ? `Trong dự án "${cvEvidence}", em trực tiếp chịu trách nhiệm triển khai giải pháp, kiểm soát rủi ro và đo lường kết quả trước-sau rõ ràng phù hợp yêu cầu ${context.jobTitle} tại ${context.companyName}.`
                    : `In "${cvEvidence}", I personally owned execution trade-offs and tracked before/after metrics directly aligned with ${context.jobTitle} at ${context.companyName}.`
                }
              : {})
          };
        }
      );

      return {
        overallScore: baseScore,
        hireVerdict,
        summary: isVi
          ? `Ứng viên hoàn thành ${answeredCount} lượt trả lời thực tế trong vòng ${context.roundType} cho vị trí ${context.jobTitle}. Mức độ phù hợp đạt ${baseScore}/100 (${hireVerdict}).`
          : `Candidate completed ${answeredCount} substantive responses in ${context.roundType} for ${context.jobTitle}, earning ${baseScore}/100 (${hireVerdict}).`,
        dimensions,
        strengths: [
          isVi
            ? `Bám sát kinh nghiệm thực tế từ CV cho vị trí ${context.jobTitle}.`
            : `Anchored examples consistently in real CV accomplishments for ${context.jobTitle}.`
        ],
        gaps: [
          isVi
            ? "Nên bổ sung rõ ràng hơn tác động định lượng (%, latency, doanh thu hoặc SLA) trong mọi câu trả lời."
            : "Quantify business/engineering impact (%, latency, revenue, or SLA) more explicitly across answers."
        ],
        evidence: evidenceItems,
        actionPlan: [
          {
            priority: "HIGH",
            topic: isVi ? "Định lượng hóa kết quả (STAR + Metrics)" : "Quantified STAR Impact",
            action: isVi
              ? "Chuẩn bị sẵn 3 câu chuyện chủ lực kèm số liệu trước/sau và vai trò tự chủ cụ thể."
              : "Prepare 3 flagship STAR stories with explicit before/after baselines and personal ownership scope."
          }
        ],
        ...(context.roundType === "OFFER_NEGOTIATION"
          ? {
              negotiationInsights: [
                isVi
                  ? "Luôn tách bạch Gross/Net và cung cấp dẫn chứng giá trị để HR dễ dàng bảo vệ mức đề xuất với Hiring Manager & Tài chính."
                  : "Always state Gross vs Net explicitly and equip HR with concrete ROI benchmarks to advocate upward with Finance."
              ]
            }
          : {})
      };
    },

    async transcribeAudio(context) {
      if (context.language === "VI") {
        return `Em đã trực tiếp triển khai và tối ưu hệ thống cho vị trí ${context.jobTitle} tại ${context.companyName}.`;
      }
      return `I directly owned implementation and measurable optimization for the ${context.jobTitle} scope at ${context.companyName}.`;
    }
  };
}

export function createGeminiInterviewAiProvider(
  env: Pick<ApiEnv, "GEMINI_API_KEY" | "GEMINI_MODEL" | "AI_REQUEST_TIMEOUT_MS"> &
    Partial<Pick<ApiEnv, "GEMINI_FALLBACK_API_KEY">>,
  clientOverride?: GoogleGenAI,
  fallbackClientOverride?: GoogleGenAI
): InterviewAiProvider {
  if (!env.GEMINI_API_KEY && !clientOverride) {
    throw new Error("GEMINI_API_KEY is required when AI_PROVIDER_MODE=gemini");
  }

  const primaryClient = clientOverride ?? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  const fallbackKey = env.GEMINI_FALLBACK_API_KEY?.trim();
  const hasDistinctFallbackKey = Boolean(fallbackKey && fallbackKey !== env.GEMINI_API_KEY.trim());
  const fallbackClient =
    fallbackClientOverride ??
    (!clientOverride && hasDistinctFallbackKey && fallbackKey
      ? new GoogleGenAI({ apiKey: fallbackKey })
      : null);
  const clients: GoogleGenAI[] = fallbackClient ? [primaryClient, fallbackClient] : [primaryClient];

  // Gemini Transcribe 1 and transcription_config require the v1beta API version.
  const primaryTranscribeClient =
    clientOverride ??
    new GoogleGenAI({ apiKey: env.GEMINI_API_KEY, httpOptions: { apiVersion: "v1beta" } });
  const fallbackTranscribeClient =
    fallbackClientOverride ??
    (!clientOverride && hasDistinctFallbackKey && fallbackKey
      ? new GoogleGenAI({ apiKey: fallbackKey, httpOptions: { apiVersion: "v1beta" } })
      : null);
  const transcribeClients: GoogleGenAI[] = fallbackTranscribeClient
    ? [primaryTranscribeClient, fallbackTranscribeClient]
    : [primaryTranscribeClient];

  const modelStatusMap = new Map<string, InterviewModelStatus>(
    STRONG_FALLBACK_MODELS.map((id) => [
      id,
      { id, label: id, status: "available", lastLatencyMs: null, updatedAt: null }
    ])
  );

  function recordModelOutcome(
    model: string,
    outcome: "available" | "rate_limited" | "overloaded" | "error",
    latencyMs: number
  ) {
    modelStatusMap.set(model, {
      id: model,
      label: model,
      status: outcome,
      lastLatencyMs: latencyMs,
      updatedAt: new Date().toISOString()
    });
  }

  const PER_MODEL_TIMEOUT_MS = 90_000;

  async function runWithModelFallback<T>(
    totalBudgetMs: number,
    signal: AbortSignal | undefined,
    operation: (
      model: string,
      remainingTimeoutMs: number,
      activeClient: GoogleGenAI
    ) => Promise<T>,
    canFallback?: () => boolean,
    tier: InterviewModelTier = "lite",
    pinnedModels?: readonly string[],
    clientPool: readonly GoogleGenAI[] = clients
  ): Promise<T> {
    const attemptTimeoutMs = Math.max(totalBudgetMs, PER_MODEL_TIMEOUT_MS);
    const now = Date.now();
    const rawChain = pinnedModels ? [...pinnedModels] : buildInterviewModelChain(env.GEMINI_MODEL, tier);
    const modelChain = [...rawChain].sort((a, b) => {
      const aState = modelStatusMap.get(a);
      const bState = modelStatusMap.get(b);
      const aCooling =
        aState?.status === "rate_limited" &&
        aState.updatedAt !== null &&
        now - Date.parse(aState.updatedAt) < 120_000;
      const bCooling =
        bState?.status === "rate_limited" &&
        bState.updatedAt !== null &&
        now - Date.parse(bState.updatedAt) < 120_000;
      if (aCooling === bCooling) return 0;
      return aCooling ? 1 : -1;
    });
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
      const hasMore = index < attempts.length - 1;
      const startedAt = Date.now();
      try {
        const result = await operation(attempt.model, attemptTimeoutMs, attempt.activeClient);
        recordModelOutcome(attempt.model, "available", Date.now() - startedAt);
        return result;
      } catch (error) {
        lastError = error;
        const msg =
          error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
        const status = getHttpStatusCode(error);
        const outcome: InterviewModelStatus["status"] =
          status === 429 ||
          msg.includes("rate limit") ||
          msg.includes("quota") ||
          msg.includes("rpd") ||
          msg.includes("rpm") ||
          msg.includes("tpm")
            ? "rate_limited"
            : status === 503 || msg.includes("high demand") || msg.includes("overloaded")
              ? "overloaded"
              : "error";
        recordModelOutcome(attempt.model, outcome, Date.now() - startedAt);
        const fallbackAllowed = canFallback ? canFallback() : true;
        if (
          !hasMore ||
          signal?.aborted ||
          !fallbackAllowed ||
          !isFallbackEligibleError(error)
        ) {
          throw error;
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Gemini operation failed");
  }

  return {
    mode: "gemini",
    getModelStatuses() {
      return Array.from(modelStatusMap.values());
    },
    async generateOpeningQuestion(context, signal) {
      const systemInstruction = buildInterviewerSystemInstruction(context);
      const input = buildInterviewerTurnInput(context);

      return runWithModelFallback(env.AI_REQUEST_TIMEOUT_MS, signal, async (model, timeoutMs, activeClient) => {
        const interaction = await activeClient.interactions.create(
          {
            model,
            input,
            system_instruction: systemInstruction,
            store: false,
            automatic_continuation: false,
            generation_config: {
              temperature: 0.55,
              max_output_tokens: 1500,
              ...(model.includes("flash-lite") ? {} : { thinking_level: "low" })
            }
          },
          {
            signal,
            timeout_ms: timeoutMs,
            retries: { strategy: "none" }
          }
        );

        const text = extractInteractionResponseText(interaction);
        if (!text) {
          throw new Error("Gemini returned empty opening interview question");
        }
        return text;
      }, undefined, resolveModelTierForTurn(context.roundType, context.stageOrder));
    },

    async streamNextTurn(context, onToken, signal) {
      const systemInstruction = buildInterviewerSystemInstruction(context);
      const input = buildInterviewerTurnInput(context);
      let emittedAnyToken = false;

      return runWithModelFallback(
        env.AI_REQUEST_TIMEOUT_MS,
        signal,
        async (model, timeoutMs, activeClient) => {
          let collected = "";
          const stream = await activeClient.interactions.create(
            {
              model,
              input,
              system_instruction: systemInstruction,
              stream: true,
              store: false,
              automatic_continuation: false,
              generation_config: {
                temperature: 0.55,
                max_output_tokens: 1600,
                ...(model.includes("flash-lite") ? {} : { thinking_level: "low" })
              }
            },
            {
              signal,
              timeout_ms: timeoutMs,
              retries: { strategy: "none" }
            }
          );

          for await (const event of stream) {
            if (signal?.aborted) {
              throw new DOMException("Aborted", "AbortError");
            }

            if (event.event_type === "step.delta" && event.delta.type === "text") {
              const chunk = event.delta.text;
              if (chunk.length > 0) {
                collected += chunk;
                emittedAnyToken = true;
                onToken(chunk);
              }
            } else if (event.event_type === "error") {
              throw new Error(event.error?.message ?? "Gemini interaction stream error");
            } else if (
              event.event_type === "interaction.completed" &&
              collected.trim().length === 0
            ) {
              const fallbackText = extractTextFromSteps(event.interaction.steps);
              if (fallbackText.length > 0) {
                collected = fallbackText;
                emittedAnyToken = true;
                onToken(fallbackText);
              }
            }
          }

          const trimmed = collected.trim();
          if (!trimmed) {
            throw new Error("Gemini stream completed without producing question text");
          }
          return trimmed;
        },
        () => !emittedAnyToken,
        resolveModelTierForTurn(context.roundType, context.stageOrder)
      );
    },

    async generateHint(context, signal) {
      const { systemInstruction, input } = buildHintPromptInput(context);
      const responseFormat = toInteractionsJsonResponseFormat(interviewHintSchema);

      return runWithModelFallback(env.AI_REQUEST_TIMEOUT_MS, signal, async (model, timeoutMs, activeClient) => {
        const interaction = await activeClient.interactions.create(
          {
            model,
            input,
            system_instruction: systemInstruction,
            store: false,
            response_format: responseFormat,
            generation_config: {
              temperature: 0.35,
              max_output_tokens: 1200,
              ...(model.includes("flash-lite") ? {} : { thinking_level: "low" })
            }
          },
          {
            signal,
            timeout_ms: timeoutMs,
            retries: { strategy: "none" }
          }
        );

        const raw = stripJsonCodeFences(extractInteractionResponseText(interaction));
        const parsed = JSON.parse(raw) as unknown;
        return interviewHintSchema.parse(parsed);
      }, undefined, "lite");
    },

    async evaluateTurnAnswer(context, signal) {
      const { systemInstruction, input } = buildTurnFeedbackPromptInput(context);
      const responseFormat = toInteractionsJsonResponseFormat(interviewTurnFeedbackSchema);

      return runWithModelFallback(env.AI_REQUEST_TIMEOUT_MS, signal, async (model, timeoutMs, activeClient) => {
        const interaction = await activeClient.interactions.create(
          {
            model,
            input,
            system_instruction: systemInstruction,
            store: false,
            response_format: responseFormat,
            generation_config: {
              temperature: 0.3,
              max_output_tokens: 1400,
              ...(model.includes("flash-lite") ? {} : { thinking_level: "low" })
            }
          },
          {
            signal,
            timeout_ms: timeoutMs,
            retries: { strategy: "none" }
          }
        );

        const raw = stripJsonCodeFences(extractInteractionResponseText(interaction));
        const parsed = JSON.parse(raw) as unknown;
        return interviewTurnFeedbackSchema.parse(parsed);
      }, undefined, "strong");
    },

    async evaluateSession(context, signal) {
      const { systemInstruction, input } = buildScorecardPromptInput(context);
      const responseFormat = toInteractionsJsonResponseFormat(interviewScorecardSchema);
      const scorecardBudgetMs = Math.max(env.AI_REQUEST_TIMEOUT_MS, 120_000);
      const maxOutputTokens = Math.min(8192, Math.max(4096, context.transcript.length * 350));

      return runWithModelFallback(scorecardBudgetMs, signal, async (model, timeoutMs, activeClient) => {
        const interaction = await activeClient.interactions.create(
          {
            model,
            input,
            system_instruction: systemInstruction,
            store: false,
            response_format: responseFormat,
            generation_config: {
              temperature: 0.2,
              max_output_tokens: maxOutputTokens,
              ...(model.includes("flash-lite") ? {} : { thinking_level: "low" })
            }
          },
          {
            signal,
            timeout_ms: timeoutMs,
            retries: { strategy: "none" }
          }
        );

        assertCompleteInteraction(interaction);
        const raw = stripJsonCodeFences(extractInteractionResponseText(interaction));
        const parsed = JSON.parse(raw) as unknown;
        return interviewScorecardSchema.parse(parsed);
      }, undefined, "strong");
    },

    async transcribeAudio(context, signal) {
      const customVocabulary = extractTranscriptionVocabulary(context);
      const languageCodes = context.language === "VI" ? ["vi-VN", "en-US"] : ["en-US"];
      const transcribeBudgetMs = Math.min(env.AI_REQUEST_TIMEOUT_MS, 45_000);
      const baseMime = (context.mimeType.split(";")[0] ?? "").trim().toLowerCase();
      const normalizedMimeType =
        baseMime === "audio/mp4" || baseMime === "audio/x-m4a"
          ? "audio/m4a"
          : baseMime || "audio/webm";

      return runWithModelFallback(
        transcribeBudgetMs,
        signal,
        async (model, timeoutMs, activeClient) => {
          const requestBody = {
            model,
            input: [
              {
                type: "audio",
                data: context.audioBase64,
                mime_type: normalizedMimeType
              }
            ],
            stream: false,
            store: false,
            automatic_continuation: false,
            generation_config: {
              transcription_config: {
                language_codes: languageCodes,
                mode: "smart",
                ...(customVocabulary.length > 0 ? { custom_vocabulary: customVocabulary } : {})
              }
            }
          } as unknown as Parameters<GoogleGenAI["interactions"]["create"]>[0];

          const interaction = (await activeClient.interactions.create(requestBody, {
            signal,
            timeout_ms: timeoutMs,
            retries: { strategy: "none" }
          })) as Parameters<typeof extractInteractionResponseText>[0];

          return extractInteractionResponseText(interaction).trim();
        },
        undefined,
        "lite",
        [AUDIO_TRANSCRIPTION_MODEL],
        transcribeClients
      );
    }
  };
}

export function createInterviewAiProvider(
  env: Pick<ApiEnv, "AI_PROVIDER_MODE" | "GEMINI_API_KEY" | "GEMINI_MODEL" | "AI_REQUEST_TIMEOUT_MS"> &
    Partial<Pick<ApiEnv, "GEMINI_FALLBACK_API_KEY">>
): InterviewAiProvider {
  if (env.AI_PROVIDER_MODE === "gemini") {
    return createGeminiInterviewAiProvider(env);
  }
  return createMockInterviewAiProvider();
}
