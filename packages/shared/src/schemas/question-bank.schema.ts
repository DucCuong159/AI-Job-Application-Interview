import { z } from "zod";
import type { InterviewRoundType } from "../constants/interview";
import { validateTaxonomyPath } from "../constants/question-taxonomy";
import {
  interviewLanguageSchema,
  interviewRoundTypeSchema,
  type InterviewLanguage,
} from "./interview.schema";

export const QUESTION_ROUND_SHORT_LABELS: Record<InterviewRoundType, string> = {
  HR_SCREENING: "Round 1: HR Screening",
  SPECIALIST_TECHNICAL: "Round 2: Specialist Panel",
  CEO_EXECUTIVE: "Round 3: CEO / Executive",
  OFFER_NEGOTIATION: "Round 4: Offer Negotiation",
};

export const QUESTION_LEVELS = [
  "FRESHER",
  "JUNIOR",
  "MID",
  "SENIOR",
  "LEAD",
] as const;
export type QuestionLevel = (typeof QUESTION_LEVELS)[number];

export const QUESTION_LEVEL_LABELS: Record<QuestionLevel, string> = {
  FRESHER: "Fresher",
  JUNIOR: "Junior",
  MID: "Mid-level",
  SENIOR: "Senior",
  LEAD: "Lead",
};

export const QUESTION_DIFFICULTIES = ["EASY", "MEDIUM", "HARD"] as const;
export type QuestionDifficulty = (typeof QUESTION_DIFFICULTIES)[number];

export const QUESTION_DIFFICULTY_LABELS: Record<QuestionDifficulty, string> = {
  EASY: "EASY",
  MEDIUM: "MEDIUM",
  HARD: "HARD",
};

export const QUESTION_SORT_MODES = ["popular", "newest"] as const;
export type QuestionSortMode = (typeof QUESTION_SORT_MODES)[number];

export const QUESTION_BANK_DEFAULT_LIMIT = 20;
export const QUESTION_BANK_MAX_LIMIT = 50;
export const QUESTION_MAX_TAGS = 5;
export const QUESTION_MAX_FILTER_CODES = 30;

function csvCodeArraySchema() {
  return z
    .string()
    .max(2500)
    .transform((raw) => {
      const unique = new Set<string>();
      for (const part of raw.split(",")) {
        const trimmed = part.trim();
        if (trimmed.length > 0 && trimmed.length <= 80) {
          unique.add(trimmed);
        }
        if (unique.size >= QUESTION_MAX_FILTER_CODES) {
          break;
        }
      }
      return unique.size > 0 ? Array.from(unique) : undefined;
    })
    .optional();
}

const booleanFlagSchema = z
  .union([z.boolean(), z.string()])
  .transform((val) => {
    if (typeof val === "boolean") return val;
    const normalized = val.trim().toLowerCase();
    return normalized === "true" || normalized === "1";
  })
  .default(false);

export const listQuestionsQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(120)
    .transform((val) => (val.length > 0 ? val : undefined))
    .optional(),
  industryGroups: csvCodeArraySchema(),
  disciplines: csvCodeArraySchema(),
  roles: csvCodeArraySchema(),
  level: z.enum(QUESTION_LEVELS).optional(),
  roundType: interviewRoundTypeSchema.optional(),
  includeGeneral: booleanFlagSchema,
  sort: z.enum(QUESTION_SORT_MODES).default("popular"),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(QUESTION_BANK_MAX_LIMIT)
    .default(QUESTION_BANK_DEFAULT_LIMIT),
});

export type ListQuestionsQueryInput = z.infer<typeof listQuestionsQuerySchema>;

const optionalTaxonomyCode = z
  .string()
  .trim()
  .max(80)
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .optional();

const tagsArraySchema = z
  .array(z.string().trim().min(1).max(40))
  .max(20)
  .transform((tags) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const tag of tags) {
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tag);
      if (out.length >= QUESTION_MAX_TAGS) break;
    }
    return out;
  })
  .default([]);

const optionalQuestionTextSchema = z
  .preprocess(
    (val) => {
      if (typeof val !== "string") return val;
      const trimmed = val.trim();
      return trimmed.length === 0 ? undefined : trimmed;
    },
    z
      .string()
      .min(10, "Question must be at least 10 characters")
      .max(1000, "Question must be at most 1000 characters")
      .optional(),
  );

export const createQuestionSchema = z
  .object({
    questionTextVi: optionalQuestionTextSchema,
    questionTextEn: optionalQuestionTextSchema,
    roundType: interviewRoundTypeSchema.default("SPECIALIST_TECHNICAL"),
    level: z.enum(QUESTION_LEVELS),
    difficulty: z.enum(QUESTION_DIFFICULTIES).default("MEDIUM"),
    isGeneral: z.boolean().default(false),
    industryGroup: optionalTaxonomyCode,
    discipline: optionalTaxonomyCode,
    role: optionalTaxonomyCode,
    companyName: z
      .string()
      .trim()
      .max(100)
      .nullable()
      .transform((val) => (val && val.length > 0 ? val : null))
      .optional(),
    tags: tagsArraySchema,
  })
  .superRefine((data, ctx) => {
    if (!data.questionTextVi && !data.questionTextEn) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["questionTextVi"],
        message: "Please enter question content in Vietnamese or English.",
      });
    }
    if (data.isGeneral) {
      return;
    }
    if (!data.industryGroup) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["industryGroup"],
        message: "Please select an industry group or mark as a General question.",
      });
      return;
    }
    if (!validateTaxonomyPath(data.industryGroup, data.discipline, data.role)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["role"],
        message: "Invalid industry group, discipline, or role selection.",
      });
    }
  })
  .transform((data) => ({
    ...data,
    industryGroup: data.isGeneral ? null : (data.industryGroup ?? null),
    discipline: data.isGeneral ? null : (data.discipline ?? null),
    role: data.isGeneral ? null : (data.role ?? null),
    companyName: data.companyName ?? null,
  }));

export type CreateQuestionInput = z.infer<typeof createQuestionSchema>;

const optionalTagsArraySchema = z
  .array(z.string().trim().min(1).max(40))
  .max(20)
  .transform((tags) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const tag of tags) {
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tag);
      if (out.length >= QUESTION_MAX_TAGS) break;
    }
    return out;
  })
  .optional();

const questionTextSchema = z
  .string()
  .trim()
  .min(10, "Question must be at least 10 characters")
  .max(1000, "Question must be at most 1000 characters");

const optionalCompanyNameSchema = z
  .string()
  .trim()
  .max(100)
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .optional();

export const updateQuestionSchema = z
  .object({
    questionTextVi: questionTextSchema.optional(),
    questionTextEn: questionTextSchema.optional(),
    roundType: interviewRoundTypeSchema.optional(),
    level: z.enum(QUESTION_LEVELS).optional(),
    difficulty: z.enum(QUESTION_DIFFICULTIES).optional(),
    isGeneral: z.boolean().optional(),
    industryGroup: optionalTaxonomyCode,
    discipline: optionalTaxonomyCode,
    role: optionalTaxonomyCode,
    companyName: optionalCompanyNameSchema,
    tags: optionalTagsArraySchema,
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field must be provided for update",
  });

export type UpdateQuestionInput = z.infer<typeof updateQuestionSchema>;

export const practiceQuestionSchema = z.object({
  answerText: z
    .string()
    .trim()
    .min(10, "Answer must be at least 10 characters")
    .max(5000, "Answer must be at most 5000 characters"),
  language: interviewLanguageSchema.default("VI"),
  jobApplicationId: z
    .string()
    .trim()
    .max(100)
    .transform((val) => (val.length > 0 ? val : undefined))
    .optional(),
});

export type PracticeQuestionInput = z.infer<typeof practiceQuestionSchema>;

export const questionPracticeFeedbackSchema = z.object({
  scoreOutOf10: z.number().int().min(0).max(10),
  strengths: z.array(z.string().trim().min(1).max(400)).min(1).max(4),
  blindSpots: z.array(z.string().trim().min(1).max(400)).min(1).max(4),
  optimalAnswer: z.string().trim().min(1).max(3000),
  followUpTip: z.string().trim().min(1).max(600),
});

export type QuestionPracticeFeedback = z.infer<
  typeof questionPracticeFeedbackSchema
>;

export interface QuestionBankItemDto {
  id: string;
  slug: string;
  questionTextVi: string;
  questionTextEn: string;
  roundType: InterviewRoundType;
  level: QuestionLevel;
  difficulty: QuestionDifficulty;
  isGeneral: boolean;
  industryGroup: string | null;
  discipline: string | null;
  role: string | null;
  companyName: string | null;
  tags: string[];
  practiceCount: number;
  isOwner: boolean;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionBankListResponseDto {
  items: QuestionBankItemDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface QuestionPracticeAttemptDto {
  id: string;
  questionId: string;
  language: InterviewLanguage;
  jobApplicationId: string | null;
  companyName: string | null;
  jobTitle: string | null;
  answerText: string;
  scoreOutOf10: number;
  feedback: QuestionPracticeFeedback;
  provider: string;
  createdAt: string;
}
