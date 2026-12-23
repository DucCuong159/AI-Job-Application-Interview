import { describe, expect, it } from "vitest";
import {
  classifyVaultScore,
  extractCvMetricHighlights,
  normalizeQuestionKey,
  resolveVaultLabelLanguage,
  VAULT_MAX_APPLICATIONS,
  vaultQuerySchema,
} from "../vault.schema";

describe("vaultQuerySchema", () => {
  it("defaults scope to weak and leaves applicationIds undefined when omitted", () => {
    const parsed = vaultQuerySchema.parse({});
    expect(parsed.scope).toBe("weak");
    expect(parsed.applicationIds).toBeUndefined();
  });

  it("trims, filters empty entries, deduplicates, and caps applicationIds at 20", () => {
    const ids = Array.from({ length: 25 }, (_, i) => `app_${i}`);
    const parsed = vaultQuerySchema.parse({
      applicationIds: `  app_0 , , app_1, ${ids.join(",")}  `,
      scope: "all",
    });

    expect(parsed.scope).toBe("all");
    expect(parsed.applicationIds).toHaveLength(VAULT_MAX_APPLICATIONS);
    expect(parsed.applicationIds?.[0]).toBe("app_0");
    expect(parsed.applicationIds?.[19]).toBe("app_19");
  });

  it("returns undefined for blank applicationIds string and empty array for oversized-only IDs", () => {
    const parsed = vaultQuerySchema.parse({ applicationIds: "  , ,  " });
    expect(parsed.applicationIds).toBeUndefined();

    const oversizedOnly = vaultQuerySchema.parse({ applicationIds: "a".repeat(101) });
    expect(oversizedOnly.applicationIds).toEqual([]);
  });

  it("rejects invalid scope values", () => {
    const result = vaultQuerySchema.safeParse({ scope: "invalid" });
    expect(result.success).toBe(false);
  });
});

describe("classifyVaultScore", () => {
  it("classifies boundary scores accurately", () => {
    expect(classifyVaultScore(0)).toBe("CRITICAL");
    expect(classifyVaultScore(49)).toBe("CRITICAL");
    expect(classifyVaultScore(50)).toBe("WEAK");
    expect(classifyVaultScore(69)).toBe("WEAK");
    expect(classifyVaultScore(70)).toBe("STRONG");
    expect(classifyVaultScore(100)).toBe("STRONG");
  });
});

describe("normalizeQuestionKey", () => {
  it("normalizes casing, punctuation, diacritics, and whitespace for exact-match deduplication", () => {
    expect(normalizeQuestionKey("  Giới thiệu bản thân?  ")).toBe(
      normalizeQuestionKey("giới thiệu bản thân"),
    );
    expect(normalizeQuestionKey("Tell me about yourself!!")).toBe(
      "tell me about yourself",
    );
    expect(normalizeQuestionKey("How   do you handle   conflicts?")).toBe(
      "how do you handle conflicts",
    );
    expect(normalizeQuestionKey("Explain C++ memory management?")).not.toBe(
      normalizeQuestionKey("Explain C# memory management?"),
    );
    expect(normalizeQuestionKey("Explain C++ memory management?")).not.toBe(
      normalizeQuestionKey("Explain C memory management?"),
    );
  });
});

describe("resolveVaultLabelLanguage", () => {
  it("picks the majority language and breaks ties with EN", () => {
    expect(resolveVaultLabelLanguage(["VI", "VI", "EN"])).toBe("VI");
    expect(resolveVaultLabelLanguage(["EN", "EN", "VI"])).toBe("EN");
    expect(resolveVaultLabelLanguage(["VI", "EN"])).toBe("EN");
    expect(resolveVaultLabelLanguage([])).toBe("EN");
  });
});

describe("extractCvMetricHighlights", () => {
  it("extracts quantified EN and VI bullets, strips markdown, deduplicates, and honors limit", () => {
    const cvEn = [
      "## EXPERIENCE",
      "- **Increased** conversion rate by 40% across **$2M** ad spend.",
      "- Optimized tree rendering from 10s to <1s for 7,000 nodes.",
      "- Collaborated with design and product teams weekly.",
      "- [Reduced API latency](https://example.com) by 350ms under 10k RPS.",
    ].join("\n");

    const cvVi = [
      "- Giảm 30% chi phí vận hành (tiết kiệm 500 triệu VND/năm).",
      "- Quản lý cây dữ liệu 7.000 nodes mượt mà trên trình duyệt.",
      "- Increased conversion rate by 40% across $2M ad spend.",
    ].join("\n");

    const highlights = extractCvMetricHighlights([cvEn, cvVi], 4);
    expect(highlights).toHaveLength(4);
    expect(highlights[0]).toBe("Increased conversion rate by 40% across $2M ad spend.");
    expect(highlights[1]).toBe("Optimized tree rendering from 10s to <1s for 7,000 nodes.");
    expect(highlights[2]).toBe("Reduced API latency by 350ms under 10k RPS.");
    expect(highlights[3]).toBe("Giảm 30% chi phí vận hành (tiết kiệm 500 triệu VND/năm).");
  });

  it("ignores bare years and phone/date lines", () => {
    const cv = [
      "# Nguyen Van A",
      "+84 901 234 567 | a@example.com",
      "Jan 2023 - Present",
      "University of Technology | 2017 - 2021",
      "- Delivered 3 enterprise modules ahead of schedule with 99.9% uptime.",
    ].join("\n");

    expect(extractCvMetricHighlights([cv])).toEqual([
      "Delivered 3 enterprise modules ahead of schedule with 99.9% uptime.",
    ]);
  });

  it("matches Vietnamese non-ASCII unit suffixes such as tỷ and lần", () => {
    const cvVi = [
      "- Tiết kiệm 2 tỷ đồng chi phí vận hành mỗi năm.",
      "- Quản lý ngân sách 5 tỷ VND/năm cho kênh digital.",
      "- Tăng tốc quy trình xử lý 3 lần so với quý trước.",
    ].join("\n");

    expect(extractCvMetricHighlights([cvVi])).toEqual([
      "Tiết kiệm 2 tỷ đồng chi phí vận hành mỗi năm.",
      "Quản lý ngân sách 5 tỷ VND/năm cho kênh digital.",
      "Tăng tốc quy trình xử lý 3 lần so với quý trước.",
    ]);
  });
});
