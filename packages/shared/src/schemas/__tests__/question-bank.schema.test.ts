import { describe, expect, it } from "vitest";
import {
  getTaxonomyLabels,
  QUESTION_TAXONOMY,
  resolveBroadIndustryFromTaxonomy,
  resolveDefaultTaxonomyFromIndustry,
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

  it("resolves display labels and supports case-insensitive taxonomy search", () => {
    const labels = getTaxonomyLabels(
      "it",
      "software_engineering",
      "frontend_developer",
    );
    expect(labels.groupLabel).toBe("INFORMATION TECHNOLOGY");
    expect(labels.disciplineLabel).toBe("Software Engineering");
    expect(labels.roleLabel).toBe("Frontend Developer");

    const searchResults = searchTaxonomy("information technology");
    expect(searchResults.some((g) => g.code === "it")).toBe(true);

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

  it("resolves broad IndustryType from taxonomy path", () => {
    expect(resolveBroadIndustryFromTaxonomy("it", "product_management")).toBe("PRODUCT");
    expect(resolveBroadIndustryFromTaxonomy("it", "software_engineering")).toBe("SOFTWARE_ENGINEERING");
    expect(resolveBroadIndustryFromTaxonomy("marketing", "digital_growth")).toBe("MARKETING");
    expect(resolveBroadIndustryFromTaxonomy("sales", "b2b_sales")).toBe("SALES");
    expect(resolveBroadIndustryFromTaxonomy("finance", "fpa_corporate")).toBe("FINANCE");
    expect(resolveBroadIndustryFromTaxonomy("hr", "talent_acquisition")).toBe("HR");
    expect(resolveBroadIndustryFromTaxonomy("logistics", "supply_chain")).toBe("OPERATIONS");
    expect(resolveBroadIndustryFromTaxonomy(null, null)).toBe("OTHER");
    expect(resolveBroadIndustryFromTaxonomy("design", "product_design")).toBe("OTHER");
  });

  it("maps AI-detected IndustryType back to default taxonomy columns", () => {
    expect(resolveDefaultTaxonomyFromIndustry("SOFTWARE_ENGINEERING")).toEqual({
      industryGroup: "it",
      discipline: null,
      role: null,
    });
    expect(resolveDefaultTaxonomyFromIndustry("PRODUCT")).toEqual({
      industryGroup: "it",
      discipline: "product_management",
      role: null,
    });
    expect(resolveDefaultTaxonomyFromIndustry("MARKETING")).toEqual({
      industryGroup: "marketing",
      discipline: null,
      role: null,
    });
    expect(resolveDefaultTaxonomyFromIndustry("OTHER")).toEqual({
      industryGroup: null,
      discipline: null,
      role: null,
    });
  });
});

describe("question-bank schemas", () => {
  it("parses listQuestionsQuerySchema defaults, CSV taxonomy filters, and includeGeneral coercion", () => {
    expect(listQuestionsQuerySchema.parse({})).toEqual({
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
      roundType: "SPECIALIST_TECHNICAL",
      includeGeneral: "1",
      sort: "newest",
      page: "2",
      limit: "50",
    });

    expect(parsed.q).toBe("React");
    expect(parsed.industryGroups).toEqual(["it", "marketing"]);
    expect(parsed.disciplines).toEqual(["software_engineering"]);
    expect(parsed.roles).toEqual(["frontend_developer", "backend_developer"]);
    expect(parsed.roundType).toBe("SPECIALIST_TECHNICAL");
    expect(parsed.includeGeneral).toBe(true);
    expect(parsed.page).toBe(2);
    expect(parsed.limit).toBe(50);
  });

  it("caps limit at 50 and validates bilingual createQuestionSchema + isGeneral refinement", () => {
    expect(listQuestionsQuerySchema.safeParse({ limit: 51 }).success).toBe(false);

    const viOnlyParsed = createQuestionSchema.parse({
      questionTextVi: "Hãy giới thiệu bản thân trong 90 giây?",
      questionTextEn: "   ",
      level: "JUNIOR",
      difficulty: "EASY",
      isGeneral: true,
      industryGroup: "it",
      discipline: "software_engineering",
      role: "frontend_developer",
      tags: ["intro", "intro", "HR"],
    });
    expect(viOnlyParsed.questionTextVi).toBe("Hãy giới thiệu bản thân trong 90 giây?");
    expect(viOnlyParsed.questionTextEn).toBeUndefined();
    expect(viOnlyParsed.roundType).toBe("SPECIALIST_TECHNICAL");
    expect(viOnlyParsed.industryGroup).toBeNull();
    expect(viOnlyParsed.discipline).toBeNull();
    expect(viOnlyParsed.role).toBeNull();
    expect(viOnlyParsed.tags).toEqual(["intro", "HR"]);

    const enOnlyParsed = createQuestionSchema.parse({
      questionTextEn: "How does React Fiber reconciliation work?",
      level: "MID",
      difficulty: "MEDIUM",
      isGeneral: true,
    });
    expect(enOnlyParsed.questionTextVi).toBeUndefined();
    expect(enOnlyParsed.questionTextEn).toBe("How does React Fiber reconciliation work?");

    const bothProvided = createQuestionSchema.parse({
      questionTextVi: "React Fiber hoạt động như thế nào?",
      questionTextEn: "How does React Fiber reconciliation work?",
      roundType: "HR_SCREENING",
      level: "MID",
      difficulty: "MEDIUM",
      isGeneral: true,
    });
    expect(bothProvided.roundType).toBe("HR_SCREENING");
    expect(bothProvided.questionTextVi).toBe("React Fiber hoạt động như thế nào?");
    expect(bothProvided.questionTextEn).toBe("How does React Fiber reconciliation work?");

    const missingBoth = createQuestionSchema.safeParse({
      questionTextVi: "",
      questionTextEn: "  ",
      level: "MID",
      difficulty: "MEDIUM",
      isGeneral: true,
    });
    expect(missingBoth.success).toBe(false);

    const missingGroup = createQuestionSchema.safeParse({
      questionTextEn: "How does React Fiber reconciliation work?",
      level: "MID",
      difficulty: "MEDIUM",
      isGeneral: false,
    });
    expect(missingGroup.success).toBe(false);

    const badPath = createQuestionSchema.safeParse({
      questionTextEn: "How does React Fiber reconciliation work?",
      level: "MID",
      difficulty: "MEDIUM",
      isGeneral: false,
      industryGroup: "sales",
      discipline: "software_engineering",
    });
    expect(badPath.success).toBe(false);
  });

  it("validates practiceQuestionSchema with language default and questionPracticeFeedbackSchema", () => {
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
      language: "VI",
    });
    expect(
      practiceQuestionSchema.parse({
        answerText: "I profile rendering with React DevTools before virtualizing lists.",
        language: "EN",
      }).language,
    ).toBe("EN");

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
      questionTextVi: "Nội dung câu hỏi tiếng Việt đã cập nhật?",
    });
    expect(partial).toEqual({
      questionTextVi: "Nội dung câu hỏi tiếng Việt đã cập nhật?",
    });
    expect("questionTextEn" in partial).toBe(false);
    expect("level" in partial).toBe(false);
    expect("isGeneral" in partial).toBe(false);
    expect("tags" in partial).toBe(false);
  });
});
