import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  QUESTION_DIFFICULTIES,
  QUESTION_LEVELS,
  QUESTION_TAXONOMY,
  validateTaxonomyPath,
} from "@career-os/shared";

interface SpecialistSeedRecord {
  slug: string;
  questionTextVi: string;
  questionTextEn: string;
  level: (typeof QUESTION_LEVELS)[number];
  difficulty: (typeof QUESTION_DIFFICULTIES)[number];
  industryGroup: string;
  discipline: string;
  role: string;
  tags: string[];
  practiceCount: number;
}

interface RoundGeneralSeedRecord {
  slug: string;
  roundType: "HR_SCREENING" | "CEO_EXECUTIVE" | "OFFER_NEGOTIATION";
  questionTextVi: string;
  questionTextEn: string;
  level: (typeof QUESTION_LEVELS)[number];
  difficulty: (typeof QUESTION_DIFFICULTIES)[number];
  tags: string[];
  practiceCount: number;
}

const DATA_DIR = path.resolve(import.meta.dirname, "../../../prisma/data");

function assertBaseRecord(
  item: {
    slug: string;
    questionTextVi: string;
    questionTextEn: string;
    level: string;
    difficulty: string;
    tags: string[];
    practiceCount: number;
  },
  seenSlugs: Set<string>,
): void {
  expect(item.slug.length).toBeGreaterThan(5);
  expect(seenSlugs.has(item.slug)).toBe(false);
  seenSlugs.add(item.slug);

  expect(QUESTION_LEVELS).toContain(item.level);
  expect(QUESTION_DIFFICULTIES).toContain(item.difficulty);

  const vi = item.questionTextVi.trim();
  const en = item.questionTextEn.trim();
  expect(vi.length).toBeGreaterThanOrEqual(10);
  expect(vi.length).toBeLessThanOrEqual(1000);
  expect(en.length).toBeGreaterThanOrEqual(10);
  expect(en.length).toBeLessThanOrEqual(1000);
  expect(vi).not.toBe(en);

  expect(Array.isArray(item.tags)).toBe(true);
  expect(item.tags.length).toBeGreaterThanOrEqual(1);
  expect(item.tags.length).toBeLessThanOrEqual(5);
  for (const tag of item.tags) {
    expect(typeof tag).toBe("string");
    expect(tag.trim().length).toBeGreaterThan(0);
  }
  expect(Number.isInteger(item.practiceCount)).toBe(true);
  expect(item.practiceCount).toBeGreaterThanOrEqual(0);
}

describe("AI-generated question bank seed integrity", () => {
  it("validates 400 group seeds + 75 round general seeds + 810 role Round 2 seeds with unique slugs", () => {
    const seenSlugs = new Set<string>();

    // 1. 400 group-level Round 2 seeds (10 groups x 40, 8 per level)
    const groupItems = JSON.parse(
      readFileSync(path.join(DATA_DIR, "question-bank-seed.json"), "utf8"),
    ) as SpecialistSeedRecord[];
    expect(groupItems).toHaveLength(QUESTION_TAXONOMY.length * 40);

    const groupCounts = new Map<string, number>();
    const groupLevelCounts = new Map<string, number>();
    for (const item of groupItems) {
      assertBaseRecord(item, seenSlugs);
      expect(
        validateTaxonomyPath(item.industryGroup, item.discipline, item.role),
      ).toBe(true);
      groupCounts.set(item.industryGroup, (groupCounts.get(item.industryGroup) ?? 0) + 1);
      const key = `${item.industryGroup}:${item.level}`;
      groupLevelCounts.set(key, (groupLevelCounts.get(key) ?? 0) + 1);
    }
    for (const group of QUESTION_TAXONOMY) {
      expect(groupCounts.get(group.code)).toBe(40);
      for (const level of QUESTION_LEVELS) {
        expect(groupLevelCounts.get(`${group.code}:${level}`)).toBe(8);
      }
    }

    // 2. 75 general Round 1/3/4 seeds (3 rounds x 25, 5 per level)
    const roundItems = JSON.parse(
      readFileSync(path.join(DATA_DIR, "question-bank-round-general-seed.json"), "utf8"),
    ) as RoundGeneralSeedRecord[];
    expect(roundItems).toHaveLength(75);

    const roundLevelCounts = new Map<string, number>();
    for (const item of roundItems) {
      assertBaseRecord(item, seenSlugs);
      expect(["HR_SCREENING", "CEO_EXECUTIVE", "OFFER_NEGOTIATION"]).toContain(
        item.roundType,
      );
      const key = `${item.roundType}:${item.level}`;
      roundLevelCounts.set(key, (roundLevelCounts.get(key) ?? 0) + 1);
    }
    for (const rt of ["HR_SCREENING", "CEO_EXECUTIVE", "OFFER_NEGOTIATION"] as const) {
      for (const level of QUESTION_LEVELS) {
        expect(roundLevelCounts.get(`${rt}:${level}`)).toBe(5);
      }
    }

    // 3. 810 role-level Round 2 seeds (81 roles x 10, 2 per level)
    const roleItems = JSON.parse(
      readFileSync(path.join(DATA_DIR, "question-bank-role-seed.json"), "utf8"),
    ) as SpecialistSeedRecord[];

    const allRoles = QUESTION_TAXONOMY.flatMap((g) =>
      g.disciplines.flatMap((d) =>
        d.roles.map((r) => ({ group: g.code, disc: d.code, role: r.code })),
      ),
    );
    expect(roleItems).toHaveLength(allRoles.length * 10);

    const roleLevelCounts = new Map<string, number>();
    for (const item of roleItems) {
      assertBaseRecord(item, seenSlugs);
      expect(
        validateTaxonomyPath(item.industryGroup, item.discipline, item.role),
      ).toBe(true);
      const key = `${item.industryGroup}:${item.role}:${item.level}`;
      roleLevelCounts.set(key, (roleLevelCounts.get(key) ?? 0) + 1);
    }
    for (const r of allRoles) {
      for (const level of QUESTION_LEVELS) {
        expect(roleLevelCounts.get(`${r.group}:${r.role}:${level}`)).toBe(2);
      }
    }
  });
});
