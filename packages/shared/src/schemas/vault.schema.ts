import { z } from "zod";
import { type InterviewRoundType } from "../constants/interview";
import { DEBRIEF_WEAK_SCORE_THRESHOLD } from "./debrief.schema";
import { type InterviewLanguage } from "./interview.schema";
import { normalizeForSearch, stripMarkdown } from "../engine/text";

export const VAULT_MAX_APPLICATIONS = 20;
export const VAULT_MAX_KEYWORDS = 24;
export const VAULT_MAX_CV_METRICS = 10;

export const VAULT_SCOPES = ["weak", "all"] as const;
export type VaultScope = (typeof VAULT_SCOPES)[number];

export const VAULT_SOURCES = ["DEBRIEF", "MOCK_COACH", "MOCK_SCORECARD"] as const;
export type VaultSource = (typeof VAULT_SOURCES)[number];

export const VAULT_ASSESSMENTS = ["CRITICAL", "WEAK", "ADEQUATE", "STRONG"] as const;
export type VaultAssessment = (typeof VAULT_ASSESSMENTS)[number];

export const VAULT_CRITICAL_SCORE_THRESHOLD = 50;

export const vaultQuerySchema = z.object({
  applicationIds: z
    .string()
    .max(2200)
    .transform((raw) => {
      const unique = new Set<string>();
      let hasNonEmptyPart = false;
      for (const part of raw.split(",")) {
        const trimmed = part.trim();
        if (trimmed.length === 0) {
          continue;
        }
        hasNonEmptyPart = true;
        if (trimmed.length <= 100) {
          unique.add(trimmed);
        }
        if (unique.size >= VAULT_MAX_APPLICATIONS) {
          break;
        }
      }
      if (!hasNonEmptyPart) {
        return undefined;
      }
      return Array.from(unique);
    })
    .optional(),
  scope: z.enum(VAULT_SCOPES).default("weak"),
});

export type VaultQueryInput = z.infer<typeof vaultQuerySchema>;

/** Maps a 0–100 score onto the unified Vault assessment severity band. */
export function classifyVaultScore(score: number): VaultAssessment {
  if (score < VAULT_CRITICAL_SCORE_THRESHOLD) {
    return "CRITICAL";
  }
  if (score < DEBRIEF_WEAK_SCORE_THRESHOLD) {
    return "WEAK";
  }
  return "STRONG";
}

/** Normalizes a question string for exact-match deduplication across applications. */
export function normalizeQuestionKey(text: string): string {
  return normalizeForSearch(stripMarkdown(text))
    .replace(/[^\p{L}\p{N}+#\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Selects the majority label language across selected applications, breaking ties with EN. */
export function resolveVaultLabelLanguage(
  languages: readonly InterviewLanguage[],
): InterviewLanguage {
  let viCount = 0;
  let enCount = 0;
  for (const lang of languages) {
    if (lang === "VI") {
      viCount += 1;
    } else {
      enCount += 1;
    }
  }
  return viCount > enCount ? "VI" : "EN";
}

const CONTACT_LINE_REGEX = /(?:mailto:|tel:|https?:\/\/|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|\+\d[\d\s()-]{6,})/i;
const YEAR_RANGE_ONLY_REGEX = /\b(?:19|20)\d{2}\s*[-–—]\s*(?:(?:19|20)\d{2}|present|current|now|hiện tại)\b/i;
const STRONG_METRIC_REGEX =
  /(?:\d+(?:[.,]\d+)?\s*(?:%|(?:x|k|m|b|ms|sec|s|rps|qps|usd|vnd|eur)(?![\p{L}\p{N}_])|\+)|[$€£]\s*\d+(?:[.,]\d+)?[kKmMbB]?|(?<![\p{L}\p{N}_])\d+(?:[.,]\d+)?\s*(?:triệu|tỷ|nghìn|million|billion|thousand|nodes?|users?|clients?|customers?|deals?|campaigns?|modules?|features?|teams?|projects?|engineers?|sprints?|tickets?|orders?|leads?|sessions?|người dùng|khách hàng|thành viên|dự án|lần)(?![\p{L}\p{N}_]))/iu;

/**
 * Extracts quantified CV highlight lines across one or more Markdown CV snapshots.
 * Strips formatting tokens, ignores bare dates/contact lines, deduplicates case-insensitively.
 */
export function extractCvMetricHighlights(
  cvTexts: readonly string[],
  limit: number = VAULT_MAX_CV_METRICS,
): string[] {
  if (limit <= 0) {
    return [];
  }

  const seen = new Set<string>();
  const results: string[] = [];

  for (const cvText of cvTexts) {
    const lines = cvText.replace(/\r\n?/g, "\n").split("\n");
    for (const rawLine of lines) {
      if (results.length >= limit) {
        return results;
      }

      const trimmedRaw = rawLine.trim();
      if (!trimmedRaw || /^#{1,6}\s+/.test(trimmedRaw)) {
        continue;
      }

      const isBullet = /^[-*+]\s+/.test(trimmedRaw) || /^\d+\.\s+/.test(trimmedRaw);
      const cleaned = stripMarkdown(trimmedRaw);
      if (!cleaned || cleaned.split(/\s+/).length < 4) {
        continue;
      }
      if (!isBullet && CONTACT_LINE_REGEX.test(trimmedRaw)) {
        continue;
      }
      if (isBullet && CONTACT_LINE_REGEX.test(cleaned)) {
        continue;
      }
      if (!isBullet && YEAR_RANGE_ONLY_REGEX.test(cleaned)) {
        continue;
      }
      if (!STRONG_METRIC_REGEX.test(cleaned)) {
        continue;
      }

      const dedupeKey = normalizeForSearch(cleaned);
      if (seen.has(dedupeKey)) {
        continue;
      }
      seen.add(dedupeKey);
      results.push(cleaned);
    }
  }

  return results;
}

export interface VaultLabels {
  title: string;
  subtitle: string;
  selectedAppsLabel: string;
  jdKeywordsTitle: string;
  missingKeywordsTitle: string;
  cvMetricsTitle: string;
  questionsTitle: string;
  questionLabel: string;
  candidateAnswerLabel: string;
  strengthsLabel: string;
  critiqueLabel: string;
  redFlagsLabel: string;
  missingPointsLabel: string;
  goldenAnswerLabel: string;
  exportPdfLabel: string;
  exportedAtLabel: string;
  pageLabel: string;
  emptyTitle: string;
  emptyDescription: string;
}

export const VAULT_LABELS: Record<InterviewLanguage, VaultLabels> = {
  EN: {
    title: "Interview Prep Vault",
    subtitle: "Consolidated weak spots, golden answers, JD keywords, and quantified CV metrics.",
    selectedAppsLabel: "Target Applications",
    jdKeywordsTitle: "Matched JD Keywords",
    missingKeywordsTitle: "Missing Keywords",
    cvMetricsTitle: "CV Metric Highlights",
    questionsTitle: "Priority Questions",
    questionLabel: "Question",
    candidateAnswerLabel: "Your Answer",
    strengthsLabel: "Strengths",
    critiqueLabel: "Critique",
    redFlagsLabel: "Red Flags",
    missingPointsLabel: "Missing Points",
    goldenAnswerLabel: "Golden Answer",
    exportPdfLabel: "Export PDF",
    exportedAtLabel: "Exported",
    pageLabel: "Page",
    emptyTitle: "No questions in your Vault yet",
    emptyDescription: "Complete a Mock Interview or Post-Interview Debrief to populate this sheet.",
  },
  VI: {
    title: "Kho Ôn Tập Phỏng Vấn",
    subtitle: "Tổng hợp câu hỏi yếu, câu trả lời mẫu, từ khóa JD và số liệu định lượng từ CV.",
    selectedAppsLabel: "Hồ sơ mục tiêu",
    jdKeywordsTitle: "Từ khóa JD đã khớp",
    missingKeywordsTitle: "Từ khóa còn thiếu",
    cvMetricsTitle: "Số liệu nổi bật trong CV",
    questionsTitle: "Câu hỏi ưu tiên ôn tập",
    questionLabel: "Câu hỏi",
    candidateAnswerLabel: "Câu trả lời của bạn",
    strengthsLabel: "Điểm mạnh",
    critiqueLabel: "Nhận xét",
    redFlagsLabel: "Điểm trừ / Rủi ro",
    missingPointsLabel: "Ý còn thiếu",
    goldenAnswerLabel: "Câu trả lời mẫu tối ưu",
    exportPdfLabel: "Xuất PDF",
    exportedAtLabel: "Ngày xuất",
    pageLabel: "Trang",
    emptyTitle: "Chưa có câu hỏi nào trong Vault",
    emptyDescription: "Hoàn thành một buổi Mock Interview hoặc Post-Interview Debrief để tổng hợp tại đây.",
  },
};

export interface VaultApplicationOptionDto {
  id: string;
  companyName: string;
  jobTitle: string;
  industryGroup: string | null;
  discipline: string | null;
  role: string | null;
  language: InterviewLanguage;
  matchScore: number | null;
  debriefCount: number;
  mockCount: number;
}

export interface VaultQuestionItemDto {
  id: string;
  jobApplicationId: string;
  companyName: string;
  jobTitle: string;
  roundType: InterviewRoundType;
  stageOrder?: number;
  source: VaultSource;
  question: string;
  candidateAnswer: string;
  score: number | null;
  assessment: VaultAssessment;
  strengths?: string[];
  critique: string;
  redFlags: string[];
  missingPoints: string[];
  goldenAnswer: string | null;
  createdAt: string;
}

export interface VaultStatsDto {
  totalItems: number;
  debriefItems: number;
  mockCoachItems: number;
  mockScorecardItems: number;
  criticalCount: number;
  weakCount: number;
}

export interface InterviewVaultDto {
  scope: VaultScope;
  labelLanguage: InterviewLanguage;
  selectedApplicationIds: string[];
  availableApplications: VaultApplicationOptionDto[];
  jdKeywords: string[];
  missingKeywords: string[];
  cvMetricHighlights: string[];
  items: VaultQuestionItemDto[];
  stats: VaultStatsDto;
}
