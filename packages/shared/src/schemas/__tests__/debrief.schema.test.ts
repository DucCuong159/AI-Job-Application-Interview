import { describe, expect, it } from "vitest";
import {
  ASSESSED_LEVELS,
  createDebriefSchema,
  DEBRIEF_GOLDEN_ANSWER_MAX_WORDS,
  DEBRIEF_GOLDEN_ANSWER_TARGET_WORDS,
  DEBRIEF_MAX_ITEMS,
  DEBRIEF_MIN_ITEMS,
  DEBRIEF_STATUSES,
  DEBRIEF_WEAK_SCORE_THRESHOLD,
  debriefAiOutputSchema,
  debriefItemAiOutputSchema,
} from "../debrief.schema";

describe("Module 3 debrief schemas", () => {
  it("exports stable constants matching Module 3 specification", () => {
    expect(ASSESSED_LEVELS).toEqual(["JUNIOR", "MID", "SENIOR", "LEAD"]);
    expect(DEBRIEF_STATUSES).toEqual(["PENDING", "PROCESSING", "COMPLETED", "FAILED"]);
    expect(DEBRIEF_MIN_ITEMS).toBe(1);
    expect(DEBRIEF_MAX_ITEMS).toBe(20);
    expect(DEBRIEF_WEAK_SCORE_THRESHOLD).toBe(70);
    expect(DEBRIEF_GOLDEN_ANSWER_TARGET_WORDS).toBe(180);
    expect(DEBRIEF_GOLDEN_ANSWER_MAX_WORDS).toBe(220);
  });

  it("validates createDebriefSchema and strips NUL bytes from text fields", () => {
    const parsed = createDebriefSchema.parse({
      jobApplicationId: "app_123\u0000",
      roundType: "SPECIALIST_TECHNICAL",
      language: "VI",
      interviewDate: "2026-12-22",
      items: [
        {
          question: "  How did you optimize \u0000the tree?  ",
          candidateAnswer: "I used indexed flat maps\u0000 and memoization.",
          interviewerReaction: "  Nodded positively\u0000 ",
        },
      ],
    });

    expect(parsed.jobApplicationId).toBe("app_123");
    expect(parsed.interviewDate).toBe("2026-12-22");
    expect(parsed.items[0]).toEqual({
      question: "How did you optimize the tree?",
      candidateAnswer: "I used indexed flat maps and memoization.",
      interviewerReaction: "Nodded positively",
    });
  });

  it("rejects empty items, more than 20 items, and invalid calendar/ISO dates", () => {
    expect(() =>
      createDebriefSchema.parse({
        jobApplicationId: "app_1",
        roundType: "HR_SCREENING",
        items: [],
      }),
    ).toThrow();

    expect(() =>
      createDebriefSchema.parse({
        jobApplicationId: "app_1",
        roundType: "HR_SCREENING",
        items: Array.from({ length: 21 }, (_, idx) => ({
          question: `Question ${idx + 1}`,
          candidateAnswer: `Answer ${idx + 1}`,
        })),
      }),
    ).toThrow();

    for (const badDate of ["2026-02-30", "2026-13-01", "2026-12-22T10:00:00.000Z", "22/12/2026"]) {
      expect(() =>
        createDebriefSchema.parse({
          jobApplicationId: "app_1",
          roundType: "HR_SCREENING",
          interviewDate: badDate,
          items: [{ question: "Q1", candidateAnswer: "A1" }],
        }),
      ).toThrow();
    }

    expect(
      createDebriefSchema.parse({
        jobApplicationId: "app_1",
        roundType: "HR_SCREENING",
        interviewDate: "",
        items: [{ question: "Q1", candidateAnswer: "A1" }],
      }).interviewDate,
    ).toBeUndefined();
  });

  it("validates debrief AI structured output and enforces goldenAnswer <= 220 words", () => {
    const valid = debriefAiOutputSchema.parse({
      assessedLevel: "MID",
      summary: "Solid frontend architecture foundations with room for stronger metrics.",
      items: [
        {
          orderIndex: 0,
          score: 68,
          assessedLevel: "MID",
          critique: "Good approach but missed concrete baseline numbers.",
          redFlags: ["Did not clarify personal ownership"],
          missingPoints: ["Before/after p95 latency metric"],
          goldenAnswer:
            "At Samsung R&D, I rebuilt the 7,000-node validation tree using flat indexed lookups and memoized selectors, reducing validation time from 10 seconds to under 1 second for 17 engineers.",
        },
      ],
    });
    expect(valid.items[0]?.score).toBe(68);

    const tooLongEn = Array.from({ length: 221 }, () => "word").join(" ");
    expect(() =>
      debriefItemAiOutputSchema.parse({
        orderIndex: 0,
        score: 75,
        assessedLevel: "SENIOR",
        critique: "Clear answer.",
        redFlags: [],
        missingPoints: [],
        goldenAnswer: tooLongEn,
      }),
    ).toThrow(/220/);

    const tooLongVi = Array.from({ length: 221 }, () => "từ").join(" ");
    expect(() =>
      debriefItemAiOutputSchema.parse({
        orderIndex: 0,
        score: 75,
        assessedLevel: "SENIOR",
        critique: "Trả lời rõ ràng.",
        redFlags: [],
        missingPoints: [],
        goldenAnswer: tooLongVi,
      }),
    ).toThrow(/220/);
  });
});
