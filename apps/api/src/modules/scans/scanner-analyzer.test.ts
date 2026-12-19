import { describe, expect, it, vi } from "vitest";
import type {
  GoogleGenAIInteraction,
  GoogleGenAIRequestOptions
} from "@google/genai";
import {
  buildModelChain,
  createGeminiAnalyzer,
  type InteractionParams
} from "./gemini-analyzer";
import { createMockAnalyzer } from "./mock-analyzer";
import { createScanAnalyzer, type AiScanOutput } from "./scanner-analyzer";

const SAMPLE_OUTPUT: AiScanOutput = {
  language: "EN",
  industry: "SOFTWARE_ENGINEERING",
  companyName: "Acme Corp",
  jobTitle: "Senior Frontend Engineer",
  jdKeywords: ["TypeScript", "React", "Next.js"],
  xyzSuggestions: [
    {
      original: "Built web apps",
      rewritten:
        "Accomplished [metric] faster page loads as measured by [metric] by migrating to Next.js.",
      reason: "Uses Google XYZ format with [metric] placeholders."
    }
  ],
  summary: "Strong frontend match with TypeScript and Next.js."
};

function makeInteractionResponse(
  output: unknown
): GoogleGenAIInteraction {
  return {
    id: "interaction-test-1",
    status: "completed",
    steps: [],
    output_text: typeof output === "string" ? output : JSON.stringify(output)
  };
}

class FakeStatusError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "GoogleGenAiError";
    this.statusCode = statusCode;
  }
}

describe("mock-analyzer", () => {
  it("detects EN, industry, company/title, keywords, and uses [metric] placeholders", async () => {
    const analyzer = createMockAnalyzer();
    const result = await analyzer.analyze({
      cvText: "- Built scalable React and TypeScript dashboards for enterprise users.",
      jdText: [
        "Company: Acme Corp",
        "Role: Senior Frontend Engineer",
        "Looking for TypeScript, React, Next.js, and API experience."
      ].join("\n")
    });

    expect(result.language).toBe("EN");
    expect(result.industry).toBe("SOFTWARE_ENGINEERING");
    expect(result.companyName).toBe("Acme Corp");
    expect(result.jobTitle).toBe("Senior Frontend Engineer");
    expect(result.jdKeywords.length).toBeGreaterThan(0);
    expect(result.xyzSuggestions[0]?.rewritten).toContain("[metric]");
  });

  it("detects VI and uses [số liệu] placeholders", async () => {
    const analyzer = createMockAnalyzer();
    const result = await analyzer.analyze({
      cvText: "- Phát triển chiến dịch SEO và tối ưu hóa chuyển đổi cho sản phẩm.",
      jdText: "Công ty: TechVN\nVị trí: Marketing Manager\nKinh nghiệm SEO, SEM, ROAS."
    });

    expect(result.language).toBe("VI");
    expect(result.industry).toBe("MARKETING");
    expect(result.companyName).toBe("TechVN");
    expect(result.jobTitle).toBe("Marketing Manager");
    expect(result.xyzSuggestions[0]?.rewritten).toContain("[số liệu]");
  });
});

describe("gemini-analyzer (@google/genai Interactions API)", () => {
  it("builds deduplicated fallback chain starting with primaryModel", () => {
    expect(buildModelChain("gemini-custom")).toEqual([
      "gemini-custom",
      "gemini-4-hydrogen",
      "gemini-helium",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite"
    ]);
    expect(buildModelChain("gemini-4-hydrogen")).toEqual([
      "gemini-4-hydrogen",
      "gemini-helium",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite"
    ]);
  });

  it("calls interactions.create with store: false, response_format, thinking_level: low, and <cv>/<jd> tags", async () => {
    const capturedParams: InteractionParams[] = [];
    const fakeCreate = vi.fn(
      async (params: InteractionParams, options?: GoogleGenAIRequestOptions) => {
        capturedParams.push(params);
        expect(options?.timeout_ms).toBeGreaterThan(0);
        expect(options?.retries).toEqual({ strategy: "none" });
        return makeInteractionResponse(SAMPLE_OUTPUT);
      }
    );

    const analyzer = createGeminiAnalyzer({
      apiKey: "test-key",
      primaryModel: "gemini-4-hydrogen",
      createInteractionFn: fakeCreate
    });

    const result = await analyzer.analyze({
      cvText: "My CV content",
      jdText: "My JD content"
    });

    expect(result).toEqual(SAMPLE_OUTPUT);
    expect(fakeCreate).toHaveBeenCalledTimes(1);

    const params = capturedParams[0]!;
    expect(params.model).toBe("gemini-4-hydrogen");
    expect(params.store).toBe(false);
    expect(params.system_instruction).toContain("<cv>");
    expect(params.input).toContain("<cv>\nMy CV content\n</cv>");
    expect(params.input).toContain("<jd>\nMy JD content\n</jd>");
    expect(params.generation_config).toEqual({
      temperature: 0.2,
      thinking_level: "low"
    });
    expect(params.response_format).toMatchObject({
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: expect.objectContaining({
          language: expect.any(Object),
          industry: expect.any(Object),
          jdKeywords: expect.any(Object),
          xyzSuggestions: expect.any(Object),
          summary: expect.any(Object)
        })
      }
    });
  });

  it("falls back through model chain on 429, 404, and 503 errors without logging CV/JD PII", async () => {
    const calledModels: string[] = [];
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const fakeCreate = vi.fn(async (params: InteractionParams) => {
      calledModels.push(String(params.model));
      if (calledModels.length === 1) {
        throw new FakeStatusError("RESOURCE_EXHAUSTED", 429);
      }
      if (calledModels.length === 2) {
        throw new FakeStatusError("NOT_FOUND", 404);
      }
      if (calledModels.length === 3) {
        throw new FakeStatusError("UNAVAILABLE", 503);
      }
      return makeInteractionResponse(SAMPLE_OUTPUT);
    });

    const analyzer = createGeminiAnalyzer({
      apiKey: "test-key",
      primaryModel: "gemini-custom",
      createInteractionFn: fakeCreate
    });

    try {
      const result = await analyzer.analyze({
        cvText: "Sensitive CV PII john.doe@secret.example",
        jdText: "Sensitive JD secret project"
      });

      expect(result).toEqual(SAMPLE_OUTPUT);
      expect(calledModels).toEqual([
        "gemini-custom",
        "gemini-4-hydrogen",
        "gemini-helium",
        "gemini-3.8-flash"
      ]);
      expect(warnSpy).toHaveBeenCalledTimes(3);
      const loggedPayload = warnSpy.mock.calls.flat().map(String).join(" ");
      expect(loggedPayload).not.toContain("john.doe@secret.example");
      expect(loggedPayload).not.toContain("Sensitive JD");
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("falls back on timeout (APIConnectionTimeoutError, ContinuationTimeoutError, RequestTimeoutError) when >= 5000ms budget remains, and fails fast when budget < 5000ms", async () => {
    const timeoutNames = [
      "APIConnectionTimeoutError",
      "ContinuationTimeoutError",
      "RequestTimeoutError"
    ] as const;

    for (const errorName of timeoutNames) {
      const calledModels: string[] = [];
      const timeoutErr = new Error("Request timed out");
      timeoutErr.name = errorName;

      const fakeCreateFallback = vi.fn(async (params: InteractionParams) => {
        calledModels.push(String(params.model));
        if (calledModels.length === 1) {
          throw timeoutErr;
        }
        return makeInteractionResponse(SAMPLE_OUTPUT);
      });

      const analyzerWithBudget = createGeminiAnalyzer({
        apiKey: "test-key",
        primaryModel: "gemini-4-hydrogen",
        timeoutMs: 30_000,
        createInteractionFn: fakeCreateFallback
      });

      const result = await analyzerWithBudget.analyze({
        cvText: "My CV",
        jdText: "My JD"
      });
      expect(result).toEqual(SAMPLE_OUTPUT);
      expect(calledModels).toEqual(["gemini-4-hydrogen", "gemini-helium"]);
    }

    const lowBudgetCalls: string[] = [];
    const tightErr = new Error("Request timed out");
    tightErr.name = "APIConnectionTimeoutError";
    const fakeCreateTight = vi.fn(async (params: InteractionParams) => {
      lowBudgetCalls.push(String(params.model));
      throw tightErr;
    });

    const analyzerTightBudget = createGeminiAnalyzer({
      apiKey: "test-key",
      primaryModel: "gemini-4-hydrogen",
      timeoutMs: 4_000,
      createInteractionFn: fakeCreateTight
    });

    await expect(
      analyzerTightBudget.analyze({ cvText: "My CV", jdText: "My JD" })
    ).rejects.toThrow("Request timed out");
    expect(lowBudgetCalls).toEqual(["gemini-4-hydrogen"]);
  });

  it("does not fall back when external AbortSignal is aborted", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const controller = new AbortController();
      const fakeCreate = vi.fn(async () => {
        controller.abort();
        const abortErr = new Error("The operation was aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      });

      const analyzer = createGeminiAnalyzer({
        apiKey: "test-key",
        primaryModel: "gemini-4-hydrogen",
        timeoutMs: 30_000,
        createInteractionFn: fakeCreate
      });

      await expect(
        analyzer.analyze({
          cvText: "My CV",
          jdText: "My JD",
          signal: controller.signal
        })
      ).rejects.toThrow("The operation was aborted");
      expect(fakeCreate).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("rethrows fail-fast 400/401/403 errors immediately without falling back", async () => {
    for (const status of [400, 401, 403]) {
      const fakeCreate = vi.fn(async () => {
        throw new FakeStatusError(`HTTP ${status} error`, status);
      });

      const analyzer = createGeminiAnalyzer({
        apiKey: "bad-key",
        createInteractionFn: fakeCreate
      });

      await expect(
        analyzer.analyze({ cvText: "My CV", jdText: "My JD" })
      ).rejects.toThrow(`HTTP ${status} error`);
      expect(fakeCreate).toHaveBeenCalledTimes(1);
    }
  });

  it("fails fast on malformed JSON, missing required fields, or whitespace-only summary and caps arrays", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const badJsonCreate = vi.fn(async () => makeInteractionResponse("{not-json"));
      const analyzerBadJson = createGeminiAnalyzer({
        apiKey: "test-key",
        createInteractionFn: badJsonCreate
      });
      await expect(
        analyzerBadJson.analyze({ cvText: "My CV", jdText: "My JD" })
      ).rejects.toThrow();
      expect(badJsonCreate).toHaveBeenCalledTimes(1);

      const missingFieldCreate = vi.fn(async () =>
        makeInteractionResponse({
          ...SAMPLE_OUTPUT,
          language: "404-unavailable",
          summary: undefined
        })
      );
      const analyzerMissingField = createGeminiAnalyzer({
        apiKey: "test-key",
        createInteractionFn: missingFieldCreate
      });
      await expect(
        analyzerMissingField.analyze({ cvText: "My CV", jdText: "My JD" })
      ).rejects.toThrow();
      expect(missingFieldCreate).toHaveBeenCalledTimes(1);

      const blankSummaryCreate = vi.fn(async () =>
        makeInteractionResponse({
          ...SAMPLE_OUTPUT,
          summary: "   \n\t  "
        })
      );
      const analyzerBlankSummary = createGeminiAnalyzer({
        apiKey: "test-key",
        createInteractionFn: blankSummaryCreate
      });
      await expect(
        analyzerBlankSummary.analyze({ cvText: "My CV", jdText: "My JD" })
      ).rejects.toThrow(/empty summary/i);
      expect(blankSummaryCreate).toHaveBeenCalledTimes(1);

      const oversizedOutput: AiScanOutput = {
        ...SAMPLE_OUTPUT,
        jdKeywords: Array.from({ length: 55 }, (_, i) => `Keyword-${i}`),
        xyzSuggestions: Array.from({ length: 15 }, (_, i) => ({
          original: `Orig ${i}`,
          rewritten: `Rewritten ${i} with [metric]`,
          reason: `Reason ${i}`
        }))
      };
      const oversizedCreate = vi.fn(async () =>
        makeInteractionResponse(oversizedOutput)
      );
      const analyzerOversized = createGeminiAnalyzer({
        apiKey: "test-key",
        createInteractionFn: oversizedCreate
      });
      const parsed = await analyzerOversized.analyze({
        cvText: "My CV",
        jdText: "My JD"
      });
      expect(parsed.jdKeywords).toHaveLength(40);
      expect(parsed.xyzSuggestions).toHaveLength(10);
    } finally {
      warnSpy.mockRestore();
    }
  });
  it("detects VI JD with embedded English skills, excludes prose words, and aligns XYZ with CV language", async () => {
    const analyzer = createMockAnalyzer();
    const result = await analyzer.analyze({
      cvText: [
        "Alex Nguyen Frontend Engineer alex@example.com | +84 900 111 222",
        "WORK EXPERIENCE",
        "- Developed scalable web UI modules using ReactJS, TypeScript, and Tailwind CSS.",
        "- Optimized virtual scrolling to render tree tables smoothly."
      ].join("\n"),
      jdText: [
        "Bạn yêu thích công nghệ và mong muốn phát triển sản phẩm trên nền tảng hiện đại?",
        "Yêu cầu kỹ năng: ReactJS, TypeScript, Node.js, Docker, Agile, Scrum, Git, Code review."
      ].join("\n")
    });

    const lowerKeywords = result.jdKeywords.map((kw) => kw.toLowerCase());
    expect(lowerKeywords).toContain("reactjs");
    expect(lowerKeywords).toContain("node.js");
    expect(lowerKeywords).toContain("docker");
    expect(lowerKeywords).toContain("agile");
    expect(lowerKeywords).not.toContain("bạn");
    expect(lowerKeywords).not.toContain("yêu");
    expect(lowerKeywords).not.toContain("thích");

    // CV is English so XYZ suggestions stay English with [metric] placeholders, concise single bullet
    expect(result.xyzSuggestions.length).toBeGreaterThanOrEqual(1);
    expect(result.xyzSuggestions[0]!.original.length).toBeLessThan(180);
    expect(result.xyzSuggestions[0]!.rewritten).toContain("[metric]");
    expect(result.formattedCvText).toContain("WORK EXPERIENCE");
  });

  it("filters generic prose words from Gemini output and preserves sectionContext", async () => {
    const fakeCreate = vi.fn(async () =>
      makeInteractionResponse({
        ...SAMPLE_OUTPUT,
        jdKeywords: ["Bạn", "yêu", "React.js", "Docker", "Agile"],
        xyzSuggestions: [
          {
            sectionContext: "WORK EXPERIENCE • Acme Corp",
            original: "Built web apps",
            rewritten:
              "Accomplished [metric] faster page loads as measured by [metric] by migrating to Next.js.",
            reason: "Uses Google XYZ format with [metric] placeholders."
          }
        ],
        formattedCvText: "SUMMARY\n- Senior Frontend Engineer"
      })
    );

    const analyzer = createGeminiAnalyzer({
      apiKey: "test-key",
      createInteractionFn: fakeCreate
    });

    const result = await analyzer.analyze({
      cvText: "My CV content",
      jdText: "My JD content"
    });

    expect(result.jdKeywords).toEqual(["React.js", "Docker", "Agile"]);
    expect(result.xyzSuggestions[0]?.sectionContext).toBe("WORK EXPERIENCE • Acme Corp");
    expect(result.formattedCvText).toContain("SUMMARY");
  });
});

describe("createScanAnalyzer", () => {
  it("selects mock analyzer when AI_PROVIDER_MODE is mock", async () => {
    const analyzer = createScanAnalyzer({
      AI_PROVIDER_MODE: "mock",
      GEMINI_API_KEY: "",
      GEMINI_MODEL: "gemini-4-hydrogen",
      AI_REQUEST_TIMEOUT_MS: 30_000
    });

    const result = await analyzer.analyze({
      cvText: "Built React apps",
      jdText: "Looking for React developer"
    });
    expect(result.summary).toContain("Deterministic skill & ATS analysis");
  });
});

