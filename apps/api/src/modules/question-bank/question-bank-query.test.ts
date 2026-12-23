import { describe, expect, it } from "vitest";
import { buildQuestionBankWhere } from "./question-bank-query";

describe("buildQuestionBankWhere", () => {
  it("returns all questions when no taxonomy filter and includeGeneral=false", () => {
    expect(
      buildQuestionBankWhere({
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
        includeGeneral: true,
        sort: "popular",
        page: 1,
        limit: 20,
      }),
    ).toEqual({
      isGeneral: true,
    });
  });

  it("excludes general questions when taxonomy IS selected and includeGeneral=false (Q6)", () => {
    const where = buildQuestionBankWhere({
      roles: ["frontend_developer"],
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

  it("merges general questions and searches both VI/EN text plus companyName (Q6)", () => {
    const where = buildQuestionBankWhere({
      industryGroups: ["it"],
      disciplines: ["software_engineering"],
      roles: ["frontend_developer"],
      roundType: "SPECIALIST_TECHNICAL",
      level: "MID",
      q: "React",
      includeGeneral: true,
      sort: "popular",
      page: 1,
      limit: 20,
    });

    expect(where).toEqual({
      roundType: "SPECIALIST_TECHNICAL",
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
            { questionTextVi: { contains: "React", mode: "insensitive" } },
            { questionTextEn: { contains: "React", mode: "insensitive" } },
            { companyName: { contains: "React", mode: "insensitive" } },
          ],
        },
      ],
    });
  });
});
