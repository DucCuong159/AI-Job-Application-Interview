import { describe, expect, it } from "vitest";
import type { VaultApplicationOptionDto, VaultQuestionItemDto } from "@career-os/shared";
import {
  buildVaultHref,
  filterVaultItems,
  pickSameTaxonomy,
  toggleSelection,
} from "../vault-filters";

const sampleItems: VaultQuestionItemDto[] = [
  {
    id: "d1",
    jobApplicationId: "app_1",
    companyName: "Viettel IDC",
    jobTitle: "Frontend Engineer",
    roundType: "HR_SCREENING",
    source: "DEBRIEF",
    question: "Q1",
    candidateAnswer: "A1",
    score: 45,
    assessment: "CRITICAL",
    critique: "C1",
    redFlags: [],
    missingPoints: [],
    goldenAnswer: "G1",
    createdAt: "2026-12-20T00:00:00.000Z",
  },
  {
    id: "mc1",
    jobApplicationId: "app_1",
    companyName: "Viettel IDC",
    jobTitle: "Frontend Engineer",
    roundType: "SPECIALIST_TECHNICAL",
    stageOrder: 2,
    source: "MOCK_COACH",
    question: "Q2",
    candidateAnswer: "A2",
    score: 60,
    assessment: "WEAK",
    critique: "C2",
    redFlags: [],
    missingPoints: [],
    goldenAnswer: "G2",
    createdAt: "2026-12-21T00:00:00.000Z",
  },
  {
    id: "ms1",
    jobApplicationId: "app_2",
    companyName: "FinFlow",
    jobTitle: "Frontend Engineer",
    roundType: "CEO_EXECUTIVE",
    source: "MOCK_SCORECARD",
    question: "Q3",
    candidateAnswer: "A3",
    score: null,
    assessment: "ADEQUATE",
    critique: "C3",
    redFlags: [],
    missingPoints: [],
    goldenAnswer: null,
    createdAt: "2026-12-21T00:00:00.000Z",
  },
];

const sampleApps: VaultApplicationOptionDto[] = [
  {
    id: "app_1",
    companyName: "Viettel IDC",
    jobTitle: "FE",
    industryGroup: "it",
    discipline: "software_engineering",
    role: "frontend_developer",
    language: "VI",
    matchScore: 77,
    debriefCount: 1,
    mockCount: 2,
  },
  {
    id: "app_2",
    companyName: "FinFlow",
    jobTitle: "Senior BE",
    industryGroup: "it",
    discipline: "software_engineering",
    role: "backend_developer",
    language: "EN",
    matchScore: 82,
    debriefCount: 0,
    mockCount: 1,
  },
  {
    id: "app_3",
    companyName: "GrowthLab",
    jobTitle: "Marketing Lead",
    industryGroup: "marketing",
    discipline: "digital_growth",
    role: "growth_marketer",
    language: "EN",
    matchScore: 75,
    debriefCount: 0,
    mockCount: 0,
  },
];

describe("vault-filters", () => {
  it("filters by source group (ALL, DEBRIEF, MOCK) and round", () => {
    expect(filterVaultItems(sampleItems, { source: "ALL", round: "ALL" })).toHaveLength(3);
    expect(filterVaultItems(sampleItems, { source: "DEBRIEF", round: "ALL" }).map((i) => i.id)).toEqual(["d1"]);
    expect(filterVaultItems(sampleItems, { source: "MOCK", round: "ALL" }).map((i) => i.id)).toEqual(["mc1", "ms1"]);
    expect(filterVaultItems(sampleItems, { source: "ALL", round: "SPECIALIST_TECHNICAL" }).map((i) => i.id)).toEqual(["mc1"]);
  });

  it("sorts items by round order (R1 -> R4), then score ascending with null last", () => {
    const unsorted: VaultQuestionItemDto[] = [
      { ...sampleItems[2]!, id: "r3_null", roundType: "CEO_EXECUTIVE", score: null, assessment: "ADEQUATE" },
      { ...sampleItems[1]!, id: "r2_60", roundType: "SPECIALIST_TECHNICAL", score: 60 },
      { ...sampleItems[0]!, id: "r2_40", roundType: "SPECIALIST_TECHNICAL", score: 40 },
      { ...sampleItems[0]!, id: "r1_55", roundType: "HR_SCREENING", score: 55 },
      { ...sampleItems[0]!, id: "r1_30", roundType: "HR_SCREENING", score: 30 },
      { ...sampleItems[0]!, id: "r4_50", roundType: "OFFER_NEGOTIATION", score: 50 },
      { ...sampleItems[1]!, id: "r2_null", roundType: "SPECIALIST_TECHNICAL", score: null, assessment: "WEAK" },
    ];

    expect(
      filterVaultItems(unsorted, { source: "ALL", round: "ALL" }).map((i) => i.id),
    ).toEqual(["r1_30", "r1_55", "r2_40", "r2_60", "r2_null", "r3_null", "r4_50"]);
  });

  it("toggles selection immutably", () => {
    expect(toggleSelection(["a", "b"], "b")).toEqual(["a"]);
    expect(toggleSelection(["a"], "c")).toEqual(["a", "c"]);
  });

  it("picks applications sharing a role, discipline, or industry group", () => {
    expect(pickSameTaxonomy(sampleApps, "role", "frontend_developer")).toEqual(["app_1"]);
    expect(pickSameTaxonomy(sampleApps, "discipline", "software_engineering")).toEqual(["app_1", "app_2"]);
    expect(pickSameTaxonomy(sampleApps, "group", "marketing")).toEqual(["app_3"]);
  });

  it("builds deterministic /vault URLs", () => {
    expect(buildVaultHref(["app_1", "app_2"], "weak")).toBe(
      "/vault?applicationIds=app_1%2Capp_2&scope=weak",
    );
    expect(buildVaultHref([], "all")).toBe("/vault?scope=all");
  });
});
