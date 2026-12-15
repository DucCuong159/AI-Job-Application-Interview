import { describe, expect, it, vi } from "vitest";
import type { GoogleGenAIInteraction } from "@google/genai";
import {
  convertCvToMarkdown,
  convertCvToMarkdownDeterministic
} from "./cv-markdown-converter";

function makeInteraction(payload: unknown): GoogleGenAIInteraction {
  return {
    id: "int_md_1",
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

describe("cv-markdown-converter", () => {
  it("converts messy PDF text into clean ATS Markdown with clickable tel/mailto/https links and preserves year ranges", () => {
    const messy =
      "Phạm Đức Cương \uE090 +84 898 233 259 \uE080 cuong.pd@gmail.com \uFFFD github.com/DucCuong159 SUMMARY Built React apps. WORK EXPERIENCE Samsung R&D | 2021 - 2024 • Improved p95 latency by 35%. EDUCATION HUST | 2017 - 2021";

    const result = convertCvToMarkdownDeterministic(messy);

    expect(result).toContain("# Phạm Đức Cương");
    expect(result).toContain("[+84 898 233 259](tel:+84898233259)");
    expect(result).toContain("[cuong.pd@gmail.com](mailto:cuong.pd@gmail.com)");
    expect(result).toContain("[github.com/DucCuong159](https://github.com/DucCuong159)");
    expect(result).toContain("2021 - 2024");
    expect(result).toContain("2017 - 2021");
    expect(result).not.toContain("tel:20212024");
    expect(result).not.toContain("tel:20172021");
    expect(result).toContain("## SUMMARY");
    expect(result).toContain("## WORK EXPERIENCE");
    expect(result).toContain("- Improved p95 latency by 35%.");
    expect(result).not.toMatch(/[\uE000-\uF8FF\uFFFD]/);
  });

  it("preserves explicit \\pagebreak and Markdown links when already formatted", () => {
    const alreadyMd = [
      "# Minh Tran",
      "[minh@example.com](mailto:minh@example.com)",
      "",
      "## EXPERIENCE",
      "- Built scalable analytics.",
      "",
      "\\pagebreak",
      "",
      "## EDUCATION",
      "- B.S. Computer Science"
    ].join("\n");

    const result = convertCvToMarkdownDeterministic(alreadyMd);
    expect(result).toContain("\\pagebreak");
    expect(result).toContain("[minh@example.com](mailto:minh@example.com)");
    expect(result).toContain("## EDUCATION");
  });

  it("returns deterministic Markdown in mock mode without calling Gemini", async () => {
    const createInteractionFn = vi.fn();
    const raw = "Alice Nguyen alice@test.dev SUMMARY React engineer with 4 years of TypeScript experience and measurable impact across enterprise SaaS apps.";

    const md = await convertCvToMarkdown(raw, {
      mode: "mock",
      createInteractionFn
    });

    expect(createInteractionFn).not.toHaveBeenCalled();
    expect(md).toContain("## SUMMARY");
    expect(md).toContain("[alice@test.dev](mailto:alice@test.dev)");
  });

  it("calls gemini-3.5-flash-lite in gemini mode and falls back on 429", async () => {
    const longMd =
      "# Alice Nguyen\n[alice@test.dev](mailto:alice@test.dev)\n\n## SUMMARY\n" +
      "Senior TypeScript engineer delivering high-throughput React applications with clean architecture and measurable latency gains.";

    const createInteractionFn = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("429 quota exceeded"), { statusCode: 429 }))
      .mockResolvedValueOnce(makeInteraction({ markdownCv: longMd }));

    const result = await convertCvToMarkdown(
      "Alice Nguyen alice@test.dev Senior TypeScript engineer delivering React applications with measurable performance.",
      {
        mode: "gemini",
        apiKey: "test-key",
        timeoutMs: 20_000,
        createInteractionFn
      }
    );

    expect(createInteractionFn).toHaveBeenCalledTimes(2);
    expect(createInteractionFn.mock.calls[0]?.[0].model).toBe("gemini-3.5-flash-lite");
    expect(createInteractionFn.mock.calls[0]?.[1]).toMatchObject({
      retries: { strategy: "none" }
    });
    expect(createInteractionFn.mock.calls[1]?.[0].model).toBe("gemini-3.1-flash-lite");
    expect(result).toBe(longMd);
  });

  it("fails fast to deterministic fallback when Gemini returns 401/400", async () => {
    const createInteractionFn = vi.fn().mockRejectedValueOnce(
      Object.assign(new Error("Unauthorized"), { statusCode: 401 })
    );

    const result = await convertCvToMarkdown(
      "Alice Nguyen alice@test.dev SUMMARY Senior TypeScript engineer delivering React applications with clean architecture and measurable latency gains.",
      {
        mode: "gemini",
        apiKey: "bad-key",
        timeoutMs: 20_000,
        createInteractionFn
      }
    );

    expect(createInteractionFn).toHaveBeenCalledTimes(1);
    expect(result).toContain("## SUMMARY");
  });

  it("instructs Gemini to preserve Company/Project/Role hierarchy and inline bold/italic formatting", async () => {
    const richStructuredInput = [
      "Phạm Đức Cương",
      "Frontend Engineer",
      "WORK EXPERIENCE",
      "**Samsung R&D Viet Nam** | 05/2024 - 05/2026",
      "**AI Governance Portal (MX Division)** - *Commercial AI governance portal scaled from AI Asset Hub*",
      "*Frontend Leader | 10/2025 - 05/2026 | Team size: 17*",
      "- Delivered features with **90% on-time release rate and less than 5% defect rate**."
    ].join("\n");

    const expectedMarkdown = [
      "# Phạm Đức Cương",
      "Frontend Engineer",
      "",
      "## WORK EXPERIENCE",
      "**Samsung R&D Viet Nam** | 05/2024 - 05/2026",
      "**AI Governance Portal (MX Division)** - *Commercial AI governance portal scaled from AI Asset Hub*",
      "*Frontend Leader | 10/2025 - 05/2026 | Team size: 17*",
      "- Delivered features with **90% on-time release rate and less than 5% defect rate**."
    ].join("\n");

    const createInteractionFn = vi
      .fn()
      .mockResolvedValueOnce(makeInteraction({ markdownCv: expectedMarkdown }));

    const result = await convertCvToMarkdown(richStructuredInput, {
      mode: "gemini",
      apiKey: "test-key",
      createInteractionFn
    });

    const systemInstruction = createInteractionFn.mock.calls[0]?.[0].system_instruction;
    expect(systemInstruction).toContain("NEVER merge separate Company, Project, and Role lines");
    expect(systemInstruction).toContain("exact ground-truth styling from the original PDF");
    expect(systemInstruction).toContain("NEVER remove or strip existing `**bold**` or `*italic*` emphasis");
    expect(result).toBe(expectedMarkdown);
  });
});
