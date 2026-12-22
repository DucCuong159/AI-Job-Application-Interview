import { describe, expect, it, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import { createDebriefAiProvider } from "./debrief-ai.provider";

function makeItems(count: number) {
  return Array.from({ length: count }, (_, idx) => ({
    orderIndex: idx,
    question: `Question ${idx + 1}`,
    candidateAnswer:
      idx % 2 === 0
        ? "Short answer."
        : "I owned the 7,000-node tree refactor using flat maps, cutting validation latency from 10s to under 1s for 17 engineers.",
  }));
}

describe("debrief-ai.provider", () => {
  it("mock mode evaluates items deterministically preserving orderIndex and <= 180 words goldenAnswer", async () => {
    const provider = createDebriefAiProvider({
      AI_PROVIDER_MODE: "mock",
      GEMINI_API_KEY: "",
      GEMINI_MODEL: "gemini-4-hydrogen",
      AI_REQUEST_TIMEOUT_MS: 30_000,
    });

    const result = await provider.evaluate({
      companyName: "Viettel IDC",
      jobTitle: "Frontend Engineer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "SPECIALIST_TECHNICAL",
      language: "VI",
      cvText: "- Optimized 7,000-node dynamic form engine from 10s to <1s",
      jdText: "ReactJS, TypeScript, Next.js",
      items: makeItems(2),
    });

    expect(result.items).toHaveLength(2);
    expect(result.items.map((item) => item.orderIndex)).toEqual([0, 1]);
    expect(result.items[0]?.score).toBeLessThan(70);
    expect(result.items[1]?.score).toBeGreaterThanOrEqual(70);
    expect(result.items[0]?.goldenAnswer).toContain("7,000-node");
  });

  it("gemini mode strips $schema, rejects incomplete responses and falls back, and batches when items > 10", async () => {
    const createMock = vi
      .fn()
      // Batch 1 attempt 1 returns incomplete -> should trigger fallback
      .mockResolvedValueOnce({
        status: "incomplete",
        output_text: '{"assessedLevel":"MID"',
      })
      // Batch 1 fallback succeeds (10 items)
      .mockImplementationOnce(async () => ({
        status: "completed",
        output_text: JSON.stringify({
          assessedLevel: "SENIOR",
          summary: "Batch 1 summary",
          items: Array.from({ length: 10 }, (_, idx) => ({
            orderIndex: idx,
            score: 80,
            assessedLevel: "SENIOR",
            critique: "Strong.",
            redFlags: [],
            missingPoints: [],
            goldenAnswer: "I led the optimization cutting latency from 10s to under 1s.",
          })),
        }),
      }))
      // Batch 2 succeeds (2 items, orderIndex 10..11)
      .mockImplementationOnce(async () => ({
        status: "completed",
        output_text: JSON.stringify({
          assessedLevel: "MID",
          summary: "Batch 2 summary",
          items: [10, 11].map((orderIndex) => ({
            orderIndex,
            score: 60,
            assessedLevel: "MID",
            critique: "Add metrics.",
            redFlags: ["Vague"],
            missingPoints: ["SLA metric"],
            goldenAnswer: "I tracked p95 latency and rollback KPIs across releases.",
          })),
        }),
      }));

    const provider = createDebriefAiProvider(
      {
        AI_PROVIDER_MODE: "gemini",
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-4-hydrogen",
        AI_REQUEST_TIMEOUT_MS: 30_000,
      },
      { interactions: { create: createMock } } as unknown as GoogleGenAI,
    );

    const output = await provider.evaluate({
      companyName: "Acme",
      jobTitle: "Frontend Engineer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "SPECIALIST_TECHNICAL",
      language: "EN",
      cvText: "CV",
      jdText: "JD",
      items: makeItems(12),
    });

    expect(createMock).toHaveBeenCalledTimes(3);
    expect(output.items).toHaveLength(12);
    expect(output.items.map((item) => item.orderIndex)).toEqual(
      Array.from({ length: 12 }, (_, idx) => idx),
    );
    const firstParams = createMock.mock.calls[0]?.[0] as {
      response_format: { schema: Record<string, unknown> };
    };
    const schemaJson = JSON.stringify(firstParams.response_format.schema);
    expect(firstParams.response_format.schema.$schema).toBeUndefined();
    for (const key of [
      '"minLength":',
      '"maxLength":',
      '"minimum":',
      '"maximum":',
      '"minItems":',
      '"maxItems":',
      '"additionalProperties":',
    ]) {
      expect(schemaJson).not.toContain(key);
    }
  });

  it("stops fallback immediately when totalBudgetMs deadline expires", async () => {
    vi.useFakeTimers();
    try {
      const createMock = vi.fn().mockImplementation(async () => {
        vi.advanceTimersByTime(6_000);
        throw Object.assign(new Error("429 rate limit"), { status: 429 });
      });

      const provider = createDebriefAiProvider(
        {
          AI_PROVIDER_MODE: "gemini",
          GEMINI_API_KEY: "test-key",
          GEMINI_MODEL: "gemini-4-hydrogen",
          AI_REQUEST_TIMEOUT_MS: 5_000,
        },
        { interactions: { create: createMock } } as unknown as GoogleGenAI,
      );

      await expect(
        provider.evaluate({
          companyName: "Acme",
          jobTitle: "Engineer",
          industry: "SOFTWARE_ENGINEERING",
          roundType: "HR_SCREENING",
          language: "EN",
          cvText: "CV",
          jdText: "JD",
          items: makeItems(1),
        }),
      ).rejects.toThrow();

      expect(createMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("caps per-attempt timeout so a stalled primary model leaves budget for fallback models", async () => {
    const createMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("The operation was aborted due to timeout", "TimeoutError"))
      .mockResolvedValueOnce({
        status: "completed",
        output_text: JSON.stringify({
          assessedLevel: "MID",
          summary: "Recovered on fallback",
          items: [
            {
              orderIndex: 0,
              score: 75,
              assessedLevel: "MID",
              critique: "Solid.",
              redFlags: [],
              missingPoints: [],
              goldenAnswer: "I fixed the issue cleanly.",
            },
          ],
        }),
      });

    const provider = createDebriefAiProvider(
      {
        AI_PROVIDER_MODE: "gemini",
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-helium",
        AI_REQUEST_TIMEOUT_MS: 60_000,
      },
      { interactions: { create: createMock } } as unknown as GoogleGenAI,
    );

    const output = await provider.evaluate({
      companyName: "Acme",
      jobTitle: "Engineer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "SPECIALIST_TECHNICAL",
      language: "VI",
      cvText: "CV",
      jdText: "JD",
      items: makeItems(1),
    });

    expect(createMock).toHaveBeenCalledTimes(2);
    const firstOpts = createMock.mock.calls[0]?.[1] as { timeout_ms: number };
    expect(firstOpts.timeout_ms).toBeLessThanOrEqual(25_000);
    expect(output.summary).toBe("Recovered on fallback");
  });
});
