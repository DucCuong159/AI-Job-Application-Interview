import type {
  IndustryType,
  InterviewRoundType,
  VaultApplicationOptionDto,
  VaultQuestionItemDto,
  VaultScope,
} from "@career-os/shared";

export type VaultSourceFilter = "ALL" | "DEBRIEF" | "MOCK";
export type VaultRoundFilter = "ALL" | InterviewRoundType;

export interface VaultClientFilters {
  source: VaultSourceFilter;
  round: VaultRoundFilter;
}

export function filterVaultItems(
  items: readonly VaultQuestionItemDto[],
  filters: VaultClientFilters,
): VaultQuestionItemDto[] {
  return items.filter((item) => {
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

export function pickSameIndustry(
  applications: readonly VaultApplicationOptionDto[],
  industry: IndustryType,
): string[] {
  return applications
    .filter((app) => app.industry === industry)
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
