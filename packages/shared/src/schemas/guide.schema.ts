import { z } from "zod";
import { INDUSTRIES, type IndustryType } from "../constants/industries";
import { interviewLanguageSchema, type InterviewLanguage } from "./interview.schema";

export const GUIDE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const guideListQuerySchema = z.object({
  industry: z.enum(INDUSTRIES).optional(),
  language: interviewLanguageSchema.optional(),
  q: z
    .string()
    .trim()
    .max(120)
    .transform((val) => (val.length > 0 ? val : undefined))
    .optional(),
});

export type GuideListQueryInput = z.infer<typeof guideListQuerySchema>;

export const guideConceptSchema = z.object({
  title: z.string().trim().min(1).max(160),
  explanation: z.string().trim().min(1).max(1200),
});

export type GuideConcept = z.infer<typeof guideConceptSchema>;

export const guideQuestionSampleSchema = z.object({
  question: z.string().trim().min(1).max(500),
  whatInterviewerTests: z.string().trim().min(1).max(600),
  strongAnswerOutline: z.string().trim().min(1).max(1200),
  commonPitfall: z.string().trim().min(1).max(600),
});

export type GuideQuestionSample = z.infer<typeof guideQuestionSampleSchema>;

export const guideContentSchema = z.object({
  keyConcepts: z.array(guideConceptSchema).min(1).max(12),
  commonQuestions: z.array(guideQuestionSampleSchema).min(1).max(15),
  redFlags: z.array(z.string().trim().min(1).max(400)).min(1).max(12),
  checklist: z.array(z.string().trim().min(1).max(300)).min(1).max(15),
});

export type GuideContent = z.infer<typeof guideContentSchema>;

export interface GuideTopicSummaryDto {
  id: string;
  slug: string;
  industry: IndustryType;
  language: InterviewLanguage;
  title: string;
  summary: string;
  readingTimeMin: number;
  updatedAt: string;
}

export interface GuideTopicDetailDto extends GuideTopicSummaryDto {
  seoTitle: string;
  seoDescription: string;
  keyConcepts: GuideConcept[];
  commonQuestions: GuideQuestionSample[];
  redFlags: string[];
  checklist: string[];
}

export interface GuideSlugEntryDto {
  slug: string;
  updatedAt: string;
}
