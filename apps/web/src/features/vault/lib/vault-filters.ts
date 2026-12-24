import type {
  InterviewRoundType,
  VaultApplicationOptionDto,
  VaultAssessment,
  VaultQuestionItemDto,
  VaultScope,
  VaultSource,
} from "@career-os/shared";

export type VaultSourceFilter = "ALL" | "DEBRIEF" | "MOCK";
export type VaultRoundFilter = "ALL" | InterviewRoundType;

export interface VaultClientFilters {
  source: VaultSourceFilter;
  round: VaultRoundFilter;
}

const ROUND_ORDER: Record<InterviewRoundType, number> = {
  HR_SCREENING: 0,
  SPECIALIST_TECHNICAL: 1,
  CEO_EXECUTIVE: 2,
  OFFER_NEGOTIATION: 3,
};

const ASSESSMENT_ORDER: Record<VaultAssessment, number> = {
  CRITICAL: 0,
  WEAK: 1,
  ADEQUATE: 2,
  STRONG: 3,
};

const SOURCE_ORDER: Record<VaultSource, number> = {
  DEBRIEF: 0,
  MOCK_COACH: 1,
  MOCK_SCORECARD: 2,
};

/**
 * Sorts Vault items by Interview Round (R1 -> R4), then score ascending (null last),
 * breaking ties by assessment severity, source priority, and recency.
 */
export function sortVaultItems(
  items: readonly VaultQuestionItemDto[],
): VaultQuestionItemDto[] {
  return [...items].sort((a, b) => {
    const roundDiff = ROUND_ORDER[a.roundType] - ROUND_ORDER[b.roundType];
    if (roundDiff !== 0) return roundDiff;

    const scoreA = a.score ?? Number.POSITIVE_INFINITY;
    const scoreB = b.score ?? Number.POSITIVE_INFINITY;
    if (scoreA !== scoreB) return scoreA - scoreB;

    const assessmentDiff = ASSESSMENT_ORDER[a.assessment] - ASSESSMENT_ORDER[b.assessment];
    if (assessmentDiff !== 0) return assessmentDiff;

    const sourceDiff = SOURCE_ORDER[a.source] - SOURCE_ORDER[b.source];
    if (sourceDiff !== 0) return sourceDiff;

    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function filterVaultItems(
  items: readonly VaultQuestionItemDto[],
  filters: VaultClientFilters,
): VaultQuestionItemDto[] {
  const filtered = items.filter((item) => {
    if (filters.source === "DEBRIEF" && item.source !== "DEBRIEF") {
      return false;
    }
    if (
      filters.source === "MOCK" &&
      item.source !== "MOCK_COACH" &&
      item.source !== "MOCK_SCORECARD"
    ) {
      return false;
    }
    if (filters.round !== "ALL" && item.roundType !== filters.round) {
      return false;
    }
    return true;
  });

  return sortVaultItems(filtered);
}

export function toggleSelection(
  current: readonly string[],
  id: string,
): string[] {
  if (current.includes(id)) {
    return current.filter((item) => item !== id);
  }
  return [...current, id];
}

export type VaultTaxonomyLevel = "role" | "discipline" | "group";

export function pickSameTaxonomy(
  applications: readonly VaultApplicationOptionDto[],
  level: VaultTaxonomyLevel,
  code: string,
): string[] {
  return applications
    .filter((app) => {
      if (level === "role") return app.role === code;
      if (level === "discipline") return app.discipline === code;
      return app.industryGroup === code;
    })
    .map((app) => app.id);
}

export function buildVaultHref(
  applicationIds: readonly string[],
  scope: VaultScope,
): string {
  const params = new URLSearchParams();
  if (applicationIds.length > 0) {
    params.set("applicationIds", applicationIds.join(","));
  }
  params.set("scope", scope);
  return `/vault?${params.toString()}`;
}

export const VAULT_ROUND_LABELS: Record<InterviewRoundType, string> = {
  HR_SCREENING: "R1: HR Screening",
  SPECIALIST_TECHNICAL: "R2: Specialist Panel",
  CEO_EXECUTIVE: "R3: CEO / Executive",
  OFFER_NEGOTIATION: "R4: Deal Offer",
};

export const VAULT_SOURCE_LABELS = {
  DEBRIEF: "Debrief",
  MOCK_COACH: "Mock Coach",
  MOCK_SCORECARD: "Mock Scorecard",
} as const;
