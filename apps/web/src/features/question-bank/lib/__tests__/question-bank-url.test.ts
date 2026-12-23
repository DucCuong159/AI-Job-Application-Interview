import { describe, expect, it } from "vitest";
import {
  buildActiveFilterChips,
  buildQuestionBankHref,
  clearAllQuestionBankFilters,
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
      round: "ALL",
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
      round: "HR_SCREENING",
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
      round: "HR_SCREENING",
      level: "MID",
      language: "EN",
      includeGeneral: true,
      sort: "newest",
      page: 2,
    });

    const href = buildQuestionBankHref(state);
    expect(href).toContain("q=React");
    expect(href).toContain("roles=frontend_developer%2Cbackend_developer");
    expect(href).toContain("round=HR_SCREENING");
    expect(href).toContain("general=1");
    expect(href).toContain("lang=EN");
    expect(href).toContain("sort=newest");
    expect(href).toContain("page=2");

    expect(buildQuestionBankHref({ ...state, language: "VI" })).not.toContain("lang=");

    const apiQs = toQuestionBankApiQueryString(state);
    expect(apiQs).toContain("includeGeneral=true");
    expect(apiQs).toContain("roundType=HR_SCREENING");
    expect(apiQs).not.toContain("language=");
    expect(apiQs).toContain("limit=20");
  });

  it("caps oversized q at 120 chars and falls back cleanly on invalid enums/page (including ALL)", () => {
    const parsed = parseQuestionBankSearchParams({
      q: "x".repeat(200),
      round: "INVALID_ROUND",
      level: "INVALID",
      lang: "ALL",
      sort: "random",
      page: "-5",
    });

    expect(parsed.q).toHaveLength(120);
    expect(parsed.round).toBe("ALL");
    expect(parsed.level).toBe("ALL");
    expect(parsed.language).toBe("VI");
    expect(parsed.sort).toBe("popular");
    expect(parsed.page).toBe(1);
  });

  it("builds removable active filter chips and clears all filters while keeping language & sort", () => {
    const state = parseQuestionBankSearchParams({
      q: "React",
      industryGroups: "it",
      disciplines: "software_engineering",
      roles: "frontend_developer",
      round: "CEO_EXECUTIVE",
      level: "FRESHER",
      lang: "EN",
      general: "1",
      sort: "newest",
      page: "3",
    });

    const chips = buildActiveFilterChips(state);
    expect(chips.map((c) => `${c.prefix}: ${c.value}`)).toEqual([
      "Từ khóa: React",
      "Vòng phỏng vấn: Vòng 3: CEO / Lãnh đạo",
      "Ngành nghề: CÔNG NGHỆ THÔNG TIN",
      "Ngành nghề: Software Engineering",
      "Ngành nghề: Frontend Developer",
      "Cấp độ kinh nghiệm: Mới tốt nghiệp",
      "Câu hỏi chung: Hiển thị",
    ]);

    const roundChip = chips.find((c) => c.prefix === "Vòng phỏng vấn");
    expect(roundChip?.nextState.round).toBe("ALL");
    expect(roundChip?.nextState.page).toBe(1);

    // Removing a single chip resets page to 1 and only removes that filter
    const roleChip = chips.find((c) => c.value === "Frontend Developer");
    expect(roleChip?.nextState.roles).toEqual([]);
    expect(roleChip?.nextState.industryGroups).toEqual(["it"]);
    expect(roleChip?.nextState.page).toBe(1);

    const generalChip = chips.find((c) => c.prefix === "Câu hỏi chung");
    expect(generalChip?.nextState.includeGeneral).toBe(false);
    expect(generalChip?.nextState.level).toBe("FRESHER");

    const cleared = clearAllQuestionBankFilters(state);
    expect(cleared).toEqual({
      q: "",
      industryGroups: [],
      disciplines: [],
      roles: [],
      round: "ALL",
      level: "ALL",
      language: "EN",
      includeGeneral: false,
      sort: "newest",
      page: 1,
    });
    expect(buildActiveFilterChips(cleared)).toEqual([]);
  });
});
