import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  QUESTION_DIFFICULTIES,
  QUESTION_LEVELS,
  QUESTION_TAXONOMY,
  validateTaxonomyPath,
} from "@career-os/shared";

interface SeedQuestionRecord {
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

const SEED_JSON_PATH = path.resolve(
  import.meta.dirname,
  "../../../prisma/data/question-bank-seed.json",
);

describe("AI-generated question-bank-seed.json integrity", () => {
  it("contains 400 valid bilingual questions (40 per industry group, 8 per level)", () => {
    const raw = readFileSync(SEED_JSON_PATH, "utf8");
    const items = JSON.parse(raw) as SeedQuestionRecord[];

    expect(Array.isArray(items)).toBe(true);
    expect(items).toHaveLength(QUESTION_TAXONOMY.length * 40);

    const seenSlugs = new Set<string>();
    const groupCounts = new Map<string, number>();
    const groupLevelCounts = new Map<string, number>();

    for (const item of items) {
      expect(item.slug.length).toBeGreaterThan(5);
      expect(seenSlugs.has(item.slug)).toBe(false);
      seenSlugs.add(item.slug);

      expect(QUESTION_LEVELS).toContain(item.level);
      expect(QUESTION_DIFFICULTIES).toContain(item.difficulty);
      expect(
        validateTaxonomyPath(item.industryGroup, item.discipline, item.role),
      ).toBe(true);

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

      groupCounts.set(
        item.industryGroup,
        (groupCounts.get(item.industryGroup) ?? 0) + 1,
      );
      const key = `${item.industryGroup}:${item.level}`;
      groupLevelCounts.set(key, (groupLevelCounts.get(key) ?? 0) + 1);
    }

    for (const group of QUESTION_TAXONOMY) {
      expect(groupCounts.get(group.code)).toBe(40);
      for (const level of QUESTION_LEVELS) {
        expect(groupLevelCounts.get(`${group.code}:${level}`)).toBe(8);
      }
    }
  });
});
