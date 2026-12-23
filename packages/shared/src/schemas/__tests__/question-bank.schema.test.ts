import { describe, expect, it } from "vitest";
import {
  getTaxonomyLabels,
  QUESTION_TAXONOMY,
  searchTaxonomy,
  validateTaxonomyPath,
} from "../../constants/question-taxonomy";
import {
  createQuestionSchema,
  listQuestionsQuerySchema,
  practiceQuestionSchema,
  questionPracticeFeedbackSchema,
  updateQuestionSchema,
} from "../question-bank.schema";

describe("question-taxonomy", () => {
  it("contains 10 industry groups with IT Software Engineering roles matching spec", () => {
    expect(QUESTION_TAXONOMY).toHaveLength(10);
    expect(
      validateTaxonomyPath("it", "software_engineering", "frontend_developer"),
    ).toBe(true);
    expect(
      validateTaxonomyPath("it", "software_engineering", "blockchain_engineer"),
    ).toBe(true);
    expect(validateTaxonomyPath("it", "software_engineering", "non_existent")).toBe(
      false,
    );
    expect(validateTaxonomyPath("marketing", "software_engineering")).toBe(false);
  });

  it("resolves display labels and supports Vietnamese accent-insensitive search", () => {
    const labels = getTaxonomyLabels(
      "it",
      "software_engineering",
      "frontend_developer",
    );
    expect(labels.groupLabel).toBe("CÔNG NGHỆ THÔNG TIN");
    expect(labels.disciplineLabel).toBe("Software Engineering");
    expect(labels.roleLabel).toBe("Frontend Developer");

    const noAccentResults = searchTaxonomy("cong nghe thong tin");
    expect(noAccentResults.some((g) => g.code === "it")).toBe(true);

    const roleResults = searchTaxonomy("frontend");
    expect(
      roleResults.some(
        (g) =>
          g.code === "it" &&
          g.disciplines.some(
            (d) =>
              d.code === "software_engineering" &&
              d.roles.some((r) => r.code === "frontend_developer"),
          ),
      ),
    ).toBe(true);
  });
});

describe("question-bank schemas", () => {
  it("parses listQuestionsQuerySchema defaults, CSV taxonomy filters, and includeGeneral coercion", () => {
    expect(listQuestionsQuerySchema.parse({})).toEqual({
      language: "ALL",
      includeGeneral: false,
      sort: "popular",
      page: 1,
      limit: 20,
    });

    const parsed = listQuestionsQuerySchema.parse({
      q: "  React  ",
      industryGroups: "it, it, marketing",
      disciplines: "software_engineering",
      roles: "frontend_developer,backend_developer",
      level: "MID",
      language: "VI",
      includeGeneral: "1",
      sort: "newest",
      page: "2",
      limit: "50",
    });

    expect(parsed.q).toBe("React");
    expect(parsed.industryGroups).toEqual(["it", "marketing"]);
    expect(parsed.disciplines).toEqual(["software_engineering"]);
    expect(parsed.roles).toEqual(["frontend_developer", "backend_developer"]);
    expect(parsed.includeGeneral).toBe(true);
    expect(parsed.page).toBe(2);
    expect(parsed.limit).toBe(50);
  });

  it("caps limit at 50 and validates createQuestionSchema isGeneral refinement", () => {
    expect(listQuestionsQuerySchema.safeParse({ limit: 51 }).success).toBe(false);

    const generalParsed = createQuestionSchema.parse({
      questionText: "Hãy giới thiệu bản thân trong 90 giây?",
      language: "VI",
      level: "JUNIOR",
      difficulty: "EASY",
      isGeneral: true,
      industryGroup: "it",
      discipline: "software_engineering",
      role: "frontend_developer",
      tags: ["intro", "intro", "HR"],
    });
    expect(generalParsed.industryGroup).toBeNull();
    expect(generalParsed.discipline).toBeNull();
    expect(generalParsed.role).toBeNull();
    expect(generalParsed.tags).toEqual(["intro", "HR"]);

    const missingGroup = createQuestionSchema.safeParse({
      questionText: "How does React Fiber reconciliation work?",
      language: "EN",
      level: "MID",
      difficulty: "MEDIUM",
      isGeneral: false,
    });
    expect(missingGroup.success).toBe(false);

    const badPath = createQuestionSchema.safeParse({
      questionText: "How does React Fiber reconciliation work?",
      language: "EN",
      level: "MID",
      difficulty: "MEDIUM",
      isGeneral: false,
      industryGroup: "sales",
      discipline: "software_engineering",
    });
    expect(badPath.success).toBe(false);
  });

  it("validates practiceQuestionSchema and questionPracticeFeedbackSchema", () => {
    expect(
      practiceQuestionSchema.safeParse({ answerText: "too short" }).success,
    ).toBe(false);
    expect(
      practiceQuestionSchema.parse({
        answerText: "I profile rendering with React DevTools before virtualizing lists.",
        jobApplicationId: "  app_123  ",
      }),
    ).toEqual({
      answerText: "I profile rendering with React DevTools before virtualizing lists.",
      jobApplicationId: "app_123",
    });

    expect(
      questionPracticeFeedbackSchema.safeParse({
        scoreOutOf10: 8,
        strengths: ["Clear structure"],
        blindSpots: ["Add concrete metrics"],
        optimalAnswer: "Use STAR with latency before/after numbers.",
        followUpTip: "Explain trade-offs with pagination.",
      }).success,
    ).toBe(true);
  });

  it("supports partial updateQuestionSchema payloads without injecting create defaults and rejects empty updates", () => {
    expect(updateQuestionSchema.safeParse({}).success).toBe(false);

    const partial = updateQuestionSchema.parse({
      questionText: "Updated question text with at least 10 chars?",
    });
    expect(partial).toEqual({
      questionText: "Updated question text with at least 10 chars?",
    });
    expect("level" in partial).toBe(false);
    expect("isGeneral" in partial).toBe(false);
    expect("tags" in partial).toBe(false);
  });
});
