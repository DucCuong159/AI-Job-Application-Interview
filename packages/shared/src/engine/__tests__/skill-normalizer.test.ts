import { describe, expect, it } from "vitest";
import {
  compareSkills,
  countSkillOccurrences,
  extractSkillsFromText,
  filterSkillKeywords
} from "../skill-normalizer";

describe("skill-normalizer", () => {
  it("matches aliases cleanly across ReactJS/React.js, Node.js/NodeJS, TailwindCSS, and Postgres", () => {
    const cvText = `
      Senior Frontend Developer skilled in ReactJS, NodeJS, TailwindCSS, and Postgres.
      Also used ReactJS for enterprise dashboards and CI/CD pipelines.
    `;

    expect(countSkillOccurrences(cvText, "React.js")).toBe(2);
    expect(countSkillOccurrences(cvText, "Node.js")).toBe(1);
    expect(countSkillOccurrences(cvText, "Tailwind CSS")).toBe(1);
    expect(countSkillOccurrences(cvText, "PostgreSQL")).toBe(1);
    expect(countSkillOccurrences(cvText, "CI/CD")).toBe(1);
    expect(countSkillOccurrences(cvText, "Java")).toBe(0);
  });

  it("blocks generic Vietnamese and English prose words while keeping real skills", () => {
    const filtered = filterSkillKeywords([
      "Bạn",
      "yêu",
      "thích",
      "nghệ",
      "mong",
      "muốn",
      "phát",
      "triển",
      "sản",
      "trên",
      "nền",
      "seeking",
      "using",
      "applications",
      "React.js",
      "ReactJS",
      "Docker",
      "Agile",
      "Code review"
    ]);

    expect(filtered).toEqual(["React.js", "Docker", "Agile", "Code review"]);
  });

  it("extracts real hard and soft skills from Vietnamese JD with embedded English skills", () => {
    const jdVi = `
      Bạn yêu thích công nghệ và mong muốn phát triển sản phẩm web trên nền tảng hiện đại?
      Yêu cầu:
      - Thành thạo ReactJS, TypeScript, Next.js, Tailwind CSS và RESTful APIs.
      - Có kinh nghiệm làm việc với Node.js, Docker, Git, Agile / Scrum và Code review.
      - Kỹ năng giao tiếp, giải quyết vấn đề và mentoring thành viên mới.
    `;

    const extracted = extractSkillsFromText(jdVi, "SOFTWARE_ENGINEERING");
    const lower = extracted.map((item) => item.toLowerCase());

    expect(lower).toContain("reactjs");
    expect(lower).toContain("typescript");
    expect(lower).toContain("next.js");
    expect(lower).toContain("docker");
    expect(lower).toContain("agile");
    expect(lower).toContain("scrum");
    expect(lower).not.toContain("bạn");
    expect(lower).not.toContain("yêu");
    expect(lower).not.toContain("thích");
    expect(lower).not.toContain("phát");
    expect(lower).not.toContain("triển");
  });

  it("compares resume vs JD counts, classifies Must-have vs Nice-to-have, and sorts missing Must-have first", () => {
    const cv = "Worked with TypeScript, TypeScript, Code review, Design patterns.";
    const jd = [
      "Requirements (Must-have): GraphQL, Design patterns, TypeScript, Code review.",
      "Nice to have: Docker is a plus."
    ].join("\n");

    const rows = compareSkills(
      ["TypeScript", "Code review", "Design patterns", "GraphQL", "Docker"],
      cv,
      jd
    );

    expect(rows.slice(0, 2).map((row) => row.skill)).toEqual(["GraphQL", "Docker"]);
    expect(rows[0]).toEqual({
      skill: "GraphQL",
      resumeCount: 0,
      jdCount: 1,
      matched: false,
      priority: "must_have"
    });
    expect(rows[1]).toEqual({
      skill: "Docker",
      resumeCount: 0,
      jdCount: 1,
      matched: false,
      priority: "nice_to_have"
    });
    expect(rows.find((row) => row.skill === "TypeScript")).toEqual({
      skill: "TypeScript",
      resumeCount: 2,
      jdCount: 1,
      matched: true,
      priority: "must_have"
    });
  });
});
