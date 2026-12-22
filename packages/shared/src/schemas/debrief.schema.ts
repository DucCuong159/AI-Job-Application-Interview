import { z } from "zod";
import { countWords } from "../engine/text";
import {
  type InterviewLanguage,
  interviewLanguageSchema,
  interviewRoundTypeSchema,
} from "./interview.schema";
import type { InterviewRoundType } from "../constants/interview";

export const ASSESSED_LEVELS = ["JUNIOR", "MID", "SENIOR", "LEAD"] as const;
export type AssessedLevel = (typeof ASSESSED_LEVELS)[number];

export const DEBRIEF_STATUSES = [
  "PENDING",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
] as const;
export type DebriefStatus = (typeof DEBRIEF_STATUSES)[number];

export const DEBRIEF_MIN_ITEMS = 1;
export const DEBRIEF_MAX_ITEMS = 20;
export const DEBRIEF_WEAK_SCORE_THRESHOLD = 70;
export const DEBRIEF_GOLDEN_ANSWER_TARGET_WORDS = 180;
export const DEBRIEF_GOLDEN_ANSWER_MAX_WORDS = 220;

export const assessedLevelSchema = z.enum(ASSESSED_LEVELS);
export const debriefStatusSchema = z.enum(DEBRIEF_STATUSES);

export function sanitizedText(min: number, max: number, label: string) {
  return z
    .string()
    .transform((value) => value.replaceAll("\u0000", "").trim())
    .pipe(
      z
        .string()
        .min(min, `${label} is required`)
        .max(max, `${label} must not exceed ${max} characters`),
    );
}

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidCalendarDate(value: string): boolean {
  const match = DATE_ONLY_REGEX.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const debriefDateSchema = z
  .string()
  .transform((value) => value.replaceAll("\u0000", "").trim())
  .transform((value) => (value.length > 0 ? value : undefined))
  .refine((value) => value === undefined || isValidCalendarDate(value), {
    message: "Interview date must be a valid YYYY-MM-DD date",
  })
  .optional();

export const createDebriefItemSchema = z.object({
  question: sanitizedText(1, 3000, "Question"),
  candidateAnswer: sanitizedText(1, 8000, "Candidate answer"),
  interviewerReaction: z
    .string()
    .transform((value) => value.replaceAll("\u0000", "").trim())
    .pipe(z.string().max(1500, "Interviewer reaction must not exceed 1500 characters"))
    .transform((value) => (value.length > 0 ? value : undefined))
    .optional(),
});

export type CreateDebriefItemInput = z.infer<typeof createDebriefItemSchema>;

export const createDebriefSchema = z.object({
  jobApplicationId: sanitizedText(1, 100, "Job application ID"),
  roundType: interviewRoundTypeSchema,
  language: interviewLanguageSchema.optional(),
  interviewDate: debriefDateSchema,
  items: z
    .array(createDebriefItemSchema)
    .min(DEBRIEF_MIN_ITEMS, `At least ${DEBRIEF_MIN_ITEMS} Q&A pair is required`)
    .max(DEBRIEF_MAX_ITEMS, `At most ${DEBRIEF_MAX_ITEMS} Q&A pairs are allowed`),
});

export type CreateDebriefInput = z.infer<typeof createDebriefSchema>;

export const debriefItemAiOutputSchema = z.object({
  orderIndex: z.number().int().min(0),
  score: z.number().int().min(0).max(100),
  assessedLevel: assessedLevelSchema,
  critique: sanitizedText(1, 3000, "Critique"),
  redFlags: z.array(sanitizedText(1, 500, "Red flag")).max(8),
  missingPoints: z.array(sanitizedText(1, 500, "Missing point")).max(8),
  goldenAnswer: sanitizedText(1, 3000, "Golden answer").refine(
    (value) => countWords(value) <= DEBRIEF_GOLDEN_ANSWER_MAX_WORDS,
    {
      message: `Golden answer must not exceed ${DEBRIEF_GOLDEN_ANSWER_MAX_WORDS} words`,
    },
  ),
});

export type DebriefItemAiOutput = z.infer<typeof debriefItemAiOutputSchema>;

export const debriefAiOutputSchema = z.object({
  assessedLevel: assessedLevelSchema,
  summary: sanitizedText(1, 2000, "Summary"),
  items: z.array(debriefItemAiOutputSchema).min(DEBRIEF_MIN_ITEMS).max(DEBRIEF_MAX_ITEMS),
});

export type DebriefAiOutput = z.infer<typeof debriefAiOutputSchema>;

export interface DebriefItemDto {
  id: string;
  debriefId: string;
  orderIndex: number;
  question: string;
  candidateAnswer: string;
  interviewerReaction: string | null;
  score: number | null;
  assessedLevel: AssessedLevel | null;
  critique: string | null;
  redFlags: string[];
  missingPoints: string[];
  goldenAnswer: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DebriefSummaryDto {
  id: string;
  jobApplicationId: string;
  companyName: string;
  jobTitle: string;
  roundType: InterviewRoundType;
  language: InterviewLanguage;
  interviewDate: string | null;
  status: DebriefStatus;
  overallScore: number | null;
  assessedLevel: AssessedLevel | null;
  itemCount: number;
  weakItemCount: number;
  provider: string;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DebriefDetailDto extends DebriefSummaryDto {
  summary: string | null;
  items: DebriefItemDto[];
}

export type DebriefStreamEvent =
  | {
      type: "status";
      debriefId: string;
      status: DebriefStatus;
    }
  | {
      type: "completed";
      debriefId: string;
      status: "COMPLETED";
      debrief: DebriefDetailDto;
    }
  | {
      type: "failed";
      debriefId: string;
      status: "FAILED";
      errorMessage: string;
    }
  | {
      type: "heartbeat";
      debriefId: string;
      timestamp: string;
    };
