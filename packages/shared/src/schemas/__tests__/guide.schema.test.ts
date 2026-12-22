import { describe, expect, it } from "vitest";
import {
  GUIDE_SLUG_PATTERN,
  guideContentSchema,
  guideListQuerySchema,
} from "../guide.schema";

describe("guide schemas", () => {
  it("validates a complete guide content payload", () => {
    const parsed = guideContentSchema.safeParse({
      keyConcepts: [
        { title: "Core Web Vitals", explanation: "LCP, INP, and CLS measure UX." },
      ],
      commonQuestions: [
        {
          question: "How do you optimize a slow list?",
          whatInterviewerTests: "Rendering performance intuition.",
          strongAnswerOutline: "Measure first, apply virtualization and memoization.",
          commonPitfall: "Adding useMemo everywhere without profiling.",
        },
      ],
      redFlags: ["Blaming the backend without inspecting network traces."],
      checklist: ["Review project metrics before the call."],
    });

    expect(parsed.success).toBe(true);
  });

  it("rejects incomplete guide content", () => {
    const parsed = guideContentSchema.safeParse({
      keyConcepts: [],
      commonQuestions: [],
      redFlags: [],
      checklist: [],
    });

    expect(parsed.success).toBe(false);
  });

  it("validates guide slug format and query filters", () => {
    expect(GUIDE_SLUG_PATTERN.test("software-engineering-frontend-system-design")).toBe(true);
    expect(GUIDE_SLUG_PATTERN.test("Invalid Slug!")).toBe(false);

    const parsed = guideListQuerySchema.parse({
      industry: "SOFTWARE_ENGINEERING",
      language: "VI",
      q: "  frontend  ",
    });
    expect(parsed).toEqual({
      industry: "SOFTWARE_ENGINEERING",
      language: "VI",
      q: "frontend",
    });
  });
});
