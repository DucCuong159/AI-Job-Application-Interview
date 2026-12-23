import { describe, expect, it } from "vitest";
import {
  buildQuestionBankHref,
  parseQuestionBankSearchParams,
  toQuestionBankApiQueryString,
} from "../question-bank-url";

describe("question-bank-url", () => {
  it("parses default params cleanly with VI default display language", () => {
    expect(parseQuestionBankSearchParams({})).toEqual({
      q: "",
      industryGroups: [],
      disciplines: [],
      roles: [],
      level: "ALL",
      language: "VI",
      includeGeneral: false,
      sort: "popular",
      page: 1,
    });
  });

  it("round-trips filters through URL and omits language from API query string", () => {
    const state = parseQuestionBankSearchParams({
      q: "React",
      industryGroups: "it",
      disciplines: "software_engineering",
      roles: "frontend_developer,backend_developer",
      level: "MID",
      lang: "EN",
      general: "1",
      sort: "newest",
      page: "2",
    });

    expect(state).toEqual({
      q: "React",
      industryGroups: ["it"],
      disciplines: ["software_engineering"],
      roles: ["frontend_developer", "backend_developer"],
      level: "MID",
      language: "EN",
      includeGeneral: true,
      sort: "newest",
      page: 2,
    });

    const href = buildQuestionBankHref(state);
    expect(href).toContain("q=React");
    expect(href).toContain("roles=frontend_developer%2Cbackend_developer");
    expect(href).toContain("general=1");
    expect(href).toContain("lang=EN");
    expect(href).toContain("sort=newest");
    expect(href).toContain("page=2");

    expect(buildQuestionBankHref({ ...state, language: "VI" })).not.toContain("lang=");

    const apiQs = toQuestionBankApiQueryString(state);
    expect(apiQs).toContain("includeGeneral=true");
    expect(apiQs).not.toContain("language=");
    expect(apiQs).toContain("limit=20");
  });

  it("caps oversized q at 120 chars and falls back cleanly on invalid enums/page (including ALL)", () => {
    const parsed = parseQuestionBankSearchParams({
      q: "x".repeat(200),
      level: "INVALID",
      lang: "ALL",
      sort: "random",
      page: "-5",
    });

    expect(parsed.q).toHaveLength(120);
    expect(parsed.level).toBe("ALL");
    expect(parsed.language).toBe("VI");
    expect(parsed.sort).toBe("popular");
    expect(parsed.page).toBe(1);
  });
});
