import { z } from "zod";
import { INDUSTRIES } from "../constants/industries";
import {
  HIRE_VERDICTS,
  INTERVIEW_ACTIONS,
  INTERVIEW_ANSWER_MAX_CHARS,
  INTERVIEW_CUSTOM_FOLLOW_UP_MAX,
  INTERVIEW_CUSTOM_FOLLOW_UP_MIN,
  INTERVIEW_CUSTOM_MAIN_MAX,
  INTERVIEW_CUSTOM_MAIN_MIN,
  INTERVIEW_FEEDBACK_MODES,
  type InterviewFeedbackMode,
  INTERVIEW_MESSAGE_ROLES,
  INTERVIEW_PREFERRED_NEXT_TURN_KINDS,
  INTERVIEW_ROUND_TYPES,
  INTERVIEW_SESSION_STATUSES,
  INTERVIEW_TURN_KINDS,
  ROUND_STAGE_BLUEPRINTS,
  SALARY_BASES,
  SALARY_CURRENCIES,
  SCORECARD_STATUSES
} from "../constants/interview";
import { emailLanguageSchema } from "./scan.schema";

export const interviewRoundTypeSchema = z.enum(INTERVIEW_ROUND_TYPES);
export const interviewSessionStatusSchema = z.enum(INTERVIEW_SESSION_STATUSES);
export const interviewMessageRoleSchema = z.enum(INTERVIEW_MESSAGE_ROLES);
export const interviewTurnKindSchema = z.enum(INTERVIEW_TURN_KINDS);
export const scorecardStatusSchema = z.enum(SCORECARD_STATUSES);
export const hireVerdictSchema = z.enum(HIRE_VERDICTS);
export const interviewLanguageSchema = emailLanguageSchema;
export const salaryCurrencySchema = z.enum(SALARY_CURRENCIES);
export const salaryBasisSchema = z.enum(SALARY_BASES);
export const interviewActionSchema = z.enum(INTERVIEW_ACTIONS);
export const interviewFeedbackModeSchema = z.enum(INTERVIEW_FEEDBACK_MODES);

export type InterviewLanguage = z.infer<typeof interviewLanguageSchema>;

export const salaryContextSchema = z.object({
  currency: salaryCurrencySchema.default("VND"),
  basis: salaryBasisSchema.default("GROSS"),
  currentSalary: z.string().trim().max(80, "Current salary note is too long").optional(),
  expectedSalary: z.string().trim().max(80, "Expected salary note is too long").optional(),
  initialOffer: z.string().trim().max(80, "Initial offer note is too long").optional(),
  noticePeriod: z.string().trim().max(80, "Notice period is too long").optional()
});

export type SalaryContext = z.infer<typeof salaryContextSchema>;

export const stageTurnLimitOverrideSchema = z.object({
  maxMainQuestions: z
    .number()
    .int()
    .min(INTERVIEW_CUSTOM_MAIN_MIN)
    .max(INTERVIEW_CUSTOM_MAIN_MAX)
    .optional(),
  maxFollowUps: z
    .number()
    .int()
    .min(INTERVIEW_CUSTOM_FOLLOW_UP_MIN)
    .max(INTERVIEW_CUSTOM_FOLLOW_UP_MAX)
    .optional()
});

export const stageTurnLimitsMapSchema = z.record(
  z.string().regex(/^[1-9]\d*$/, "Stage order must be a positive integer"),
  stageTurnLimitOverrideSchema
);

export const updateInterviewStageLimitsSchema = z.object({
  stageOrder: z.number().int().min(1).max(10),
  maxMainQuestions: z
    .number()
    .int()
    .min(INTERVIEW_CUSTOM_MAIN_MIN)
    .max(INTERVIEW_CUSTOM_MAIN_MAX),
  maxFollowUps: z
    .number()
    .int()
    .min(INTERVIEW_CUSTOM_FOLLOW_UP_MIN)
    .max(INTERVIEW_CUSTOM_FOLLOW_UP_MAX)
});

export type UpdateInterviewStageLimitsInput = z.infer<
  typeof updateInterviewStageLimitsSchema
>;

export const createInterviewSchema = z
  .object({
    jobApplicationId: z.string().trim().min(1, "Job application ID is required"),
    roundType: interviewRoundTypeSchema,
    language: interviewLanguageSchema.optional(),
    feedbackMode: interviewFeedbackModeSchema.default("END_OF_SESSION").optional(),
    salaryContext: salaryContextSchema.optional(),
    stageTurnLimits: stageTurnLimitsMapSchema.optional()
  })
  .superRefine((value, ctx) => {
    if (!value.stageTurnLimits) return;
    const totalStages = ROUND_STAGE_BLUEPRINTS[value.roundType].length;
    for (const key of Object.keys(value.stageTurnLimits)) {
      const stageOrder = Number(key);
      if (stageOrder > totalStages) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["stageTurnLimits", key],
          message: `Stage ${key} does not exist for round ${value.roundType} (max ${totalStages})`
        });
      }
    }
  });

export type CreateInterviewInput = z.infer<typeof createInterviewSchema>;

export const respondInterviewSchema = z
  .object({
    action: interviewActionSchema,
    preferredNextTurnKind: z.enum(INTERVIEW_PREFERRED_NEXT_TURN_KINDS).optional(),
    content: z
      .string()
      .transform((value) => value.replaceAll("\u0000", "").trim())
      .optional()
  })
  .superRefine((value, ctx) => {
    if (
      typeof value.content === "string" &&
      value.content.length > INTERVIEW_ANSWER_MAX_CHARS
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["content"],
        message: `Answer must not exceed ${INTERVIEW_ANSWER_MAX_CHARS} characters`
      });
    }
    if (value.action === "answer" && (!value.content || value.content.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["content"],
        message: "Candidate answer content is required when action is 'answer'"
      });
    }
  });

export type RespondInterviewInput = z.infer<typeof respondInterviewSchema>;

export const interviewHintSchema = z.object({
  outline: z.array(z.string().trim().min(1)).min(2).max(5),
  sampleAnswer: z.string().trim().min(1).max(3000),
  keyEvidenceFromCv: z.array(z.string().trim().min(1)).max(5)
});

export type InterviewHint = z.infer<typeof interviewHintSchema>;

export const interviewTurnFeedbackSchema = z.object({
  scoreOutOf10: z.number().int().min(0).max(10),
  strengths: z.array(z.string().trim().min(1)).min(1).max(4),
  blindSpots: z.array(z.string().trim().min(1)).min(1).max(4),
  optimalAnswer: z.string().trim().min(1).max(3000)
});

export type InterviewTurnFeedback = z.infer<typeof interviewTurnFeedbackSchema>;

export const scorecardDimensionSchema = z.object({
  key: z.string().trim().min(1),
  label: z.string().trim().min(1),
  score: z.number().int().min(0).max(100),
  summary: z.string().trim().min(1)
});

export type ScorecardDimension = z.infer<typeof scorecardDimensionSchema>;

export const scorecardEvidenceAssessmentSchema = z.enum(["STRONG", "ADEQUATE", "WEAK"]);

export type ScorecardEvidenceAssessment = z.infer<typeof scorecardEvidenceAssessmentSchema>;

export const scorecardEvidenceSchema = z.object({
  questionExcerpt: z.string().trim().min(1),
  candidateExcerpt: z.string().trim().min(1),
  assessment: scorecardEvidenceAssessmentSchema,
  scoreOutOf10: z.number().int().min(0).max(10).optional(),
  strengths: z.array(z.string().trim().min(1)).max(4).optional(),
  blindSpots: z.array(z.string().trim().min(1)).max(4).optional(),
  feedback: z.string().trim().min(1),
  suggestedAnswer: z.string().trim().min(1).max(3000).optional()
});

export type ScorecardEvidence = z.infer<typeof scorecardEvidenceSchema>;

export const scorecardActionPrioritySchema = z.enum(["HIGH", "MEDIUM", "LOW"]);

export const scorecardActionItemSchema = z.object({
  priority: scorecardActionPrioritySchema,
  topic: z.string().trim().min(1),
  action: z.string().trim().min(1)
});

export type ScorecardActionItem = z.infer<typeof scorecardActionItemSchema>;

export const interviewScorecardSchema = z.object({
  overallScore: z.number().int().min(0).max(100),
  hireVerdict: hireVerdictSchema,
  summary: z.string().trim().min(1),
  dimensions: z.array(scorecardDimensionSchema).min(3).max(6),
  strengths: z.array(z.string().trim().min(1)).min(1),
  gaps: z.array(z.string().trim().min(1)),
  evidence: z.array(scorecardEvidenceSchema),
  actionPlan: z.array(scorecardActionItemSchema).min(1),
  negotiationInsights: z.array(z.string().trim().min(1)).optional()
});

export type InterviewScorecardPayload = z.infer<typeof interviewScorecardSchema>;

export interface InterviewMessageDto {
  id: string;
  sessionId: string;
  role: (typeof INTERVIEW_MESSAGE_ROLES)[number];
  turnKind: (typeof INTERVIEW_TURN_KINDS)[number];
  stageOrder: number;
  content: string;
  hintUsed: boolean;
  hint: InterviewHint | null;
  feedback: InterviewTurnFeedback | null;
  sequenceNo: number;
  createdAt: string;
}

export interface InterviewScorecardDto {
  id: string;
  sessionId: string;
  status: (typeof SCORECARD_STATUSES)[number];
  overallScore: number | null;
  hireVerdict: (typeof HIRE_VERDICTS)[number] | null;
  payload: InterviewScorecardPayload | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewStageInfoDto {
  stageOrder: number;
  key: string;
  title: string;
  focus: string;
  targetDurationLabel: string;
  mainQuestionsAsked: number;
  followUpsAsked: number;
  maxMainQuestions: number;
  maxFollowUps: number;
  canAskFollowUp: boolean;
  canAdvanceStage: boolean;
}

export interface InterviewSessionSummaryDto {
  id: string;
  jobApplicationId: string;
  companyName: string;
  jobTitle: string;
  industry: (typeof INDUSTRIES)[number];
  roundType: (typeof INTERVIEW_ROUND_TYPES)[number];
  language: InterviewLanguage;
  feedbackMode: InterviewFeedbackMode;
  status: (typeof INTERVIEW_SESSION_STATUSES)[number];
  currentStage: number;
  totalStages: number;
  salaryContext: SalaryContext | null;
  scorecardStatus: (typeof SCORECARD_STATUSES)[number] | null;
  overallScore: number | null;
  hireVerdict: (typeof HIRE_VERDICTS)[number] | null;
  startedAt: string;
  endedAt: string | null;
  updatedAt: string;
}

export interface InterviewSessionDetailDto extends InterviewSessionSummaryDto {
  stageInfo: InterviewStageInfoDto;
  messages: InterviewMessageDto[];
  scorecard: InterviewScorecardDto | null;
}

export type InterviewStreamEvent =
  | {
      type: "meta";
      sessionId: string;
      stageOrder: number;
      turnKind: (typeof INTERVIEW_TURN_KINDS)[number];
      readyToFinish: boolean;
    }
  | {
      type: "token";
      delta: string;
    }
  | {
      type: "turn_feedback";
      feedback: InterviewTurnFeedback;
    }
  | {
      type: "done";
      session: InterviewSessionDetailDto;
      latestMessage: InterviewMessageDto | null;
      readyToFinish: boolean;
    }
  | {
      type: "error";
      code: string;
      message: string;
    };

export interface InterviewScoreStreamEvent {
  type: "status" | "completed" | "failed" | "heartbeat";
  sessionId: string;
  scorecardStatus: (typeof SCORECARD_STATUSES)[number];
  scorecard?: InterviewScorecardDto | null;
  errorMessage?: string | null;
}

export const INTERVIEW_AUDIO_MAX_BYTES = 10 * 1024 * 1024;
export const INTERVIEW_AUDIO_MAX_DURATION_MS = 5 * 60 * 1000;
export const INTERVIEW_AUDIO_ALLOWED_MIME_TYPES = [
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/x-m4a"
] as const;

export const transcribeInterviewResponseSchema = z.object({
  transcript: z.string(),
  provider: z.enum(["gemini", "mock"])
});

export type TranscribeInterviewResponse = z.infer<typeof transcribeInterviewResponseSchema>;
