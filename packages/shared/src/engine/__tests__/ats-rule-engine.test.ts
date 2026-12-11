import { describe, expect, it } from "vitest";
import { createAtsAnalyzer } from "../ats-rule-engine";
import { detectLanguage } from "../language";
import { normalizeForSearch } from "../text";

describe("normalizeForSearch", () => {
  it("strips Vietnamese diacritics including đ/Đ, lowercases, and collapses spaces", () => {
    expect(normalizeForSearch("  Định   hướng   Phát Triển  ")).toBe("dinh huong phat trien");
  });
});

describe("detectLanguage", () => {
  it("detects Vietnamese and English accurately, ignoring isolated Vietnamese personal names in EN CVs", () => {
    expect(detectLanguage("Kinh nghiệm phát triển hệ thống phần mềm quy mô lớn.")).toBe("VI");
    expect(detectLanguage("Built scalable distributed systems")).toBe("EN");

    const englishCvWithVietnameseName = [
      "# Phạm Đức Cương",
      "Hanoi, Vietnam | cuong@example.com",
      "SUMMARY: Frontend Engineer with 2 years of enterprise experience in ReactJS, TypeScript, and performance optimization.",
      "WORK EXPERIENCE: Led Agile frontend engineering teams, built dynamic workflow engines, and cut feature release times by 80%."
    ].join("\n");
    expect(detectLanguage(englishCvWithVietnameseName)).toBe("EN");
  });
});

describe("createAtsAnalyzer", () => {
  it("matches keywords with boundary regex and avoids substring false positives", () => {
    const analyze = createAtsAnalyzer(["Java", "TypeScript", "React"]);
    const result = analyze("Experienced in JavaScript and TypeScript.");
    expect(result.matchedKeywords).toEqual(["TypeScript"]);
    expect(result.missingKeywords).toEqual(["Java", "React"]);
  });

  it("scores quantified bullets, action verbs, and optimal length", () => {
    const analyze = createAtsAnalyzer(["TypeScript", "Next.js"]);
    const filler = Array.from({ length: 240 }, () => "experience").join(" ");
    const cv = [
      "Built TypeScript and Next.js platform.",
      "- Increased conversion by 25%",
      "- Reduced latency by 40%",
      "- Led 8 engineers",
      "- Delivered 12 projects",
      "- Scaled to 100k users",
      filler,
    ].join("\n");

    const result = analyze(cv);
    expect(result.matchedKeywords).toEqual(["TypeScript", "Next.js"]);
    expect(result.quantifiedBulletCount).toBe(5);
    expect(result.actionVerbCount).toBeGreaterThanOrEqual(5);
    expect(result.score).toBe(100);
  });

  it("matches aliases like ReactJS for React.js and splits inline bullets for metrics", () => {
    const analyze = createAtsAnalyzer(["React.js", "Node.js", "PostgreSQL", "Docker"]);
    const cv = [
      "Built applications with ReactJS, NodeJS, and Postgres.",
      "• Reduced p95 latency by 35% • Increased throughput by 2x • Led 5 engineers"
    ].join("\n");

    const result = analyze(cv);
    expect(result.matchedKeywords).toEqual(["React.js", "Node.js", "PostgreSQL"]);
    expect(result.missingKeywords).toEqual(["Docker"]);
    expect(result.quantifiedBulletCount).toBe(3);
  });

  it("weights Must-have skills 2x higher than Nice-to-have skills when jdText is provided", () => {
    const jd = [
      "Requirements: Must know React.js.",
      "Nice to have / Ưu tiên: Docker."
    ].join("\n");
    const analyze = createAtsAnalyzer(["React.js", "Docker"], jd);

    const onlyMustHave = analyze("Built scalable apps using React.js.");
    const onlyNiceToHave = analyze("Deployed apps using Docker.");

    // React.js (2/3 of 60 = 40) vs Docker (1/3 of 60 = 20)
    expect(onlyMustHave.breakdown.keywordScore).toBe(40);
    expect(onlyNiceToHave.breakdown.keywordScore).toBe(20);
    expect(onlyMustHave.breakdown.keywordScore).toBeGreaterThan(
      onlyNiceToHave.breakdown.keywordScore
    );
  });

  it("deduplicates target keywords by canonical alias group before scoring", () => {
    const analyze = createAtsAnalyzer(["React.js", "ReactJS", "Docker"]);
    const result = analyze("Built production apps with ReactJS.");

    // React.js & ReactJS share one canonical group, so 1/2 canonical skills match (30/60 pts)
    expect(result.matchedKeywords).toEqual(["React.js"]);
    expect(result.missingKeywords).toEqual(["Docker"]);
    expect(result.breakdown.keywordScore).toBe(30);
  });

  it("awards 0 keyword points when no target keywords are supplied", () => {
    const analyze = createAtsAnalyzer([]);
    const emptyResult = analyze("");

    expect(emptyResult.breakdown.keywordScore).toBe(0);
    expect(emptyResult.score).toBe(0);
  });
});
