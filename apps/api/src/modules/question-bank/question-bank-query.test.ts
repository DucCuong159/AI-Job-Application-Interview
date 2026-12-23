import { describe, expect, it } from "vitest";
import { buildQuestionBankWhere } from "./question-bank-query";

describe("buildQuestionBankWhere", () => {
  it("returns all questions when no taxonomy filter and includeGeneral=false", () => {
    expect(
      buildQuestionBankWhere({
        language: "ALL",
        includeGeneral: false,
        sort: "popular",
        page: 1,
        limit: 20,
      }),
    ).toEqual({});
  });

  it("filters ONLY general questions when no taxonomy filter and includeGeneral=true (Q6)", () => {
    expect(
      buildQuestionBankWhere({
        language: "VI",
        includeGeneral: true,
        sort: "popular",
        page: 1,
        limit: 20,
      }),
    ).toEqual({
      language: "VI",
      isGeneral: true,
    });
  });

  it("excludes general questions when taxonomy IS selected and includeGeneral=false (Q6)", () => {
    const where = buildQuestionBankWhere({
      roles: ["frontend_developer"],
      language: "ALL",
      includeGeneral: false,
      sort: "newest",
      page: 1,
      limit: 20,
    });

    expect(where).toEqual({
      AND: [
        { OR: [{ role: { in: ["frontend_developer"] } }] },
        { isGeneral: false },
      ],
    });
  });

  it("merges general questions when taxonomy IS selected and includeGeneral=true (Q6)", () => {
    const where = buildQuestionBankWhere({
      industryGroups: ["it"],
      disciplines: ["software_engineering"],
      roles: ["frontend_developer"],
      level: "MID",
      q: "React",
      language: "EN",
      includeGeneral: true,
      sort: "popular",
      page: 1,
      limit: 20,
    });

    expect(where).toEqual({
      language: "EN",
      level: "MID",
      AND: [
        {
          OR: [
            { industryGroup: { in: ["it"] } },
            { discipline: { in: ["software_engineering"] } },
            { role: { in: ["frontend_developer"] } },
            { isGeneral: true },
          ],
        },
        {
          OR: [
            { questionText: { contains: "React", mode: "insensitive" } },
            { companyName: { contains: "React", mode: "insensitive" } },
          ],
        },
      ],
    });
  });
});
