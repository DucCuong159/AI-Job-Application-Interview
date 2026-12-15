import { describe, expect, it } from "vitest";
import { INDUSTRIES } from "../../constants/industries";
import {
  INDUSTRY_INTERVIEW_ADAPTERS,
  INTERVIEW_ROUND_TYPES,
  MAX_FOLLOW_UPS_PER_STAGE,
  MAX_MAIN_QUESTIONS_PER_STAGE,
  ROUND_STAGE_BLUEPRINTS
} from "../../constants/interview";
import {
  createInterviewSchema,
  interviewHintSchema,
  interviewScorecardSchema,
  respondInterviewSchema
} from "../interview.schema";

describe("Module 2 interview blueprints & schemas", () => {
  it("defines 4 rounds with proper stage order and turn limits", () => {
    expect(INTERVIEW_ROUND_TYPES).toEqual([
      "HR_SCREENING",
      "SPECIALIST_TECHNICAL",
      "CEO_EXECUTIVE",
      "OFFER_NEGOTIATION"
    ]);
    expect(MAX_MAIN_QUESTIONS_PER_STAGE).toBe(3);
    expect(MAX_FOLLOW_UPS_PER_STAGE).toBe(3);
    expect(ROUND_STAGE_BLUEPRINTS.SPECIALIST_TECHNICAL).toHaveLength(5);
    expect(ROUND_STAGE_BLUEPRINTS.HR_SCREENING).toHaveLength(4);
    expect(ROUND_STAGE_BLUEPRINTS.CEO_EXECUTIVE).toHaveLength(4);
    expect(ROUND_STAGE_BLUEPRINTS.OFFER_NEGOTIATION).toHaveLength(4);

    for (const round of INTERVIEW_ROUND_TYPES) {
      ROUND_STAGE_BLUEPRINTS[round].forEach((stage, index) => {
        expect(stage.stageOrder).toBe(index + 1);
      });
    }
  });

  it("provides domain interview adapters for every supported industry", () => {
    for (const industry of INDUSTRIES) {
      const adapter = INDUSTRY_INTERVIEW_ADAPTERS[industry];
      expect(adapter).toBeDefined();
      expect(adapter.specialistPersonaEn.length).toBeGreaterThan(3);
      expect(adapter.practicalCaseFocusVi.length).toBeGreaterThan(10);
    }
  });

  it("validates createInterviewSchema with optional salaryContext", () => {
    const parsed = createInterviewSchema.parse({
      jobApplicationId: "app_123",
      roundType: "OFFER_NEGOTIATION",
      language: "VI",
      salaryContext: {
        currency: "VND",
        basis: "GROSS",
        expectedSalary: "45M VND",
        initialOffer: "38M VND",
        noticePeriod: "30 days"
      }
    });

    expect(parsed.salaryContext?.basis).toBe("GROSS");
    expect(parsed.language).toBe("VI");

    expect(() =>
      createInterviewSchema.parse({
        jobApplicationId: "",
        roundType: "HR_SCREENING"
      })
    ).toThrow();
  });

  it("enforces candidate content on answer action while allowing skip/next_stage without content", () => {
    expect(() =>
      respondInterviewSchema.parse({
        action: "answer",
        content: "   "
      })
    ).toThrow(/Candidate answer content is required/);

    expect(() =>
      respondInterviewSchema.parse({
        action: "answer",
        content: "\u0000\u0000  \u0000"
      })
    ).toThrow(/Candidate answer content is required/);

    expect(respondInterviewSchema.parse({ action: "skip" })).toEqual({ action: "skip" });
    expect(respondInterviewSchema.parse({ action: "next_stage" })).toEqual({
      action: "next_stage"
    });
  });

  it("validates hint and scorecard structured outputs", () => {
    const hint = interviewHintSchema.parse({
      outline: ["Context from Samsung R&D", "Action taken on form engine", "Measured <1s impact"],
      sampleAnswer: "At Samsung R&D, I designed a configuration-driven form engine...",
      keyEvidenceFromCv: ["Optimized 7,000-node tree validation from 10s to <1s"]
    });
    expect(hint.outline).toHaveLength(3);

    const scorecard = interviewScorecardSchema.parse({
      overallScore: 84,
      hireVerdict: "HIRE",
      summary: "Strong frontend architecture fundamentals and crisp CV project evidence.",
      dimensions: [
        { key: "jd_fit", label: "JD Fit", score: 86, summary: "Direct React/TS depth." },
        { key: "depth", label: "Technical Depth", score: 85, summary: "Clear rendering optimization." },
        { key: "communication", label: "Communication", score: 80, summary: "Concise STAR answers." }
      ],
      strengths: ["Strong ownership across dev/staging/prod"],
      gaps: ["Deepen rollback automation specifics"],
      evidence: [
        {
          questionExcerpt: "How did you cut validation from 10s to <1s?",
          candidateExcerpt: "I replaced recursive tree walks with flat indexed maps.",
          assessment: "STRONG",
          feedback: "Clear algorithmic reasoning tied to user metrics."
        }
      ],
      actionPlan: [
        {
          priority: "MEDIUM",
          topic: "Release Rollback",
          action: "Prepare a concrete example of canary or feature-flag rollback."
        }
      ],
      negotiationInsights: ["Anchor on measurable delivery ROI so HR can champion the 45M Gross request."]
    });
    expect(scorecard.overallScore).toBe(84);
  });
});
