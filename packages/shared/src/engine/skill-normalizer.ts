import type { IndustryType } from "../constants/industries";
import { escapeRegex, normalizeForSearch } from "./text";

export type SkillPriority = "must_have" | "nice_to_have";

export interface SkillComparisonRow {
  skill: string;
  resumeCount: number;
  jdCount: number;
  matched: boolean;
  priority: SkillPriority;
}

interface SkillLexiconEntry {
  label: string;
  aliases: string[];
  industries?: IndustryType[];
}

const SKILL_LEXICON: ReadonlyArray<SkillLexiconEntry> = [
  // Software Engineering — Frontend / Web
  { label: "ReactJS", aliases: ["reactjs", "react.js", "react js", "react"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "TypeScript", aliases: ["typescript", "ts"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "JavaScript", aliases: ["javascript", "es6", "es2015+"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Next.js", aliases: ["next.js", "nextjs", "next js"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Vue.js", aliases: ["vue.js", "vuejs", "vue"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Angular", aliases: ["angular"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "HTML5", aliases: ["html5", "html"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "CSS3", aliases: ["css3", "css", "scss", "sass"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Tailwind CSS", aliases: ["tailwind css", "tailwindcss", "tailwind"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Redux Toolkit", aliases: ["redux toolkit", "redux"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Zustand", aliases: ["zustand"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "TanStack Query", aliases: ["tanstack query", "react query"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "GraphQL", aliases: ["graphql"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "RESTful APIs", aliases: ["restful apis", "restful api", "rest api", "rest apis"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "WebSocket", aliases: ["websocket", "websockets", "socket.io"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "WebRTC", aliases: ["webrtc"], industries: ["SOFTWARE_ENGINEERING"] },
  // Backend / DB / Infra / DevOps
  { label: "Node.js", aliases: ["node.js", "nodejs", "node js"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Express.js", aliases: ["express.js", "expressjs", "express"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "NestJS", aliases: ["nestjs", "nest.js"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Python", aliases: ["python"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Java", aliases: ["java"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Go", aliases: ["golang"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "PostgreSQL", aliases: ["postgresql", "postgres"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "MongoDB", aliases: ["mongodb", "mongo"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Redis", aliases: ["redis"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "SQL", aliases: ["sql"], industries: ["SOFTWARE_ENGINEERING", "FINANCE", "OPERATIONS"] },
  { label: "Prisma", aliases: ["prisma"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Docker", aliases: ["docker"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Kubernetes", aliases: ["kubernetes", "k8s"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "DevOps", aliases: ["devops"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "CI/CD", aliases: ["ci/cd", "cicd", "github actions"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Git", aliases: ["git", "github", "gitlab"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "AWS", aliases: ["aws", "amazon web services"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "GCP", aliases: ["gcp", "google cloud"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "CSP", aliases: ["csp", "content security policy"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Microservices", aliases: ["microservices"], industries: ["SOFTWARE_ENGINEERING"] },
  // Architecture / Testing / Engineering Practices
  { label: "Design patterns", aliases: ["design patterns", "design pattern"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Clean Architecture", aliases: ["clean architecture"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "SOLID", aliases: ["solid", "solid principles"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Code review", aliases: ["code review", "code reviews"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Unit testing", aliases: ["unit testing", "unit test", "jest", "vitest"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Integration testing", aliases: ["integration testing", "e2e testing", "playwright", "cypress"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "TDD", aliases: ["tdd", "test-driven development"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "System Design", aliases: ["system design"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Responsive Web Design", aliases: ["responsive web design", "responsive design"], industries: ["SOFTWARE_ENGINEERING"] },
  { label: "Performance Optimization", aliases: ["code splitting", "lazy loading", "memoization", "virtual scrolling", "core web vitals"], industries: ["SOFTWARE_ENGINEERING"] },
  // Agile / Cross-industry methodologies
  { label: "Agile", aliases: ["agile"], industries: ["SOFTWARE_ENGINEERING", "PRODUCT", "OPERATIONS"] },
  { label: "Scrum", aliases: ["scrum"], industries: ["SOFTWARE_ENGINEERING", "PRODUCT", "OPERATIONS"] },
  // Marketing
  { label: "SEO", aliases: ["seo", "search engine optimization"], industries: ["MARKETING"] },
  { label: "SEM", aliases: ["sem", "paid search"], industries: ["MARKETING"] },
  { label: "Google Analytics", aliases: ["google analytics", "ga4"], industries: ["MARKETING", "PRODUCT"] },
  { label: "Content Marketing", aliases: ["content marketing"], industries: ["MARKETING"] },
  { label: "Growth Marketing", aliases: ["growth marketing", "lifecycle marketing"], industries: ["MARKETING"] },
  { label: "ROAS", aliases: ["roas", "cac", "ltv"], industries: ["MARKETING"] },
  { label: "A/B Testing", aliases: ["a/b testing", "ab testing"], industries: ["MARKETING", "PRODUCT"] },
  // Sales
  { label: "CRM", aliases: ["crm", "salesforce", "hubspot"], industries: ["SALES", "MARKETING"] },
  { label: "B2B Sales", aliases: ["b2b", "enterprise sales", "account executive"], industries: ["SALES"] },
  { label: "Pipeline Management", aliases: ["pipeline", "sales pipeline", "lead generation"], industries: ["SALES"] },
  { label: "Negotiation", aliases: ["negotiation", "dam phan"], industries: ["SALES", "OPERATIONS"] },
  // Finance
  { label: "Financial Modeling", aliases: ["financial modeling", "valuation", "forecasting"], industries: ["FINANCE"] },
  { label: "IFRS", aliases: ["ifrs", "gaap", "accounting", "ke toan"], industries: ["FINANCE"] },
  { label: "Audit", aliases: ["audit", "kiem toan", "p&l"], industries: ["FINANCE"] },
  { label: "Excel", aliases: ["excel", "power bi", "tableau"], industries: ["FINANCE", "OPERATIONS", "PRODUCT", "MARKETING"] },
  // Product
  { label: "Product Roadmap", aliases: ["roadmap", "product roadmap", "prd"], industries: ["PRODUCT"] },
  { label: "User Research", aliases: ["user research", "usability testing", "figma"], industries: ["PRODUCT", "SOFTWARE_ENGINEERING"] },
  { label: "OKRs", aliases: ["okr", "okrs", "kpi", "kpis"], industries: ["PRODUCT", "MARKETING", "OPERATIONS", "HR"] },
  { label: "Stakeholder Management", aliases: ["stakeholder management", "stakeholders"], industries: ["PRODUCT", "OPERATIONS", "HR"] },
  // HR
  { label: "Talent Acquisition", aliases: ["talent acquisition", "recruiting", "tuyen dung"], industries: ["HR"] },
  { label: "HRIS", aliases: ["hris", "onboarding", "compensation", "c&b"], industries: ["HR"] },
  { label: "Performance Management", aliases: ["performance management", "employee engagement"], industries: ["HR"] },
  // Operations
  { label: "Supply Chain", aliases: ["supply chain", "logistics", "procurement", "inventory"], industries: ["OPERATIONS"] },
  { label: "Lean Six Sigma", aliases: ["lean", "six sigma", "sop", "kaizen"], industries: ["OPERATIONS"] },
  // Soft Skills (unified with Hard Skills)
  { label: "Mentoring", aliases: ["mentoring", "mentor", "coaching", "huong dan"] },
  { label: "Leadership", aliases: ["leadership", "team lead", "dan dat", "lanh dao"] },
  { label: "Communication", aliases: ["communication", "giao tiep", "presentation", "thuyet trinh"] },
  { label: "Problem Solving", aliases: ["problem solving", "problem-solving", "giai quyet van de"] },
  { label: "Collaboration", aliases: ["collaboration", "cross-functional", "teamwork", "lam viec nhom", "phoi hop"] },
  { label: "Project Management", aliases: ["project management", "quan ly du an", "jira"] },
  { label: "Time Management", aliases: ["time management", "quan ly thoi gian"] },
  { label: "Data Analysis", aliases: ["data analysis", "phan tich du lieu", "analytics"] }
];

const PROSE_STOPWORDS_NORMALIZED = new Set([
  // Vietnamese common prose tokens
  "ban", "yeu", "thich", "nghe", "mong", "muon", "phat", "trien", "san", "pham",
  "tren", "nen", "tang", "hien", "dai", "cong", "viec", "tim", "kiem", "ung", "vien",
  "kinh", "nghiem", "ky", "nang", "lam", "voi", "cho", "trong", "tai", "cac", "va",
  "cua", "de", "co", "the", "duoc", "se", "la", "moi", "tot", "hon", "nhu", "ve",
  "tu", "den", "khi", "ma", "hay", "hoac", "nhung", "vi", "theo", "thanh", "thao",
  "tham", "gia", "xay", "dung", "van", "hanh", "he", "thong", "doi", "ngu", "nhom",
  "trach", "nhiem", "yeu cau", "quyen loi", "mo ta", "vi tri", "cong ty", "chuyen",
  "mon", "kha", "giai", "quyet", "hoc", "hoi", "chu", "dong", "sang", "tao", "uu",
  "tien", "biet", "hieu", "nam", "vung", "tot nghiep", "dai hoc", "cao dang",
  // English common prose tokens
  "the", "and", "for", "with", "that", "this", "from", "will", "have", "your", "you",
  "are", "our", "work", "working", "team", "teams", "experience", "experienced",
  "skills", "skill", "years", "year", "role", "about", "required", "preferred",
  "ability", "strong", "looking", "seeking", "using", "used", "build", "building",
  "applications", "application", "app", "software", "product", "products", "system",
  "systems", "platform", "scalable", "enterprise", "modern", "solutions", "service",
  "services", "requirements", "responsibilities", "qualifications", "benefits",
  "candidate", "candidates", "engineer", "engineers", "developer", "senior", "junior",
  "lead", "manager", "implement", "design", "develop", "maintain", "optimize",
  "collaborate", "deliver", "delivery", "join", "well", "good", "great", "best",
  "new", "real", "high", "large", "based", "including", "related", "equivalent"
]);

const TECH_TOKEN_REGEX = /\b[A-Za-z][A-Za-z0-9.+#/-]{1,28}\b/g;
const EDGE_PUNCT_REGEX = /^[./-]+|[./-]+$/g;
const TECH_SYMBOL_REGEX = /[.#+/]/;
const TECH_ACRONYM_REGEX = /^[A-Z]{2,8}$/;
const TECH_CAMEL_REGEX = /[a-z][A-Z]/;

const ALIAS_LOOKUP = new Map<string, string[]>();
const CANONICAL_BY_ALIAS = new Map<string, string>();
const CACHED_REGEX_BY_KEY = new Map<string, RegExp>();

function buildAliasRegex(aliases: string[]): RegExp | null {
  if (aliases.length === 0) {
    return null;
  }
  const sorted = [...aliases].sort((a, b) => b.length - a.length);
  const alternation = sorted.map((item) => escapeRegex(item)).join("|");
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternation})(?![\\p{L}\\p{N}])`, "gu");
}

const COMPILED_LEXICON = SKILL_LEXICON.map((entry) => {
  const normalizedAliases = Array.from(
    new Set([entry.label, ...entry.aliases].map((item) => normalizeForSearch(item)).filter(Boolean))
  );
  const canonicalKey = normalizedAliases[0]!;
  const regex = buildAliasRegex(normalizedAliases);
  if (regex) {
    CACHED_REGEX_BY_KEY.set(canonicalKey, regex);
  }
  for (const alias of normalizedAliases) {
    ALIAS_LOOKUP.set(alias, normalizedAliases);
    CANONICAL_BY_ALIAS.set(alias, canonicalKey);
  }
  return {
    label: entry.label,
    industries: entry.industries,
    regex
  };
});

export function getCanonicalKey(skill: string): string {
  const normalized = normalizeForSearch(skill);
  return CANONICAL_BY_ALIAS.get(normalized) ?? normalized;
}

function getRegexForSkill(skill: string): RegExp | null {
  const normalized = normalizeForSearch(skill);
  if (!normalized) {
    return null;
  }
  const canonical = CANONICAL_BY_ALIAS.get(normalized) ?? normalized;
  const cached = CACHED_REGEX_BY_KEY.get(canonical);
  if (cached) {
    return cached;
  }
  const aliases = ALIAS_LOOKUP.get(normalized) ?? [normalized];
  const compiled = buildAliasRegex(aliases);
  if (compiled) {
    CACHED_REGEX_BY_KEY.set(canonical, compiled);
  }
  return compiled;
}

/**
 * Counts how many times a skill (or any of its known aliases like ReactJS <-> React.js)
 * appears in the provided text.
 */
export function countSkillOccurrences(text: string, skill: string): number {
  const regex = getRegexForSkill(skill);
  if (!regex) {
    return 0;
  }
  const normalizedText = normalizeForSearch(text);
  const matches = normalizedText.match(regex);
  return matches ? matches.length : 0;
}

/**
 * Filters out generic Vietnamese/English prose words and collapses duplicate aliases
 * while preserving the user's or AI's original skill casing.
 */
export function filterSkillKeywords(rawKeywords: string[]): string[] {
  const seenCanonical = new Set<string>();
  const filtered: string[] = [];

  for (const raw of rawKeywords) {
    const trimmed = raw.trim().replace(/^[,.;:•\-\s]+|[,.;:•\-\s]+$/g, "");
    if (trimmed.length < 2 || trimmed.length > 60) {
      continue;
    }

    const normalized = normalizeForSearch(trimmed);
    if (!normalized) {
      continue;
    }

    const isKnownSkill = ALIAS_LOOKUP.has(normalized);
    if (!isKnownSkill) {
      if (PROSE_STOPWORDS_NORMALIZED.has(normalized)) {
        continue;
      }
      const words = normalized.split(" ");
      if (words.length > 4 || words.every((w) => PROSE_STOPWORDS_NORMALIZED.has(w))) {
        continue;
      }
    }

    const canonical = getCanonicalKey(trimmed);
    if (seenCanonical.has(canonical)) {
      continue;
    }

    seenCanonical.add(canonical);
    filtered.push(trimmed);
  }

  return filtered;
}

/**
 * Extracts concrete hard and soft skills from JD or CV text (supports EN, VI, and mixed EN+VI).
 */
export function extractSkillsFromText(
  text: string,
  industry?: IndustryType,
  limit = 30
): string[] {
  const normalizedText = normalizeForSearch(text);
  const scored: Array<{ label: string; count: number; priority: number }> = [];

  for (const entry of COMPILED_LEXICON) {
    if (!entry.regex) {
      continue;
    }

    const matches = normalizedText.match(entry.regex);
    if (matches && matches.length > 0) {
      const industryBonus =
        industry && entry.industries?.includes(industry) ? 1 : 0;
      scored.push({
        label: entry.label,
        count: matches.length,
        priority: industryBonus
      });
    }
  }

  // Fallback for domain terms with tech casing (e.g. GraphQL, NestJS, CI/CD, SaaS) not in lexicon
  const techTokens = text.match(TECH_TOKEN_REGEX) ?? [];
  const seen = new Set(scored.map((item) => getCanonicalKey(item.label)));

  for (const token of techTokens) {
    const clean = token.replace(EDGE_PUNCT_REGEX, "");
    const hasSpecialTechShape =
      TECH_SYMBOL_REGEX.test(clean) ||
      TECH_ACRONYM_REGEX.test(clean) ||
      TECH_CAMEL_REGEX.test(clean);

    if (!hasSpecialTechShape) {
      continue;
    }

    const normalized = normalizeForSearch(clean);
    if (!normalized || PROSE_STOPWORDS_NORMALIZED.has(normalized)) {
      continue;
    }

    const canonical = getCanonicalKey(clean);
    if (seen.has(canonical)) {
      continue;
    }

    const count = countSkillOccurrences(text, clean);
    if (count > 0) {
      seen.add(canonical);
      scored.push({ label: clean, count, priority: 0 });
    }
  }

  return scored
    .sort((a, b) => b.priority - a.priority || b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit)
    .map((item) => item.label);
}

const NICE_TO_HAVE_SECTION_REGEX =
  /\b(nice to have|nice-to-have|preferred|plus|bonus|advantage|optional|desirable|uu tien|loi the|diem cong|khong bat buoc)\b/i;

const MUST_HAVE_SECTION_REGEX =
  /\b(must have|must-have|required|requirements|qualifications|bat buoc|yeu cau)\b/i;

/**
 * Classifies each target skill as `must_have` or `nice_to_have` based on JD section
 * headings and inline cues (e.g. "Nice to have", "Preferred", "Ưu tiên", "Lợi thế").
 * If a skill appears in both required and preferred contexts, `must_have` wins.
 */
export function classifySkillPriorities(
  skills: ReadonlyArray<string>,
  jdText: string
): Map<string, SkillPriority> {
  const result = new Map<string, SkillPriority>();
  const lines = jdText.split(/\r?\n/);
  let sectionPriority: SkillPriority = "must_have";

  const seenInMustHave = new Set<string>();
  const seenInNiceToHave = new Set<string>();

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const normalizedLine = normalizeForSearch(trimmed);
    const isShortHeading = trimmed.length <= 80 && !trimmed.startsWith("-");

    if (isShortHeading && NICE_TO_HAVE_SECTION_REGEX.test(normalizedLine)) {
      sectionPriority = "nice_to_have";
    } else if (isShortHeading && MUST_HAVE_SECTION_REGEX.test(normalizedLine)) {
      sectionPriority = "must_have";
    }

    const linePriority: SkillPriority = NICE_TO_HAVE_SECTION_REGEX.test(normalizedLine)
      ? "nice_to_have"
      : sectionPriority;

    for (const skill of skills) {
      if (countSkillOccurrences(trimmed, skill) > 0) {
        if (linePriority === "must_have") {
          seenInMustHave.add(skill);
        } else {
          seenInNiceToHave.add(skill);
        }
      }
    }
  }

  for (const skill of skills) {
    if (seenInNiceToHave.has(skill) && !seenInMustHave.has(skill)) {
      result.set(skill, "nice_to_have");
    } else {
      result.set(skill, "must_have");
    }
  }

  return result;
}

/**
 * Compares target JD skills against CV & JD occurrences, placing missing Must-have skills first.
 */
export function compareSkills(
  skills: string[],
  cvText: string,
  jdText: string
): SkillComparisonRow[] {
  const uniqueSkills = filterSkillKeywords(skills);
  const priorities = classifySkillPriorities(uniqueSkills, jdText);

  const rows: SkillComparisonRow[] = uniqueSkills.map((skill) => {
    const resumeCount = countSkillOccurrences(cvText, skill);
    const jdCount = countSkillOccurrences(jdText, skill);
    return {
      skill,
      resumeCount,
      jdCount,
      matched: resumeCount > 0,
      priority: priorities.get(skill) ?? "must_have"
    };
  });

  return rows.sort((a, b) => {
    if (a.matched !== b.matched) {
      return a.matched ? 1 : -1;
    }
    if (a.priority !== b.priority) {
      return a.priority === "must_have" ? -1 : 1;
    }
    if (b.jdCount !== a.jdCount) {
      return b.jdCount - a.jdCount;
    }
    return b.resumeCount - a.resumeCount || a.skill.localeCompare(b.skill);
  });
}
