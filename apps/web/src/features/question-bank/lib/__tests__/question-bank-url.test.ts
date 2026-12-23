import { describe, expect, it } from "vitest";
import {
  buildQuestionBankHref,
  parseQuestionBankSearchParams,
  toQuestionBankApiQueryString,
} from "../question-bank-url";

describe("question-bank-url", () => {
  it("parses default params cleanly", () => {
    expect(parseQuestionBankSearchParams({})).toEqual({
      q: "",
      industryGroups: [],
      disciplines: [],
      roles: [],
      level: "ALL",
      language: "ALL",
      includeGeneral: false,
      sort: "popular",
      page: 1,
    });
  });

  it("round-trips filters through URL and API query strings", () => {
    const state = parseQuestionBankSearchParams({
      q: "React",
      industryGroups: "it",
      disciplines: "software_engineering",
      roles: "frontend_developer,backend_developer",
      level: "MID",
      lang: "VI",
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
      language: "VI",
      includeGeneral: true,
      sort: "newest",
      page: 2,
    });

    const href = buildQuestionBankHref(state);
    expect(href).toContain("q=React");
    expect(href).toContain("roles=frontend_developer%2Cbackend_developer");
    expect(href).toContain("general=1");
    expect(href).toContain("lang=VI");
    expect(href).toContain("sort=newest");
    expect(href).toContain("page=2");

    const apiQs = toQuestionBankApiQueryString(state);
    expect(apiQs).toContain("includeGeneral=true");
    expect(apiQs).toContain("language=VI");
    expect(apiQs).toContain("limit=20");
  });

  it("caps oversized q at 120 chars and falls back cleanly on invalid enums/page", () => {
    const parsed = parseQuestionBankSearchParams({
      q: "x".repeat(200),
      level: "INVALID",
      lang: "FR",
      sort: "random",
      page: "-5",
    });

    expect(parsed.q).toHaveLength(120);
    expect(parsed.level).toBe("ALL");
    expect(parsed.language).toBe("ALL");
    expect(parsed.sort).toBe("popular");
    expect(parsed.page).toBe(1);
  });
});
