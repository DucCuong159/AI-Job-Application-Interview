import { describe, expect, it, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import {
  createGeminiQuestionPracticeAiProvider,
  createMockQuestionPracticeAiProvider,
} from "./question-practice-ai.provider";

describe("QuestionPracticeAiProvider", () => {
  it("returns structured Vietnamese/English mock feedback cleanly", async () => {
    const provider = createMockQuestionPracticeAiProvider();
    expect(provider.mode).toBe("mock");

    const viResult = await provider.evaluate({
      questionText: "Tối ưu render React?",
      language: "VI",
      level: "MID",
      answerText: "Em dùng profiling trước rồi virtual scrolling để giảm DOM nodes.",
      cvContext: "Samsung R&D - Optimized 7,000 nodes tree.",
      jdContext: "Frontend Engineer",
    });

    expect(viResult.scoreOutOf10).toBeGreaterThanOrEqual(0);
    expect(viResult.scoreOutOf10).toBeLessThanOrEqual(10);
    expect(viResult.strengths.length).toBeGreaterThan(0);
    expect(viResult.blindSpots.length).toBeGreaterThan(0);
    expect(viResult.optimalAnswer.length).toBeGreaterThan(20);
  });

  it("strips JSON schema bounds and falls back to STRONG_FALLBACK_MODELS on Gemini errors", async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error("503 overloaded"))
      .mockResolvedValueOnce({
        output_text: JSON.stringify({
          scoreOutOf10: 8,
          strengths: ["Measured with Profiler"],
          blindSpots: ["Add memory leak cleanup details"],
          optimalAnswer: "Profile first, apply virtualization, and verify before/after metrics.",
          followUpTip: "Expect a follow-up on React 19 concurrent rendering.",
        }),
      });

    const mockClient = { interactions: { create } } as unknown as GoogleGenAI;
    const provider = createGeminiQuestionPracticeAiProvider(
      {
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-4-hydrogen",
        AI_REQUEST_TIMEOUT_MS: 30_000,
      },
      mockClient,
    );

    const feedback = await provider.evaluate({
      questionText: "How do you optimize a 7k node tree?",
      language: "EN",
      level: "SENIOR",
      answerText: "I profile first using React DevTools and apply virtualization.",
    });

    expect(create).toHaveBeenCalledTimes(2);
    const firstArgs = create.mock.calls[0]?.[0] as {
      response_format: { schema: Record<string, unknown> };
    };
    const serialized = JSON.stringify(firstArgs.response_format.schema);
    expect(serialized).not.toContain('"minLength"');
    expect(serialized).not.toContain('"maxLength"');
    expect(serialized).not.toContain('"minimum"');
    expect(serialized).not.toContain('"maximum"');
    expect(feedback.scoreOutOf10).toBe(8);
  });

  it("extracts JSON from model_output steps, strips code fences, and does not retry permanent 400 errors", async () => {
    const createFence = vi.fn().mockResolvedValueOnce({
      steps: [
        {
          type: "model_output",
          content: [
            { type: "thought", text: "ignore me" },
            {
              type: "text",
              text: "```json\n{\"scoreOutOf10\":9,\"strengths\":[\"Great\"],\"blindSpots\":[\"None major\"],\"optimalAnswer\":\"Keep concise.\",\"followUpTip\":\"Discuss scale.\"}\n```",
            },
          ],
        },
      ],
    });
    const providerFence = createGeminiQuestionPracticeAiProvider(
      { GEMINI_API_KEY: "k", GEMINI_MODEL: "gemini-4-hydrogen", AI_REQUEST_TIMEOUT_MS: 10_000 },
      { interactions: { create: createFence } } as unknown as GoogleGenAI,
    );
    const parsed = await providerFence.evaluate({
      questionText: "Q?",
      language: "EN",
      level: "SENIOR",
      answerText: "Detailed answer text with metrics.",
    });
    expect(parsed.scoreOutOf10).toBe(9);

    const err400 = Object.assign(new Error("Invalid argument"), { status: 400 });
    const create400 = vi.fn().mockRejectedValue(err400);
    const provider400 = createGeminiQuestionPracticeAiProvider(
      { GEMINI_API_KEY: "k", GEMINI_MODEL: "gemini-4-hydrogen", AI_REQUEST_TIMEOUT_MS: 10_000 },
      { interactions: { create: create400 } } as unknown as GoogleGenAI,
    );
    await expect(
      provider400.evaluate({
        questionText: "Q?",
        language: "EN",
        level: "MID",
        answerText: "Valid answer text.",
      }),
    ).rejects.toThrow("Invalid argument");
    expect(create400).toHaveBeenCalledTimes(1);
  });

  it("translates question text in mock mode and with Gemini fallback on 503", async () => {
    const mockProvider = createMockQuestionPracticeAiProvider();
    expect(
      await mockProvider.translateQuestion({
        text: "Bạn xử lý race condition trong React thế nào?",
        sourceLanguage: "VI",
        targetLanguage: "EN",
      }),
    ).toBe("[EN] Bạn xử lý race condition trong React thế nào?");
    expect(
      await mockProvider.translateQuestion({
        text: "How do you prevent race conditions in React?",
        sourceLanguage: "EN",
        targetLanguage: "VI",
      }),
    ).toBe("[VI] How do you prevent race conditions in React?");

    const create = vi
      .fn()
      .mockRejectedValueOnce(new Error("503 overloaded"))
      .mockResolvedValueOnce({
        output_text: JSON.stringify({
          translatedText: "How do you handle race conditions in React?",
        }),
      });
    const geminiProvider = createGeminiQuestionPracticeAiProvider(
      {
        GEMINI_API_KEY: "test-key",
        GEMINI_MODEL: "gemini-4-hydrogen",
        AI_REQUEST_TIMEOUT_MS: 30_000,
      },
      { interactions: { create } } as unknown as GoogleGenAI,
    );
    expect(
      await geminiProvider.translateQuestion({
        text: "Bạn xử lý race condition trong React thế nào?",
        sourceLanguage: "VI",
        targetLanguage: "EN",
      }),
    ).toBe("How do you handle race conditions in React?");
    expect(create).toHaveBeenCalledTimes(2);
  });
});
