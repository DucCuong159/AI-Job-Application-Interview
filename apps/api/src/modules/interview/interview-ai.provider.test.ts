import { describe, expect, it, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import {
  buildInterviewModelChain,
  createGeminiInterviewAiProvider,
  createMockInterviewAiProvider,
  isFallbackEligibleError,
  resolveModelTierForTurn
} from "./interview-ai.provider";

describe("interview-ai.provider", () => {
  it("builds deduplicated fallback model chain prioritizing configured model and round tier", () => {
    expect(buildInterviewModelChain("gemini-custom")).toEqual([
      "gemini-custom",
      "gemini-3.5-flash-lite",
      "gemini-3.6-flash",
      "gemini-3.8-flash",
      "gemini-helium",
      "gemini-4-hydrogen"
    ]);
    expect(buildInterviewModelChain("gemini-custom", "SPECIALIST_TECHNICAL")).toEqual([
      "gemini-custom",
      "gemini-3.5-flash-lite",
      "gemini-3.6-flash",
      "gemini-3.8-flash",
      "gemini-helium",
      "gemini-4-hydrogen"
    ]);
    expect(resolveModelTierForTurn("SPECIALIST_TECHNICAL", 1)).toBe("lite");
    expect(resolveModelTierForTurn("SPECIALIST_TECHNICAL", 2)).toBe("strong");
    expect(resolveModelTierForTurn("SPECIALIST_TECHNICAL", 3)).toBe("strong");
    expect(resolveModelTierForTurn("SPECIALIST_TECHNICAL", 4)).toBe("lite");
    expect(resolveModelTierForTurn("HR_SCREENING", 2)).toBe("lite");
    expect(buildInterviewModelChain("gemini-custom", "strong")).toEqual([
      "gemini-4-hydrogen",
      "gemini-helium",
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite",
      "gemini-custom"
    ]);
  });

  it("classifies transient/rate-limit errors as fallback-eligible but ignores AbortError", () => {
    expect(isFallbackEligibleError({ status: 429 })).toBe(true);
    expect(isFallbackEligibleError({ status: 503 })).toBe(true);
    expect(
      isFallbackEligibleError(
        new Error(
          "gemini-4-hydrogen is currently experiencing high demand, spikes in demand are usually temporary. Please try again later."
        )
      )
    ).toBe(true);
    expect(isFallbackEligibleError(new DOMException("Aborted", "AbortError"))).toBe(false);
  });

  it("mock provider generates round-grounded Vietnamese opening, streaming follow-up, hint, and scorecard", async () => {
    const provider = createMockInterviewAiProvider();

    const opening = await provider.generateOpeningQuestion({
      companyName: "Viettel IDC",
      jobTitle: "Frontend Engineer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "OFFER_NEGOTIATION",
      language: "VI",
      stageOrder: 1,
      turnKind: "MAIN",
      cvText: "- Optimized 7,000-node dynamic form engine from 10s to <1s",
      jdText: "ReactJS, TypeScript, Cloud portal",
      salaryContext: {
        currency: "VND",
        basis: "GROSS",
        expectedSalary: "45M VND",
        initialOffer: "38M VND"
      },
      transcript: []
    });

    expect(opening).toContain("Viettel IDC");
    expect(opening).toContain("38M VND");
    expect(opening).toContain("GROSS");

    const tokens: string[] = [];
    const streamed = await provider.streamNextTurn(
      {
        companyName: "Viettel IDC",
        jobTitle: "Frontend Engineer",
        industry: "SOFTWARE_ENGINEERING",
        roundType: "OFFER_NEGOTIATION",
        language: "VI",
        stageOrder: 2,
        turnKind: "FOLLOW_UP",
        cvText: "- Optimized 7,000-node dynamic form engine from 10s to <1s",
        jdText: "ReactJS, TypeScript",
        salaryContext: { currency: "VND", basis: "GROSS", expectedSalary: "45M VND" },
        transcript: [
          {
            role: "CANDIDATE",
            turnKind: "MAIN",
            stageOrder: 2,
            content: "Em kỳ vọng 45M Gross dựa trên kinh nghiệm leader 17 người."
          }
        ]
      },
      (delta) => tokens.push(delta)
    );

    expect(tokens.join("")).toBe(streamed);
    expect(streamed).toContain("Hiring Manager");

    const hint = await provider.generateHint({
      companyName: "Viettel IDC",
      jobTitle: "Frontend Engineer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "OFFER_NEGOTIATION",
      language: "VI",
      stageOrder: 2,
      cvText: "- Optimized 7,000-node dynamic form engine from 10s to <1s",
      jdText: "ReactJS, TypeScript",
      salaryContext: { currency: "VND", basis: "GROSS", expectedSalary: "45M VND" },
      transcript: [],
      targetQuestion: opening
    });
    expect(hint.outline.length).toBeGreaterThanOrEqual(2);
    expect(hint.keyEvidenceFromCv[0]).toContain("7,000-node");

    const scorecard = await provider.evaluateSession({
      companyName: "Viettel IDC",
      jobTitle: "Frontend Engineer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "OFFER_NEGOTIATION",
      language: "VI",
      cvText: "- Optimized 7,000-node dynamic form engine from 10s to <1s",
      jdText: "ReactJS, TypeScript",
      salaryContext: { currency: "VND", basis: "GROSS", expectedSalary: "45M VND" },
      transcript: [
        { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1, content: opening },
        {
          role: "CANDIDATE",
          turnKind: "MAIN",
          stageOrder: 1,
          content: "Em đã tối ưu cây 7000 node từ 10s xuống dưới 1s và dẫn dắt team FE."
        }
      ]
    });
    expect(scorecard.overallScore).toBeGreaterThan(50);
    expect(scorecard.negotiationInsights?.length).toBeGreaterThan(0);

    const turnFeedback = await provider.evaluateTurnAnswer({
      companyName: "Viettel IDC",
      jobTitle: "Frontend Engineer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "SPECIALIST_TECHNICAL",
      language: "VI",
      stageOrder: 2,
      cvText: "- Optimized 7,000-node dynamic form engine from 10s to <1s",
      jdText: "ReactJS, TypeScript",
      salaryContext: null,
      transcript: [],
      targetQuestion: "Tell me about optimizing the form engine.",
      candidateAnswer:
        "I replaced recursive walks with indexed flat lookups, cutting validation latency from 10s to under 1s."
    });
    expect(turnFeedback.scoreOutOf10).toBeGreaterThanOrEqual(7);
    expect(turnFeedback.strengths.length).toBeGreaterThan(0);
    expect(turnFeedback.blindSpots.length).toBeGreaterThan(0);
    expect(turnFeedback.optimalAnswer).toContain("7,000-node");
  });

  it("gemini provider streams text deltas via interactions.create and falls back on 429", async () => {
    const createMock = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("Rate limit"), { status: 429 }))
      .mockResolvedValueOnce({
        async *[Symbol.asyncIterator]() {
          yield {
            event_type: "step.delta",
            index: 0,
            delta: { type: "text", text: "Hello " }
          };
          yield {
            event_type: "step.delta",
            index: 0,
            delta: { type: "text", text: "candidate!" }
          };
          yield {
            event_type: "interaction.completed",
            interaction: { id: "int_1", status: "completed" }
          };
        }
      });

    const fakeClient = {
      interactions: {
        create: createMock
      }
    } as unknown as GoogleGenAI;

    const provider = createGeminiInterviewAiProvider(
      {
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-4-hydrogen",
        AI_REQUEST_TIMEOUT_MS: 20_000
      },
      fakeClient
    );

    const deltas: string[] = [];
    const result = await provider.streamNextTurn(
      {
        companyName: "Acme",
        jobTitle: "Engineer",
        industry: "SOFTWARE_ENGINEERING",
        roundType: "SPECIALIST_TECHNICAL",
        language: "EN",
        stageOrder: 1,
        turnKind: "MAIN",
        cvText: "5 years building React applications.",
        jdText: "Looking for Senior Frontend Engineer.",
        salaryContext: null,
        transcript: []
      },
      (delta) => deltas.push(delta)
    );

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(deltas).toEqual(["Hello ", "candidate!"]);
    expect(result).toBe("Hello candidate!");

    const streamParams = createMock.mock.calls[0]?.[0] as {
      automatic_continuation?: boolean;
      generation_config?: { thinking_level?: string };
    };
    expect(streamParams.automatic_continuation).toBe(false);
    expect(streamParams.generation_config?.thinking_level).toBe("low");
  });

  it("does not fall back mid-stream once tokens have already been emitted", async () => {
    const createMock = vi.fn().mockResolvedValueOnce({
      async *[Symbol.asyncIterator]() {
        yield { event_type: "step.delta", index: 0, delta: { type: "text", text: "Partial " } };
        throw Object.assign(new Error("Stream interrupted"), { status: 503 });
      }
    });

    const provider = createGeminiInterviewAiProvider(
      {
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-4-hydrogen",
        AI_REQUEST_TIMEOUT_MS: 20_000
      },
      { interactions: { create: createMock } } as unknown as GoogleGenAI
    );

    await expect(
      provider.streamNextTurn(
        {
          companyName: "Acme",
          jobTitle: "Engineer",
          industry: "SOFTWARE_ENGINEERING",
          roundType: "HR_SCREENING",
          language: "EN",
          stageOrder: 1,
          turnKind: "MAIN",
          cvText: "CV",
          jdText: "JD",
          salaryContext: null,
          transcript: []
        },
        () => undefined
      )
    ).rejects.toThrow("Stream interrupted");
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("uses TextResponseFormat without $schema or deprecated response_mime_type for hints and scorecards", async () => {
    const hintJson = JSON.stringify({
      outline: ["Point 1", "Point 2"],
      sampleAnswer: "I led performance tuning.",
      keyEvidenceFromCv: ["Cut latency <1s"]
    });
    const scorecardJson = JSON.stringify({
      overallScore: 82,
      hireVerdict: "HIRE",
      summary: "Solid candidate.",
      dimensions: [
        { key: "fit", label: "Fit", score: 82, summary: "Good" },
        { key: "depth", label: "Depth", score: 84, summary: "Deep" },
        { key: "comm", label: "Comm", score: 80, summary: "Clear" }
      ],
      strengths: ["Delivery"],
      gaps: ["Scale specifics"],
      evidence: [],
      actionPlan: [{ priority: "MEDIUM", topic: "Scale", action: "Detail metrics" }]
    });

    const createMock = vi
      .fn()
      .mockResolvedValueOnce({ outputs: [{ type: "text", text: hintJson }] })
      .mockResolvedValueOnce({ outputs: [{ type: "text", text: scorecardJson }] });

    const provider = createGeminiInterviewAiProvider(
      {
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-4-hydrogen",
        AI_REQUEST_TIMEOUT_MS: 20_000
      },
      { interactions: { create: createMock } } as unknown as GoogleGenAI
    );

    const hint = await provider.generateHint({
      companyName: "Acme",
      jobTitle: "Engineer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "SPECIALIST_TECHNICAL",
      language: "EN",
      stageOrder: 2,
      cvText: "Cut latency <1s",
      jdText: "Frontend",
      salaryContext: null,
      transcript: [],
      targetQuestion: "Explain optimization"
    });
    expect(hint.outline).toHaveLength(2);

    const scorecard = await provider.evaluateSession({
      companyName: "Acme",
      jobTitle: "Engineer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "SPECIALIST_TECHNICAL",
      language: "EN",
      cvText: "Cut latency <1s",
      jdText: "Frontend",
      salaryContext: null,
      transcript: []
    });
    expect(scorecard.overallScore).toBe(82);

    for (const call of createMock.mock.calls) {
      const params = call[0] as Record<string, unknown>;
      expect(params.response_mime_type).toBeUndefined();
      const format = params.response_format as {
        type: string;
        mime_type: string;
        schema: Record<string, unknown>;
      };
      expect(format.type).toBe("text");
      expect(format.mime_type).toBe("application/json");
      expect(format.schema.$schema).toBeUndefined();
    }
  });

  it("scales evaluateSession max_output_tokens up to 8192 and falls back on incomplete/truncated JSON", async () => {
    const validScorecard = {
      overallScore: 76,
      hireVerdict: "HIRE",
      summary: "Solid strategic thinking across 27 turns.",
      dimensions: [
        { key: "fit", label: "Fit", score: 76, summary: "Good" },
        { key: "depth", label: "Depth", score: 78, summary: "Deep" },
        { key: "comm", label: "Comm", score: 74, summary: "Clear" }
      ],
      strengths: ["Ownership"],
      gaps: ["Add quantified ROI"],
      evidence: [],
      actionPlan: [{ priority: "MEDIUM", topic: "ROI", action: "Quantify impact" }]
    };

    const createMock = vi
      .fn()
      .mockResolvedValueOnce({
        status: "incomplete",
        output_text: '{"overallScore":76,"executiveSummary":"cut off'
      })
      .mockResolvedValueOnce({
        status: "completed",
        output_text: '{"overallScore":76,"executiveSummary":"unterminated'
      })
      .mockResolvedValueOnce({
        status: "completed",
        output_text: JSON.stringify(validScorecard)
      });

    const provider = createGeminiInterviewAiProvider(
      {
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-4-hydrogen",
        AI_REQUEST_TIMEOUT_MS: 30_000
      },
      { interactions: { create: createMock } } as unknown as GoogleGenAI
    );

    const longTranscript = Array.from({ length: 27 }, (_, idx) => ({
      role: idx % 2 === 0 ? ("INTERVIEWER" as const) : ("CANDIDATE" as const),
      turnKind: "MAIN" as const,
      stageOrder: Math.min(4, Math.floor(idx / 7) + 1),
      content: `Turn ${idx + 1}`
    }));

    const scorecard = await provider.evaluateSession({
      companyName: "Takumi Solutions",
      jobTitle: "Frontend Developer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "CEO_EXECUTIVE",
      language: "VI",
      cvText: "Samsung R&D experience",
      jdText: "Frontend Developer JD",
      salaryContext: null,
      transcript: longTranscript
    });

    expect(scorecard.overallScore).toBe(76);
    expect(createMock).toHaveBeenCalledTimes(3);
    const firstParams = createMock.mock.calls[0]?.[0] as {
      generation_config: { max_output_tokens: number };
    };
    expect(firstParams.generation_config.max_output_tokens).toBe(8192);
  });

  it("reserves timeout budget for fallback on primary timeout and filters out non-model_output steps", async () => {
    const createMock = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("Primary timed out"), { name: "TimeoutError" }))
      .mockResolvedValueOnce({
        steps: [
          { type: "user_input", content: [{ type: "text", text: "Prompt echo to ignore" }] },
          { type: "model_output", content: [{ type: "text", text: "Welcome to Stage 1." }] }
        ]
      });

    const provider = createGeminiInterviewAiProvider(
      {
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-4-hydrogen",
        AI_REQUEST_TIMEOUT_MS: 20_000
      },
      { interactions: { create: createMock } } as unknown as GoogleGenAI
    );

    const opening = await provider.generateOpeningQuestion({
      companyName: "Acme",
      jobTitle: "Engineer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "HR_SCREENING",
      language: "EN",
      stageOrder: 1,
      turnKind: "MAIN",
      cvText: "CV",
      jdText: "JD",
      salaryContext: null,
      transcript: []
    });

    expect(createMock).toHaveBeenCalledTimes(2);
    const firstOpts = createMock.mock.calls[0]?.[1] as { timeout_ms: number };
    expect(firstOpts.timeout_ms).toBe(90_000);
    expect(opening).toBe("Welcome to Stage 1.");
  });

  it("gemini provider evaluates candidate turn with structured turn feedback schema", async () => {
    const createMock = vi.fn().mockResolvedValue({
      output_text: JSON.stringify({
        scoreOutOf10: 8,
        strengths: ["Clear ownership and measurable latency win"],
        blindSpots: ["State benchmark dataset size explicitly"],
        optimalAnswer: "At Samsung R&D, I rebuilt the 7,000-node validator using indexed maps..."
      })
    });

    const provider = createGeminiInterviewAiProvider(
      {
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-4-hydrogen",
        AI_REQUEST_TIMEOUT_MS: 20_000
      },
      { interactions: { create: createMock } } as unknown as GoogleGenAI
    );

    const feedback = await provider.evaluateTurnAnswer({
      companyName: "Viettel IDC",
      jobTitle: "Frontend Engineer",
      industry: "SOFTWARE_ENGINEERING",
      roundType: "SPECIALIST_TECHNICAL",
      language: "EN",
      stageOrder: 2,
      cvText: "7,000-node tree optimization",
      jdText: "React TypeScript",
      salaryContext: null,
      transcript: [],
      targetQuestion: "How did you optimize rendering?",
      candidateAnswer: "Used flat maps and memoization."
    });

    expect(feedback.scoreOutOf10).toBe(8);
    const params = createMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(params.model).toBe("gemini-4-hydrogen");
    expect(params.response_mime_type).toBeUndefined();
    const format = params.response_format as {
      type: string;
      mime_type: string;
      schema: Record<string, unknown>;
    };
    expect(format.type).toBe("text");
    expect(format.mime_type).toBe("application/json");
    expect(format.schema.$schema).toBeUndefined();
  });

  it("mock provider transcribes audio deterministically in VI and EN", async () => {
    const provider = createMockInterviewAiProvider();

    const viTranscript = await provider.transcribeAudio({
      audioBase64: Buffer.from("fake-audio").toString("base64"),
      mimeType: "audio/webm",
      language: "VI",
      jobTitle: "Frontend Engineer",
      companyName: "Viettel IDC",
      jdText: "React TypeScript"
    });
    expect(viTranscript).toContain("Frontend Engineer");

    const enTranscript = await provider.transcribeAudio({
      audioBase64: Buffer.from("fake-audio").toString("base64"),
      mimeType: "audio/webm",
      language: "EN",
      jobTitle: "Backend Engineer",
      companyName: "FPT Software",
      jdText: "NestJS Prisma"
    });
    expect(enTranscript).toContain("Backend Engineer");
  });

  it("gemini provider transcribes audio pinned to gemini-transcribe-1 with transcription_config", async () => {
    const createMock = vi.fn().mockResolvedValue({
      output_text: "  Em tối ưu React hydration bằng useSyncExternalStore và code splitting.  "
    });

    const provider = createGeminiInterviewAiProvider(
      {
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-2.5-flash",
        AI_REQUEST_TIMEOUT_MS: 20_000
      },
      { interactions: { create: createMock } } as unknown as GoogleGenAI
    );

    const audioBase64 = Buffer.from("webm-bytes").toString("base64");
    const transcript = await provider.transcribeAudio({
      audioBase64,
      mimeType: "audio/webm",
      language: "VI",
      jobTitle: "Frontend Engineer",
      companyName: "Viettel IDC",
      jdText: "Next.js 16 React 19 TypeScript PostgreSQL"
    });

    expect(transcript).toBe(
      "Em tối ưu React hydration bằng useSyncExternalStore và code splitting."
    );
    expect(createMock).toHaveBeenCalledTimes(1);
    const params = createMock.mock.calls[0]?.[0] as {
      model: string;
      input: Array<{ type: string; data?: string; mime_type?: string }>;
      store: boolean;
      automatic_continuation: boolean;
      generation_config: {
        transcription_config: {
          language_codes: string[];
          mode: string;
          custom_vocabulary?: string[];
        };
      };
    };
    expect(params.model).toBe("gemini-transcribe-1");
    expect(params.store).toBe(false);
    expect(params.automatic_continuation).toBe(false);
    expect(params.input).toEqual([
      {
        type: "audio",
        data: audioBase64,
        mime_type: "audio/webm"
      }
    ]);
    expect(params.generation_config.transcription_config.language_codes).toEqual([
      "vi-VN",
      "en-US"
    ]);
    expect(params.generation_config.transcription_config.mode).toBe("smart");
    expect(params.generation_config.transcription_config.custom_vocabulary).toEqual(
      expect.arrayContaining(["Viettel IDC", "Frontend Engineer", "Next.js", "TypeScript"])
    );
  });

  it("gemini provider falls back to fallback API key on 429 while staying pinned to gemini-transcribe-1", async () => {
    const primaryCreateMock = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 }));
    const fallbackCreateMock = vi.fn().mockResolvedValue({
      output_text: "Transcript recovered via fallback key."
    });

    const provider = createGeminiInterviewAiProvider(
      {
        GEMINI_API_KEY: "primary-key",
        GEMINI_FALLBACK_API_KEY: "fallback-key",
        GEMINI_MODEL: "gemini-2.5-flash",
        AI_REQUEST_TIMEOUT_MS: 20_000
      },
      { interactions: { create: primaryCreateMock } } as unknown as GoogleGenAI,
      { interactions: { create: fallbackCreateMock } } as unknown as GoogleGenAI
    );

    const transcript = await provider.transcribeAudio({
      audioBase64: Buffer.from("webm-bytes").toString("base64"),
      mimeType: "audio/webm",
      language: "EN",
      jobTitle: "Frontend Engineer",
      companyName: "Viettel IDC",
      jdText: "Next.js"
    });

    expect(transcript).toBe("Transcript recovered via fallback key.");
    expect(primaryCreateMock).toHaveBeenCalledTimes(1);
    expect(fallbackCreateMock).toHaveBeenCalledTimes(1);
    expect(
      (fallbackCreateMock.mock.calls[0]?.[0] as { model: string }).model
    ).toBe("gemini-transcribe-1");
  });

  it("gemini provider does not fall back to other models when gemini-transcribe-1 hits 429 without a fallback key", async () => {
    const createMock = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error("429 RESOURCE_EXHAUSTED"), { status: 429 }));

    const provider = createGeminiInterviewAiProvider(
      {
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-2.5-flash",
        AI_REQUEST_TIMEOUT_MS: 20_000
      },
      { interactions: { create: createMock } } as unknown as GoogleGenAI
    );

    await expect(
      provider.transcribeAudio({
        audioBase64: Buffer.from("webm-bytes").toString("base64"),
        mimeType: "audio/webm",
        language: "VI",
        jobTitle: "Frontend Engineer",
        companyName: "Viettel IDC",
        jdText: "Next.js"
      })
    ).rejects.toThrow("429");

    expect(createMock).toHaveBeenCalledTimes(1);
  });
});
