import { z } from "zod";
import { validateTaxonomyPath } from "../constants/question-taxonomy";
import {
  CV_MAX_TEXT_CHARS,
  CV_MIN_TEXT_CHARS,
  JD_MAX_CHARS,
  JD_MIN_CHARS
} from "../constants/limits";

const optionalTaxonomyField = z
  .string()
  .trim()
  .max(80)
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .optional();

export const createScanSchema = z
  .object({
    cvText: z
      .string()
      .trim()
      .min(CV_MIN_TEXT_CHARS, `CV text must be at least ${CV_MIN_TEXT_CHARS} characters`)
      .max(CV_MAX_TEXT_CHARS, `CV text must not exceed ${CV_MAX_TEXT_CHARS} characters`),
    jdText: z
      .string()
      .trim()
      .min(JD_MIN_CHARS, `Job description must be at least ${JD_MIN_CHARS} characters`)
      .max(JD_MAX_CHARS, `Job description must not exceed ${JD_MAX_CHARS} characters`),
    companyName: z.string().trim().max(120, "Company name is too long").optional(),
    jobTitle: z.string().trim().max(120, "Job title is too long").optional(),
    industryGroup: optionalTaxonomyField,
    discipline: optionalTaxonomyField,
    role: optionalTaxonomyField,
  })
  .superRefine((data, ctx) => {
    const hasAny = Boolean(data.industryGroup || data.discipline || data.role);
    if (!hasAny) {
      return;
    }
    if (!data.industryGroup) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["industryGroup"],
        message: "industryGroup is required when discipline or role is specified",
      });
      return;
    }
    if (!validateTaxonomyPath(data.industryGroup, data.discipline, data.role)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["role"],
        message: "Invalid taxonomy path (industryGroup / discipline / role)",
      });
    }
  });

export type CreateScanInput = z.infer<typeof createScanSchema>;

export const updateScanDraftSchema = z.object({
  cvText: z
    .string()
    .trim()
    .min(CV_MIN_TEXT_CHARS, `CV text must be at least ${CV_MIN_TEXT_CHARS} characters`)
    .max(CV_MAX_TEXT_CHARS, `CV text must not exceed ${CV_MAX_TEXT_CHARS} characters`)
});

export type UpdateScanDraftInput = z.infer<typeof updateScanDraftSchema>;

export const emailLanguageSchema = z.enum(["EN", "VI"]);
export type EmailLanguage = z.infer<typeof emailLanguageSchema>;

export const generateEmailSchema = z.object({
  language: emailLanguageSchema.optional()
});
export type GenerateEmailInput = z.infer<typeof generateEmailSchema>;

export const generatedEmailEntrySchema = z.object({
  recipientEmail: z.string().trim().max(254).optional(),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(4000),
  generatedAt: z.string()
});
export type GeneratedEmailEntry = z.infer<typeof generatedEmailEntrySchema>;

export const generatedEmailsMapSchema = z.object({
  application: generatedEmailEntrySchema.optional(),
  application_en: generatedEmailEntrySchema.optional(),
  application_vi: generatedEmailEntrySchema.optional()
});
export type GeneratedEmailsMap = z.infer<typeof generatedEmailsMapSchema>;

export const generateCoverLetterSchema = z.object({
  language: emailLanguageSchema.optional()
});
export type GenerateCoverLetterInput = z.infer<typeof generateCoverLetterSchema>;

export const generatedCoverLetterEntrySchema = z.object({
  content: z.string().trim().min(1).max(6000),
  generatedAt: z.string()
});
export type GeneratedCoverLetterEntry = z.infer<typeof generatedCoverLetterEntrySchema>;

export const generatedCoverLettersMapSchema = z.object({
  cover_letter_en: generatedCoverLetterEntrySchema.optional(),
  cover_letter_vi: generatedCoverLetterEntrySchema.optional()
});
export type GeneratedCoverLettersMap = z.infer<typeof generatedCoverLettersMapSchema>;

export const updateEmailDraftSchema = z.object({
  language: emailLanguageSchema,
  recipientEmail: z.string().trim().max(254).optional(),
  subject: z.string().trim().min(1, "Email subject cannot be empty").max(200),
  body: z.string().trim().min(1, "Email body cannot be empty").max(4000)
});
export type UpdateEmailDraftInput = z.infer<typeof updateEmailDraftSchema>;

export const updateCoverLetterDraftSchema = z.object({
  language: emailLanguageSchema,
  content: z.string().trim().min(1, "Cover letter content cannot be empty").max(6000)
});
export type UpdateCoverLetterDraftInput = z.infer<typeof updateCoverLetterDraftSchema>;

export const scanResultSchema = z.object({
  matchScore: z.number().int().min(0).max(100),
  matchedKeywords: z.array(z.string()),
  missingKeywords: z.array(z.string()),
  suggestions: z.array(z.string()),
  extractedKeywords: z.array(z.string())
});

export type ScanResult = z.infer<typeof scanResultSchema>;

export const APPLICATION_STATUSES = [
  "SCANNED",
  "IN_PROGRESS",
  "APPLIED",
  "INTERVIEWING",
  "ARCHIVED"
] as const;
export type ApplicationStatusType = (typeof APPLICATION_STATUSES)[number];

export type JobLanguageType = EmailLanguage;

export type XyzSuggestion = {
  sectionContext?: string | null;
  original: string;
  rewritten: string;
  reason: string;
};

export interface ScanResultRecord {
  id: string;
  jobApplicationId: string;
  matchScore: number;
  jdKeywords: string[];
  jobTitleAliases: string[];
  keyCompetencies: string[];
  missingKeywords: string[];
  xyzSuggestions: XyzSuggestion[];
  summary: string;
  provider: string;
  generatedEmails: GeneratedEmailsMap | null;
  generatedCoverLetters: GeneratedCoverLettersMap | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface JobApplicationWithScan {
  id: string;
  userId: string;
  companyName: string;
  jobTitle: string;
  industryGroup: string | null;
  discipline: string | null;
  role: string | null;
  language: JobLanguageType;
  jdText: string;
  scannedCvText: string;
  cvTextSnapshot: string;
  status: ApplicationStatusType;
  createdAt: string | Date;
  updatedAt: string | Date;
  scanResult: ScanResultRecord | null;
}

export interface ApplicationListItem {
  id: string;
  companyName: string;
  jobTitle: string;
  industryGroup: string | null;
  discipline: string | null;
  role: string | null;
  language: JobLanguageType;
  jdPreview: string;
  isEdited: boolean;
  status: ApplicationStatusType;
  createdAt: string | Date;
  updatedAt: string | Date;
  scanResult: {
    matchScore: number;
    jdKeywords: string[];
    missingKeywords: string[];
    provider: string;
  } | null;
}
