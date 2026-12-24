import type { Prisma } from "@prisma/client";
import {
  classifyVaultScore,
  extractCvMetricHighlights,
  interviewScorecardSchema,
  interviewTurnFeedbackSchema,
  normalizeForSearch,
  normalizeQuestionKey,
  resolveVaultLabelLanguage,
  VAULT_MAX_CV_METRICS,
  VAULT_MAX_KEYWORDS,
  type InterviewLanguage,
  type InterviewRoundType,
  type InterviewVaultDto,
  type VaultApplicationOptionDto,
  type VaultAssessment,
  type VaultQuestionItemDto,
  type VaultScope,
  type VaultSource,
} from "@career-os/shared";

export interface VaultDebriefItemRecord {
  id: string;
  question: string;
  candidateAnswer: string;
  score: number | null;
  critique: string | null;
  redFlagsJson: Prisma.JsonValue | null;
  missingPointsJson: Prisma.JsonValue | null;
  goldenAnswer: string | null;
  createdAt: Date;
}

export interface VaultSessionMessageRecord {
  role: "INTERVIEWER" | "CANDIDATE" | "SYSTEM";
  stageOrder: number;
  content: string;
  feedbackJson: Prisma.JsonValue | null;
  sequenceNo: number;
}

export interface VaultApplicationRecord {
  id: string;
  companyName: string;
  jobTitle: string;
  language: InterviewLanguage;
  cvTextSnapshot: string;
  scannedCvText: string;
  scanResult: {
    jdKeywords: Prisma.JsonValue;
    missingKeywords: Prisma.JsonValue;
  } | null;
  debriefs: Array<{
    roundType: InterviewRoundType;
    createdAt: Date;
    items: VaultDebriefItemRecord[];
  }>;
  interviewSessions: Array<{
    id: string;
    roundType: InterviewRoundType;
    updatedAt: Date;
    messages: VaultSessionMessageRecord[];
    scorecard: {
      status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
      payload: Prisma.JsonValue | null;
    } | null;
  }>;
}

const ASSESSMENT_RANK: Record<VaultAssessment, number> = {
  CRITICAL: 0,
  WEAK: 1,
  ADEQUATE: 2,
  STRONG: 3,
};

const SOURCE_RANK: Record<VaultSource, number> = {
  DEBRIEF: 0,
  MOCK_COACH: 1,
  MOCK_SCORECARD: 2,
};

function parseStringArray(raw: Prisma.JsonValue | null | undefined): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

/**
 * Ranks keywords by the number of distinct applications containing them (desc),
 * preserving first-seen casing and encounter order for ties.
 */
function aggregateKeywords(
  keywordLists: readonly string[][],
  limit: number = VAULT_MAX_KEYWORDS,
): string[] {
  const counts = new Map<string, { label: string; count: number; order: number }>();
  let nextOrder = 0;

  for (const list of keywordLists) {
    const seenInApp = new Set<string>();
    for (const rawKeyword of list) {
      const label = rawKeyword.trim();
      if (!label) continue;
      const key = normalizeForSearch(label);
      if (!key || seenInApp.has(key)) continue;
      seenInApp.add(key);

      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { label, count: 1, order: nextOrder });
        nextOrder += 1;
      }
    }
  }

  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .slice(0, limit)
    .map((entry) => entry.label);
}

function shouldReplaceDuplicate(
  existing: VaultQuestionItemDto,
  candidate: VaultQuestionItemDto,
): boolean {
  const assessmentDiff =
    ASSESSMENT_RANK[candidate.assessment] - ASSESSMENT_RANK[existing.assessment];
  if (assessmentDiff !== 0) {
    return assessmentDiff < 0;
  }

  const existingScore = existing.score ?? Number.POSITIVE_INFINITY;
  const candidateScore = candidate.score ?? Number.POSITIVE_INFINITY;
  if (candidateScore !== existingScore) {
    return candidateScore < existingScore;
  }

  return SOURCE_RANK[candidate.source] < SOURCE_RANK[existing.source];
}

function compareVaultItems(a: VaultQuestionItemDto, b: VaultQuestionItemDto): number {
  const assessmentDiff = ASSESSMENT_RANK[a.assessment] - ASSESSMENT_RANK[b.assessment];
  if (assessmentDiff !== 0) return assessmentDiff;

  const sourceDiff = SOURCE_RANK[a.source] - SOURCE_RANK[b.source];
  if (sourceDiff !== 0) return sourceDiff;

  const scoreA = a.score ?? Number.POSITIVE_INFINITY;
  const scoreB = b.score ?? Number.POSITIVE_INFINITY;
  if (scoreA !== scoreB) return scoreA - scoreB;

  return b.createdAt.localeCompare(a.createdAt);
}

function extractSessionItems(
  app: VaultApplicationRecord,
  session: VaultApplicationRecord["interviewSessions"][number],
): VaultQuestionItemDto[] {
  const coachItems: VaultQuestionItemDto[] = [];
  let lastInterviewerMessage: VaultSessionMessageRecord | null = null;

  for (const msg of session.messages) {
    if (msg.role === "INTERVIEWER") {
      lastInterviewerMessage = msg;
      continue;
    }
    if (msg.role !== "CANDIDATE" || !msg.feedbackJson || !lastInterviewerMessage) {
      continue;
    }

    const parsedFeedback = interviewTurnFeedbackSchema.safeParse(msg.feedbackJson);
    if (!parsedFeedback.success) {
      continue;
    }

    const scaledScore = Math.min(100, Math.max(0, parsedFeedback.data.scoreOutOf10 * 10));
    coachItems.push({
      id: `${session.id}:${msg.sequenceNo}`,
      jobApplicationId: app.id,
      companyName: app.companyName,
      jobTitle: app.jobTitle,
      roundType: session.roundType,
      stageOrder: lastInterviewerMessage.stageOrder,
      source: "MOCK_COACH",
      question: lastInterviewerMessage.content,
      candidateAnswer: msg.content,
      score: scaledScore,
      assessment: classifyVaultScore(scaledScore),
      strengths: parsedFeedback.data.strengths,
      critique: parsedFeedback.data.blindSpots.join(" "),
      redFlags: parsedFeedback.data.blindSpots,
      missingPoints: [],
      goldenAnswer: parsedFeedback.data.optimalAnswer,
      createdAt: session.updatedAt.toISOString(),
    });
  }

  // Per-session deduplication (G3): if Coach Mode feedback exists, skip scorecard evidence.
  if (coachItems.length > 0) {
    return coachItems;
  }

  if (session.scorecard?.status !== "COMPLETED" || !session.scorecard.payload) {
    return [];
  }

  const parsedScorecard = interviewScorecardSchema.safeParse(session.scorecard.payload);
  if (!parsedScorecard.success) {
    return [];
  }

  return parsedScorecard.data.evidence.map((ev, index) => ({
    id: `${session.id}:${index}`,
    jobApplicationId: app.id,
    companyName: app.companyName,
    jobTitle: app.jobTitle,
    roundType: session.roundType,
    source: "MOCK_SCORECARD",
    question: ev.questionExcerpt,
    candidateAnswer: ev.candidateExcerpt,
    score: typeof ev.scoreOutOf10 === "number" ? ev.scoreOutOf10 * 10 : null,
    assessment: ev.assessment,
    strengths: ev.strengths ?? [],
    critique: ev.feedback,
    redFlags: ev.blindSpots ?? [],
    missingPoints: [],
    goldenAnswer: ev.suggestedAnswer ?? null,
    createdAt: session.updatedAt.toISOString(),
  }));
}

export interface BuildInterviewVaultParams {
  scope: VaultScope;
  selectedApplicationIds: string[];
  availableApplications: VaultApplicationOptionDto[];
  applications: readonly VaultApplicationRecord[];
}

/**
 * Pure aggregator transforming selected JobApplication records (with Debrief items
 * and Mock Interview sessions/scorecards) into a prioritized InterviewVaultDto.
 */
export function buildInterviewVault(params: BuildInterviewVaultParams): InterviewVaultDto {
  const { scope, selectedApplicationIds, availableApplications, applications } = params;
  const dedupedByQuestion = new Map<string, VaultQuestionItemDto>();
  const unkeyedItems: VaultQuestionItemDto[] = [];

  const registerItem = (item: VaultQuestionItemDto): void => {
    const key = normalizeQuestionKey(item.question);
    if (!key) {
      unkeyedItems.push(item);
      return;
    }
    const existing = dedupedByQuestion.get(key);
    if (!existing || shouldReplaceDuplicate(existing, item)) {
      dedupedByQuestion.set(key, item);
    }
  };

  const jdKeywordLists: string[][] = [];
  const missingKeywordLists: string[][] = [];
  const cvTexts: string[] = [];

  for (const app of applications) {
    if (app.scanResult) {
      jdKeywordLists.push(parseStringArray(app.scanResult.jdKeywords));
      missingKeywordLists.push(parseStringArray(app.scanResult.missingKeywords));
    }
    const cvSource = app.cvTextSnapshot.trim() || app.scannedCvText.trim();
    if (cvSource) {
      cvTexts.push(cvSource);
    }

    for (const debrief of app.debriefs) {
      for (const item of debrief.items) {
        if (typeof item.score !== "number") {
          continue;
        }
        registerItem({
          id: item.id,
          jobApplicationId: app.id,
          companyName: app.companyName,
          jobTitle: app.jobTitle,
          roundType: debrief.roundType,
          source: "DEBRIEF",
          question: item.question,
          candidateAnswer: item.candidateAnswer,
          score: item.score,
          assessment: classifyVaultScore(item.score),
          critique: item.critique ?? "",
          redFlags: parseStringArray(item.redFlagsJson),
          missingPoints: parseStringArray(item.missingPointsJson),
          goldenAnswer: item.goldenAnswer,
          createdAt: item.createdAt.toISOString(),
        });
      }
    }

    for (const session of app.interviewSessions) {
      const sessionItems = extractSessionItems(app, session);
      for (const item of sessionItems) {
        registerItem(item);
      }
    }
  }

  const allItems = [...dedupedByQuestion.values(), ...unkeyedItems];
  const filteredItems =
    scope === "weak"
      ? allItems.filter((item) => item.assessment !== "STRONG")
      : allItems;

  const sortedItems = filteredItems.sort(compareVaultItems);

  let debriefItems = 0;
  let mockCoachItems = 0;
  let mockScorecardItems = 0;
  let criticalCount = 0;
  let weakCount = 0;

  for (const item of sortedItems) {
    if (item.source === "DEBRIEF") debriefItems += 1;
    else if (item.source === "MOCK_COACH") mockCoachItems += 1;
    else mockScorecardItems += 1;

    if (item.assessment === "CRITICAL") criticalCount += 1;
    else if (item.assessment === "WEAK") weakCount += 1;
  }

  const missingKeywords = aggregateKeywords(missingKeywordLists, VAULT_MAX_KEYWORDS);
  const missingKeySet = new Set(missingKeywords.map((kw) => normalizeForSearch(kw)));
  const jdKeywords = aggregateKeywords(jdKeywordLists, VAULT_MAX_KEYWORDS * 2)
    .filter((kw) => !missingKeySet.has(normalizeForSearch(kw)))
    .slice(0, VAULT_MAX_KEYWORDS);

  return {
    scope,
    labelLanguage: resolveVaultLabelLanguage(applications.map((app) => app.language)),
    selectedApplicationIds,
    availableApplications,
    jdKeywords,
    missingKeywords,
    cvMetricHighlights: extractCvMetricHighlights(cvTexts, VAULT_MAX_CV_METRICS),
    items: sortedItems,
    stats: {
      totalItems: sortedItems.length,
      debriefItems,
      mockCoachItems,
      mockScorecardItems,
      criticalCount,
      weakCount,
    },
  };
}
