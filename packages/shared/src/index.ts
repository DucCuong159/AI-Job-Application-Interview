import { z } from "zod";

export const APP_NAME = "AI Career & Interview OS" as const;

export const healthStatusSchema = z.object({
  status: z.literal("ok"),
  service: z.string().trim().min(1, "Service name is required"),
  timestamp: z.iso.datetime(),
});

export type HealthStatus = z.infer<typeof healthStatusSchema>;

/** Creates a validated health status payload for a workspace service. */
export function createHealthStatus(service: string): HealthStatus {
  return healthStatusSchema.parse({
    status: "ok",
    service,
    timestamp: new Date().toISOString(),
  });
}

export {
  INDUSTRIES,
  INDUSTRY_LABELS,
  type IndustryType,
} from "./constants/industries";
export {
  CV_MAX_FILE_BYTES,
  CV_MAX_PDF_PAGES,
  CV_MAX_TEXT_CHARS,
  CV_MIN_TEXT_CHARS,
  JD_MAX_CHARS,
  JD_MIN_CHARS,
  RATE_LIMIT_MAX_SCANS_PER_HOUR,
} from "./constants/limits";
export {
  loginSchema,
  registerSchema,
  type AuthUserSummary,
  type LoginInput,
  type RegisterInput,
} from "./schemas/auth.schema";
export {
  APPLICATION_STATUSES,
  createScanSchema,
  emailLanguageSchema,
  generateCoverLetterSchema,
  generateEmailSchema,
  generatedCoverLetterEntrySchema,
  generatedCoverLettersMapSchema,
  generatedEmailEntrySchema,
  generatedEmailsMapSchema,
  scanResultSchema,
  updateCoverLetterDraftSchema,
  updateEmailDraftSchema,
  updateScanDraftSchema,
  type ApplicationListItem,
  type ApplicationStatusType,
  type CreateScanInput,
  type EmailLanguage,
  type GenerateCoverLetterInput,
  type GenerateEmailInput,
  type GeneratedCoverLetterEntry,
  type GeneratedCoverLettersMap,
  type GeneratedEmailEntry,
  type GeneratedEmailsMap,
  type JobApplicationWithScan,
  type JobLanguageType,
  type ScanResult,
  type ScanResultRecord,
  type UpdateCoverLetterDraftInput,
  type UpdateEmailDraftInput,
  type UpdateScanDraftInput,
  type XyzSuggestion,
} from "./schemas/scan.schema";
export {
  countWords,
  escapeRegex,
  normalizeForSearch,
  stripMarkdown,
  toAsciiFileName,
} from "./engine/text";
export {
  detectLanguage,
  type DetectedLanguage,
} from "./engine/language";
export {
  createAtsAnalyzer,
  type AtsAnalysis,
  type AtsBreakdown,
} from "./engine/ats-rule-engine";
export {
  classifySkillPriorities,
  compareSkills,
  countSkillOccurrences,
  extractSkillsFromText,
  filterSkillKeywords,
  type SkillComparisonRow,
  type SkillPriority,
} from "./engine/skill-normalizer";
export {
  evaluateRecruiterTips,
  evaluateSearchability,
  type DiagnosticStatus,
  type RecruiterTipItem,
  type RecruiterTipsReport,
  type SearchabilityCheck,
  type SearchabilityReport,
  type SearchabilitySubItem,
} from "./engine/ats-diagnostics";
export * from "./constants/interview";
export * from "./constants/question-taxonomy";
export * from "./schemas/interview.schema";
export * from "./schemas/debrief.schema";
export * from "./schemas/vault.schema";
export * from "./schemas/question-bank.schema";
