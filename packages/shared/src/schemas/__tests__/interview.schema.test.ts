import { describe, expect, it } from "vitest";
import { INDUSTRIES } from "../../constants/industries";
import {
  getStageTurnLimits,
  INDUSTRY_INTERVIEW_ADAPTERS,
  INTERVIEW_FEEDBACK_MODES,
  INTERVIEW_ROUND_TYPES,
  MAX_FOLLOW_UPS_PER_STAGE,
  MAX_MAIN_QUESTIONS_PER_STAGE,
  ROUND_STAGE_BLUEPRINTS
} from "../../constants/interview";
import {
  createInterviewSchema,
  interviewHintSchema,
  interviewScorecardSchema,
  interviewTurnFeedbackSchema,
  respondInterviewSchema,
  updateInterviewStageLimitsSchema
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

    expect(getStageTurnLimits("SPECIALIST_TECHNICAL", 1)).toEqual({
      maxMainQuestions: 1,
      maxFollowUps: 2
    });
    expect(getStageTurnLimits("SPECIALIST_TECHNICAL", 2)).toEqual({
      maxMainQuestions: 3,
      maxFollowUps: 3
    });
    expect(getStageTurnLimits("HR_SCREENING", 1)).toEqual({
      maxMainQuestions: 1,
      maxFollowUps: 2
    });
    expect(getStageTurnLimits("CEO_EXECUTIVE", 1)).toEqual({
      maxMainQuestions: 1,
      maxFollowUps: 2
    });
    expect(getStageTurnLimits("OFFER_NEGOTIATION", 1)).toEqual({
      maxMainQuestions: 1,
      maxFollowUps: 2
    });
    expect(
      getStageTurnLimits("SPECIALIST_TECHNICAL", 1, {
        "1": { maxMainQuestions: 2, maxFollowUps: 0 },
        "2": { maxMainQuestions: 4, maxFollowUps: 1 }
      })
    ).toEqual({
      maxMainQuestions: 2,
      maxFollowUps: 0
    });
    expect(
      getStageTurnLimits("SPECIALIST_TECHNICAL", 2, {
        "1": { maxMainQuestions: 2, maxFollowUps: 0 },
        "2": { maxMainQuestions: 4, maxFollowUps: 1 }
      })
    ).toEqual({
      maxMainQuestions: 4,
      maxFollowUps: 1
    });
    expect(
      getStageTurnLimits("SPECIALIST_TECHNICAL", 3, {
        "1": { maxMainQuestions: 2, maxFollowUps: 0 },
        "2": { maxMainQuestions: 4, maxFollowUps: 1 }
      })
    ).toEqual({
      maxMainQuestions: 3,
      maxFollowUps: 3
    });
    expect(
      getStageTurnLimits("HR_SCREENING", 1, {
        "1": { maxMainQuestions: 99, maxFollowUps: -1 }
      })
    ).toEqual({
      maxMainQuestions: 1,
      maxFollowUps: 2
    });
  });

  it("provides domain interview adapters for every supported industry", () => {
    for (const industry of INDUSTRIES) {
      const adapter = INDUSTRY_INTERVIEW_ADAPTERS[industry];
      expect(adapter).toBeDefined();
      expect(adapter.specialistPersonaEn.length).toBeGreaterThan(3);
      expect(adapter.practicalCaseFocusVi.length).toBeGreaterThan(10);
    }
  });

  it("validates createInterviewSchema with optional salaryContext and feedbackMode", () => {
    expect(INTERVIEW_FEEDBACK_MODES).toEqual(["END_OF_SESSION", "AFTER_EACH_TURN"]);

    const defaultFeedbackParsed = createInterviewSchema.parse({
      jobApplicationId: "app_123",
      roundType: "HR_SCREENING"
    });
    expect(defaultFeedbackParsed.feedbackMode).toBe("END_OF_SESSION");

    const parsed = createInterviewSchema.parse({
      jobApplicationId: "app_123",
      roundType: "OFFER_NEGOTIATION",
      language: "VI",
      feedbackMode: "AFTER_EACH_TURN",
      stageTurnLimits: {
        "1": { maxMainQuestions: 2, maxFollowUps: 0 },
        "3": { maxMainQuestions: 4, maxFollowUps: 3 }
      },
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
    expect(parsed.feedbackMode).toBe("AFTER_EACH_TURN");
    expect(parsed.stageTurnLimits).toEqual({
      "1": { maxMainQuestions: 2, maxFollowUps: 0 },
      "3": { maxMainQuestions: 4, maxFollowUps: 3 }
    });

    expect(() =>
      createInterviewSchema.parse({
        jobApplicationId: "app_123",
        roundType: "HR_SCREENING",
        stageTurnLimits: {
          "5": { maxMainQuestions: 2 }
        }
      })
    ).toThrow(/Stage 5 does not exist/);

    expect(() =>
      createInterviewSchema.parse({
        jobApplicationId: "app_123",
        roundType: "HR_SCREENING",
        stageTurnLimits: {
          abc: { maxMainQuestions: 2 }
        }
      })
    ).toThrow();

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

  it("validates updateInterviewStageLimitsSchema bounds", () => {
    expect(
      updateInterviewStageLimitsSchema.parse({
        stageOrder: 2,
        maxMainQuestions: 4,
        maxFollowUps: 0
      })
    ).toEqual({
      stageOrder: 2,
      maxMainQuestions: 4,
      maxFollowUps: 0
    });

    expect(() =>
      updateInterviewStageLimitsSchema.parse({
        stageOrder: 1,
        maxMainQuestions: 0,
        maxFollowUps: 2
      })
    ).toThrow();
    expect(() =>
      updateInterviewStageLimitsSchema.parse({
        stageOrder: 1,
        maxMainQuestions: 2,
        maxFollowUps: 7
      })
    ).toThrow();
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
          feedback: "Clear algorithmic reasoning tied to user metrics.",
          suggestedAnswer: "In addition to indexed maps, mention memory footprint benchmarks."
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

    const feedback = interviewTurnFeedbackSchema.parse({
      scoreOutOf10: 8,
      strengths: ["Clear STAR structure and direct individual metrics"],
      blindSpots: ["Did not quantify latency baseline before optimization"],
      optimalAnswer: "At Samsung R&D, I owned the 7,000-node validation tree refactor..."
    });
    expect(feedback.scoreOutOf10).toBe(8);

    expect(() =>
      interviewTurnFeedbackSchema.parse({
        scoreOutOf10: 11,
        strengths: ["Good"],
        blindSpots: ["Missing metric"],
        optimalAnswer: "Sample"
      })
    ).toThrow();
  });
});
