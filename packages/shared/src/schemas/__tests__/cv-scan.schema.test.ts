import { describe, expect, it } from "vitest";
import { CV_MIN_TEXT_CHARS, JD_MIN_CHARS } from "../../constants/limits";
import { countWords, stripMarkdown, toAsciiFileName } from "../../engine/text";
import { createScanSchema, scanResultSchema, updateScanDraftSchema } from "../scan.schema";

describe("createScanSchema, updateScanDraftSchema & scanResultSchema", () => {
  it("accepts direct CV + JD input with optional company, jobTitle, and industry", () => {
    const minimal = createScanSchema.safeParse({
      cvText: "A".repeat(CV_MIN_TEXT_CHARS),
      jdText: "B".repeat(JD_MIN_CHARS)
    });
    expect(minimal.success).toBe(true);

    const full = createScanSchema.safeParse({
      cvText: "A".repeat(CV_MIN_TEXT_CHARS),
      jdText: "B".repeat(JD_MIN_CHARS),
      companyName: "Acme Corp",
      jobTitle: "Product Manager",
      industry: "PRODUCT"
    });
    expect(full.success).toBe(true);
  });

  it("rejects short cvText, short jdText, or invalid industry", () => {
    const shortCv = createScanSchema.safeParse({
      cvText: "short",
      jdText: "B".repeat(JD_MIN_CHARS)
    });
    expect(shortCv.success).toBe(false);

    const invalidIndustry = createScanSchema.safeParse({
      cvText: "A".repeat(CV_MIN_TEXT_CHARS),
      jdText: "B".repeat(JD_MIN_CHARS),
      industry: "UNKNOWN_INDUSTRY"
    });
    expect(invalidIndustry.success).toBe(false);
  });

  it("validates updateScanDraftSchema bounds", () => {
    expect(
      updateScanDraftSchema.safeParse({ cvText: "A".repeat(CV_MIN_TEXT_CHARS) }).success
    ).toBe(true);
    expect(updateScanDraftSchema.safeParse({ cvText: "short" }).success).toBe(false);
  });

  it("validates scanResultSchema bounds", () => {
    const valid = scanResultSchema.safeParse({
      matchScore: 85,
      matchedKeywords: ["TypeScript"],
      missingKeywords: ["GraphQL"],
      suggestions: ["Add GraphQL project"],
      extractedKeywords: ["TypeScript", "GraphQL"]
    });
    expect(valid.success).toBe(true);
  });
});

describe("Markdown word counting & ASCII PDF filenames", () => {
  it("strips Markdown syntax, URLs, and pagebreak tokens before counting words", () => {
    const md = [
      "# Phạm Đức Cương",
      "[+84 898 233 259](tel:+84898233259) | [cuong@example.com](mailto:cuong@example.com)",
      "",
      "## WORK EXPERIENCE",
      "- **Frontend Lead** at *Samsung*",
      "<!-- pagebreak -->",
      "\\pagebreak",
      "---"
    ].join("\n");

    const plain = stripMarkdown(md);
    expect(plain).not.toContain("mailto:");
    expect(plain).not.toContain("pagebreak");
    expect(plain).not.toContain("##");
    // Phạm, Đức, Cương, +84, 898, 233, 259, cuong@example.com, WORK, EXPERIENCE, Frontend, Lead, at, Samsung = 14 words
    expect(countWords(md)).toBe(14);
  });

  it("generates ASCII no-accent PDF filename from Vietnamese parts", () => {
    expect(toAsciiFileName(["Phạm Đức Cương", "Senior Frontend", "TechViệt Corp"])).toBe(
      "Pham-Duc-Cuong-Senior-Frontend-TechViet-Corp.pdf"
    );
    expect(toAsciiFileName(["", null, "   "], "resume-cv")).toBe("resume-cv.pdf");
  });
});
