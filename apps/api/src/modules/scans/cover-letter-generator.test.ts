import { describe, expect, it, vi } from "vitest";
import type { GoogleGenAIInteraction } from "@google/genai";
import { generateCoverLetter } from "./cover-letter-generator";

function makeInteraction(payload: unknown): GoogleGenAIInteraction {
  return {
    id: "int_cl_1",
    model: "gemini-3.5-flash-lite",
    outputs: [],
    steps: [
      {
        id: "step_1",
        type: "model_output",
        content: [{ type: "text", text: JSON.stringify(payload) }]
      }
    ],
    output_text: JSON.stringify(payload),
    status: "completed"
  } as unknown as GoogleGenAIInteraction;
}

describe("cover-letter-generator", () => {
  it("generates EN and VI cover letters in mock mode without Subject headers or redundant contact lines", async () => {
    const cvText = [
      "# Phạm Đức Cương",
      "[+84 898 233 259](tel:+84898233259) | [linkedin.com/in/duc-cuong](https://linkedin.com/in/duc-cuong) | [github.com/DucCuong159](https://github.com/DucCuong159)",
      "## SUMMARY",
      "Frontend Engineer with 2+ years shipping enterprise React and TypeScript platforms."
    ].join("\n");

    const enLetter = await generateCoverLetter(
      {
        cvText,
        jdText: "Looking for Senior Frontend Engineer at Fox AI.",
        companyName: "Fox AI",
        jobTitle: "Frontend Developer",
        language: "EN"
      },
      { mode: "mock" }
    );

    expect(enLetter.content).toContain("Fox AI");
    expect(enLetter.content).toContain("Frontend Developer");
    expect(enLetter.content).toContain("Sincerely,");
    expect(enLetter.content).toContain("Phạm Đức Cương");
    expect(enLetter.content).not.toContain("Subject:");
    expect(enLetter.content).not.toContain("Phone:");
    expect(enLetter.generatedAt).toBeTruthy();

    const viLetter = await generateCoverLetter(
      {
        cvText,
        jdText: "Tuyển Lập trình viên Frontend tại Fox AI.",
        companyName: "Fox AI",
        jobTitle: "Lập trình viên Frontend",
        language: "VI"
      },
      { mode: "mock" }
    );

    expect(viLetter.content).toContain("Fox AI");
    expect(viLetter.content).toContain("Lập trình viên Frontend");
    expect(viLetter.content).toContain("Trân trọng,");
    expect(viLetter.content).toContain("Phạm Đức Cương");
    expect(viLetter.content).not.toContain("Subject:");
    expect(viLetter.content).not.toContain("Phone:");
  });

  it("falls back from gemini-3.5-flash-lite to gemini-3.1-flash-lite on 429/503 errors", async () => {
    const createInteractionFn = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("429 quota"), { statusCode: 429 }))
      .mockResolvedValueOnce(
        makeInteraction({
          content:
            "Dear Fox AI Hiring Team,\n\nI am excited to apply for the Frontend Developer role.\n\nSincerely,\nMinh Tran"
        })
      );

    const result = await generateCoverLetter(
      {
        cvText: "# Minh Tran\nBuilt governance portals serving 5,000+ users.",
        jdText: "Hiring Frontend Developer at Fox AI.",
        companyName: "Fox AI",
        jobTitle: "Frontend Developer",
        language: "EN"
      },
      {
        mode: "gemini",
        apiKey: "test-key",
        createInteractionFn
      }
    );

    expect(createInteractionFn).toHaveBeenCalledTimes(2);
    expect(result.content).toContain("Dear Fox AI Hiring Team");
    expect(result.generatedAt).toBeTruthy();
  });

  it("fails fast without fallback on 400/401/403 client errors", async () => {
    const createInteractionFn = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("Invalid API key"), { statusCode: 401 }));

    await expect(
      generateCoverLetter(
        {
          cvText: "# Minh Tran\nFrontend Engineer.",
          jdText: "Hiring Frontend Developer at Fox AI.",
          companyName: "Fox AI",
          jobTitle: "Frontend Developer",
          language: "EN"
        },
        {
          mode: "gemini",
          apiKey: "bad-key",
          createInteractionFn
        }
      )
    ).rejects.toThrow("Invalid API key");

    expect(createInteractionFn).toHaveBeenCalledTimes(1);
  });

  it("falls back on timeout errors and throws immediately on malformed JSON output", async () => {
    const timeoutErr = Object.assign(new Error("Request timed out"), {
      name: "RequestTimeoutError"
    });
    const fallbackFn = vi
      .fn()
      .mockRejectedValueOnce(timeoutErr)
      .mockResolvedValueOnce(
        makeInteraction({
          content: "Dear Fox AI,\n\nTimeout recovered.\n\nSincerely,\nMinh"
        })
      );

    const recovered = await generateCoverLetter(
      {
        cvText: "# Minh\nFrontend Engineer",
        jdText: "Frontend Developer at Fox AI",
        companyName: "Fox AI",
        jobTitle: "Frontend Developer",
        language: "EN"
      },
      {
        mode: "gemini",
        apiKey: "test-key",
        timeoutMs: 20_000,
        createInteractionFn: fallbackFn
      }
    );
    expect(fallbackFn).toHaveBeenCalledTimes(2);
    expect(recovered.content).toContain("Timeout recovered.");

    const malformedFn = vi.fn().mockResolvedValueOnce({
      id: "int_bad",
      model: "gemini-3.5-flash-lite",
      outputs: [],
      steps: [],
      output_text: "{not-valid-json",
      status: "completed"
    });
    await expect(
      generateCoverLetter(
        {
          cvText: "# Minh\nFrontend Engineer",
          jdText: "Frontend Developer at Fox AI",
          companyName: "Fox AI",
          jobTitle: "Frontend Developer",
          language: "EN"
        },
        {
          mode: "gemini",
          apiKey: "test-key",
          createInteractionFn: malformedFn
        }
      )
    ).rejects.toThrow();
    expect(malformedFn).toHaveBeenCalledTimes(1);
  });
});
