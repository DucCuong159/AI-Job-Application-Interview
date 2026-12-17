import { countWords, escapeRegex, normalizeForSearch, stripMarkdown } from "./text";

export type DiagnosticStatus = "pass" | "warn" | "fail";

export interface SearchabilitySubItem {
  label: string;
  status: "pass" | "fail";
}

export interface SearchabilityCheck {
  id:
    | "contact"
    | "sections"
    | "job_title"
    | "seniority"
    | "dates"
    | "education"
    | "certifications_languages";
  category: string;
  status: "pass" | "fail";
  summary: string;
  details: SearchabilitySubItem[];
  tip?: string;
}

export interface SearchabilityReport {
  passedCount: number;
  totalCount: number;
  checks: SearchabilityCheck[];
}

export interface RecruiterTipItem {
  id:
    | "summary"
    | "job_level"
    | "measurable_results"
    | "resume_tone"
    | "web_presence"
    | "word_count"
    | "career_gap"
    | "spelling_punctuation";
  category: string;
  status: DiagnosticStatus;
  message: string;
}

export interface RecruiterTipsReport {
  passedCount: number;
  totalCount: number;
  items: RecruiterTipItem[];
}

const EMAIL_REGEX = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE_REGEX = /(?:\+?\d[\d\s().-]{7,}\d)/;
const LOCATION_REGEX =
  /\b(hanoi|ha noi|ho chi minh|hcm|saigon|da nang|vietnam|viet nam|singapore|united states|usa|uk|canada|australia|remote|district\s+\d+|quan\s+\d+|address|dia chi|location)\b/i;

const EDUCATION_SECTION_REGEX =
  /\b(education|hoc van|trinh do|bang cap|university|college|dai hoc|bachelor|master|phd|engineer's degree|b\.s\.|b\.a\.|m\.s\.)\b/i;
const EXPERIENCE_SECTION_REGEX =
  /\b(work experience|experience|work history|employment|kinh nghiem|kinh nghiem lam viec|personal projects|projects|du an)\b/i;
const SKILLS_SECTION_REGEX =
  /\b(skills|technical skills|core competencies|ky nang|ky nang chuyen mon)\b/i;
const SUMMARY_SECTION_REGEX =
  /\b(summary|professional summary|profile|about me|objective|muc tieu|muc tieu nghe nghiep|tom tat|gioi thieu)\b/i;

const DATE_FORMATS_REGEX =
  /(?:\b(?:0?[1-9]|1[0-2])[/-](?:19|20)\d{2}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(?:19|20)\d{2}\b|\b(?:19|20)\d{2}\s*[-–]\s*(?:(?:19|20)\d{2}|present|now|current|hien tai|nay)\b)/i;

const QUANTIFIED_METRIC_REGEX =
  /(?:\d+(?:[.,]\d+)?\s*%|\$\s*\d+|\b\d+(?:[.,]\d+)?\s*(?:x|k|m|b|\+|ms|s|hours?|hrs?|minutes?|mins?|users?|clients?|customers?|projects?|team|members?|engineers?|years?|months?|nam|thang|nguoi|du an|records?|assets?)\b)/i;

const BUZZWORD_CLICHES = [
  "hardworking",
  "self-starter",
  "team player",
  "go-getter",
  "synergy",
  "think outside the box",
  "detail-oriented",
  "cham chi",
  "nhiet huyet",
  "chiu ap luc cao"
];

const WEB_PRESENCE_REGEX =
  /(?:https?:\/\/[^\s]+|(?:linkedin\.com|github\.com|gitlab\.com|behance\.net|dribbble\.com|portfolio)[^\s]*)/i;

const YEARS_EXPERIENCE_REGEX =
  /(\d+)\s*\+?\s*(?:-\s*\d+\s*)?(?:years?|yrs?|nam)\b(?:\s+of)?(?:\s+experience|\s+kinh nghiem)?/gi;

const CERT_LANGUAGE_ENTRIES: ReadonlyArray<{ label: string; aliases: string[] }> = [
  { label: "JLPT", aliases: ["jlpt", "n1", "n2", "n3"] },
  { label: "TOPIK", aliases: ["topik"] },
  { label: "HSK", aliases: ["hsk"] },
  { label: "AWS", aliases: ["aws certified", "aws solutions architect", "aws developer", "aws"] },
  { label: "Azure", aliases: ["azure certified", "microsoft certified", "az-900", "az-104", "az-204"] },
  { label: "GCP", aliases: ["google cloud certified", "gcp certified"] },
  { label: "PMP", aliases: ["pmp"] },
  { label: "CFA", aliases: ["cfa"] },
  { label: "CPA", aliases: ["cpa", "gpa"] },
  { label: "ISTQB", aliases: ["istqb"] },
  { label: "Scrum Master", aliases: ["scrum master", "csm", "psm"] }
];

type CefrCode = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

interface EnglishCertMatch {
  exam: string;
  label: string;
  cefr: CefrCode;
  rank: number;
}

const CEFR_RANK: Record<CefrCode, number> = {
  A1: 1,
  A2: 2,
  B1: 3,
  B2: 4,
  C1: 5,
  C2: 6
};

function cefrFromIelts(score: number): CefrCode {
  if (score >= 8.5) return "C2";
  if (score >= 7.0) return "C1";
  if (score >= 5.5) return "B2";
  if (score >= 4.0) return "B1";
  return "A2";
}

function cefrFromToeic(score: number): CefrCode {
  if (score >= 945) return "C1";
  if (score >= 785) return "B2";
  if (score >= 550) return "B1";
  if (score >= 225) return "A2";
  return "A1";
}

function cefrFromToeflIbt(score: number): CefrCode {
  if (score >= 95) return "C1";
  if (score >= 72) return "B2";
  if (score >= 42) return "B1";
  return "A2";
}

function cefrFromVstepScore(score: number): CefrCode {
  if (score >= 8.5) return "C1";
  if (score >= 6.0) return "B2";
  return "B1";
}

function cefrFromAptisScore(score: number): CefrCode {
  if (score >= 160) return "C1";
  if (score >= 120) return "B2";
  if (score >= 51) return "B1";
  return "A2";
}

function extractHighestEnglishCert(normalizedText: string): EnglishCertMatch | null {
  const matches: EnglishCertMatch[] = [];

  const pushMatch = (exam: string, label: string, cefr: CefrCode) => {
    matches.push({ exam, label, cefr, rank: CEFR_RANK[cefr] });
  };

  for (const m of normalizedText.matchAll(/\bielts\b(?:\s*(?:band|score|>=|:)?\s*(\d+(?:\.\d+)?))?/g)) {
    const score = m[1] ? Number(m[1]) : null;
    const cefr = score !== null && score >= 1 && score <= 9 ? cefrFromIelts(score) : "B2";
    pushMatch("IELTS", score !== null ? `IELTS ${score}` : "IELTS", cefr);
  }

  for (const m of normalizedText.matchAll(/\btoeic\b(?:\s*(?:score|>=|:)?\s*(\d{3,4}))?/g)) {
    const score = m[1] ? Number(m[1]) : null;
    const cefr = score !== null && score >= 100 && score <= 990 ? cefrFromToeic(score) : "B1";
    pushMatch("TOEIC", score !== null ? `TOEIC ${score}` : "TOEIC", cefr);
  }

  for (const m of normalizedText.matchAll(/\btoefl\b(?:\s*(?:ibt)?\s*(?:score|>=|:)?\s*(\d{2,3}))?/g)) {
    const score = m[1] ? Number(m[1]) : null;
    const cefr = score !== null && score >= 20 && score <= 120 ? cefrFromToeflIbt(score) : "B2";
    pushMatch("TOEFL", score !== null ? `TOEFL ${score}` : "TOEFL", cefr);
  }

  for (const m of normalizedText.matchAll(
    /\bvstep\b(?:\s*(?:level|bac)?\s*(a1|a2|b1|b2|c1|c2|\d+(?:\.\d+)?))?/g
  )) {
    const raw = m[1]?.toUpperCase();
    if (raw && raw in CEFR_RANK) {
      pushMatch("VSTEP", `VSTEP ${raw}`, raw as CefrCode);
    } else if (raw && Number.isFinite(Number(raw))) {
      const score = Number(raw);
      pushMatch("VSTEP", `VSTEP ${score}`, cefrFromVstepScore(score));
    } else {
      pushMatch("VSTEP", "VSTEP", "B1");
    }
  }

  for (const m of normalizedText.matchAll(
    /\baptis\b(?:\s*(?:level|cefr)?\s*(a1|a2|b1|b2|c1|c2|\d{2,3}))?/g
  )) {
    const raw = m[1]?.toUpperCase();
    if (raw && raw in CEFR_RANK) {
      pushMatch("APTIS", `APTIS ${raw}`, raw as CefrCode);
    } else if (raw && Number.isFinite(Number(raw))) {
      const score = Number(raw);
      pushMatch("APTIS", `APTIS ${score}`, cefrFromAptisScore(score));
    } else {
      pushMatch("APTIS", "APTIS", "B1");
    }
  }

  const cambridgeMap: Array<[RegExp, string, CefrCode]> = [
    [/\bcpe\b/, "Cambridge CPE", "C2"],
    [/\bcae\b/, "Cambridge CAE", "C1"],
    [/\bfce\b/, "Cambridge FCE", "B2"],
    [/\bpet\b/, "Cambridge PET", "B1"]
  ];
  for (const [pattern, label, cefr] of cambridgeMap) {
    if (pattern.test(normalizedText)) {
      pushMatch("Cambridge", label, cefr);
    }
  }

  for (const m of normalizedText.matchAll(
    /\b(?:english|tieng anh|cefr|vstep|aptis|trinh do|level)\b[^.\n]{0,28}\b(a1|a2|b1|b2|c1|c2)\b/g
  )) {
    const cefr = m[1]!.toUpperCase() as CefrCode;
    const exam = normalizedText.includes("vstep")
      ? "VSTEP"
      : normalizedText.includes("aptis")
        ? "APTIS"
        : "CEFR";
    pushMatch(exam, `${exam} ${cefr}`, cefr);
  }

  for (const m of normalizedText.matchAll(
    /\b(a1|a2|b1|b2|c1|c2)\b\s*(?:level)?\s*(?:\(\s*)?(?:vstep|aptis|cefr|english|tieng anh)\b/g
  )) {
    const cefr = m[1]!.toUpperCase() as CefrCode;
    const exam = normalizedText.includes("vstep")
      ? "VSTEP"
      : normalizedText.includes("aptis")
        ? "APTIS"
        : "CEFR";
    pushMatch(exam, `${exam} ${cefr}`, cefr);
  }

  if (matches.length > 0) {
    return matches.sort((a, b) => b.rank - a.rank)[0]!;
  }

  if (/\b(english|tieng anh)\b/.test(normalizedText)) {
    return { exam: "English", label: "English", cefr: "B1", rank: CEFR_RANK.B1 };
  }

  return null;
}

const SENIORITY_LEVELS: ReadonlyArray<{ level: number; label: string; patterns: RegExp[] }> = [
  { level: 0, label: "Intern / Fresher", patterns: [/\b(intern|fresher|thuc tap|trainee)\b/] },
  { level: 1, label: "Junior", patterns: [/\b(junior|jr)\b/] },
  { level: 2, label: "Mid-level", patterns: [/\b(mid-level|mid level|middle)\b/] },
  { level: 3, label: "Senior", patterns: [/\b(senior|sr|cao cap)\b/] },
  {
    level: 4,
    label: "Lead / Principal / Manager",
    patterns: [/\b(lead|leader|staff|principal|manager|truong nhom|truong phong|architect)\b/]
  }
];

const COMMON_TYPOS_REGEX =
  /\b(experiance|recieve|managment|succesful|developement|enviroment|seperate|occured|untill|refrence|acheive|definately|occurence|responsiblity|teh|ki nang|kinh ngiem)\b/gi;
const REPEATED_WORD_REGEX =
  /\b(the|and|to|in|for|with|of|on|a|an|va|cua|la|cho|trong)\s+\1\b/gi;
const SPACE_BEFORE_PUNCT_REGEX = /[^\s]\s+[,.;:!?](?!\w)/g;
const MISSING_SPACE_AFTER_PERIOD_REGEX = /[a-zà-ỹ]{3,}\.[A-ZÀ-Ỹ][a-zà-ỹ]{2,}/g;

function detectSeniorityLevel(normalizedText: string): { level: number; label: string } | null {
  let detected: { level: number; label: string } | null = null;
  for (const entry of SENIORITY_LEVELS) {
    if (entry.patterns.some((p) => p.test(normalizedText))) {
      if (!detected || entry.level > detected.level) {
        detected = { level: entry.level, label: entry.label };
      }
    }
  }
  return detected;
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12
};

function parseYearMonthToken(token: string): number | null {
  const clean = normalizeForSearch(token).trim();
  if (/^(present|now|current|hien tai|nay)$/.test(clean)) {
    const now = new Date();
    return now.getFullYear() * 12 + (now.getMonth() + 1);
  }
  const mmYyyy = clean.match(/^(\d{1,2})[/-](\d{4})$/);
  if (mmYyyy) {
    const m = Number(mmYyyy[1]);
    const y = Number(mmYyyy[2]);
    if (m >= 1 && m <= 12 && y >= 1980 && y <= 2040) {
      return y * 12 + m;
    }
  }
  const monYyyy = clean.match(/^([a-z]+)\s+(\d{4})$/);
  if (monYyyy) {
    const m = MONTH_NAME_MAP[monYyyy[1]!];
    const y = Number(monYyyy[2]);
    if (m && y >= 1980 && y <= 2040) {
      return y * 12 + m;
    }
  }
  return null;
}

const EXPERIENCE_DATE_RANGE_REGEX =
  /((?:0?[1-9]|1[0-2])[/-](?:19|20)\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(?:19|20)\d{2})\s*[-–]\s*((?:0?[1-9]|1[0-2])[/-](?:19|20)\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(?:19|20)\d{2}|present|now|current|hien tai|nay)/gi;

function detectCareerGaps(cvText: string): {
  intervalCount: number;
  largestGapMonths: number;
  gapPeriod: string | null;
} {
  const lines = cvText.split(/\r?\n/);
  let inExperience = false;
  let sawExperienceHeading = false;
  const intervals: Array<{ start: number; end: number }> = [];

  for (const rawLine of lines) {
    const norm = normalizeForSearch(rawLine);
    if (!norm) continue;

    if (
      rawLine.length <= 80 &&
      /^(?:#{1,3}\s+)?(?:work experience|experience|employment history|kinh nghiem lam viec|kinh nghiem)\b/.test(
        norm
      )
    ) {
      inExperience = true;
      sawExperienceHeading = true;
      continue;
    }
    if (
      rawLine.length <= 80 &&
      /^(?:#{1,3}\s+)?(?:education|hoc van|personal projects|projects|du an|certifications|chung chi|skills|ky nang)\b/.test(
        norm
      )
    ) {
      inExperience = false;
      continue;
    }

    if (sawExperienceHeading && !inExperience) continue;
    if (/\b(university|college|dai hoc|bachelor|master|hust|degree)\b/.test(norm)) continue;

    for (const match of norm.matchAll(EXPERIENCE_DATE_RANGE_REGEX)) {
      const start = parseYearMonthToken(match[1]!);
      const end = parseYearMonthToken(match[2]!);
      if (start !== null && end !== null && end >= start) {
        intervals.push({ start, end });
      }
    }
  }

  if (intervals.length < 2) {
    return { intervalCount: intervals.length, largestGapMonths: 0, gapPeriod: null };
  }

  intervals.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Array<{ start: number; end: number }> = [intervals[0]!];
  for (let i = 1; i < intervals.length; i += 1) {
    const prev = merged[merged.length - 1]!;
    const curr = intervals[i]!;
    if (curr.start <= prev.end + 1) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }

  let largestGapMonths = 0;
  let gapPeriod: string | null = null;
  const formatYm = (total: number): string => {
    const y = Math.floor((total - 1) / 12);
    const m = ((total - 1) % 12) + 1;
    return `${String(m).padStart(2, "0")}/${y}`;
  };

  for (let i = 1; i < merged.length; i += 1) {
    const gap = merged[i]!.start - merged[i - 1]!.end;
    if (gap > largestGapMonths) {
      largestGapMonths = gap;
      gapPeriod = `${formatYm(merged[i - 1]!.end)} – ${formatYm(merged[i]!.start)}`;
    }
  }

  return { intervalCount: merged.length, largestGapMonths, gapPeriod };
}

function detectSpellingAndPunctuationIssues(cvText: string): string[] {
  const plain = stripMarkdown(cvText);
  const issues: string[] = [];

  for (const match of plain.matchAll(COMMON_TYPOS_REGEX)) {
    issues.push(`Possible typo: "${match[0]}"`);
  }
  for (const match of plain.matchAll(REPEATED_WORD_REGEX)) {
    issues.push(`Repeated word: "${match[0]}"`);
  }
  for (const match of plain.matchAll(SPACE_BEFORE_PUNCT_REGEX)) {
    issues.push(`Extra space before punctuation: "${match[0].trim()}"`);
  }
  for (const match of plain.matchAll(MISSING_SPACE_AFTER_PERIOD_REGEX)) {
    issues.push(`Missing space after period: "${match[0]}"`);
  }

  for (const line of plain.split(/\n/)) {
    const openParens = (line.match(/\(/g) ?? []).length;
    const closeParens = (line.match(/\)/g) ?? []).length;
    if (openParens !== closeParens && line.trim().length > 0) {
      issues.push(`Unmatched parenthesis on line: "${line.trim().slice(0, 45)}..."`);
    }
  }

  return Array.from(new Set(issues)).slice(0, 3);
}

const SENIORITY_TOKENS = [
  "senior",
  "junior",
  "mid-level",
  "mid level",
  "middle",
  "lead",
  "principal",
  "staff",
  "intern",
  "fresher",
  "associate",
  "cao cap",
  "chinh",
  "truong nhom",
  "thuc tap sinh",
  "thuc tap"
] as const;

const ROLE_SYNONYM_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ["engineer", "developer", "programmer", "coder", "ky su", "lap trinh vien"],
  ["architect", "kien truc su"],
  ["manager", "quan ly", "truong phong"],
  ["lead", "leader", "truong nhom"],
  ["director", "giam doc"],
  ["analyst", "chuyen vien phan tich", "phan tich vien"],
  ["designer", "thiet ke", "nhan vien thiet ke"],
  ["specialist", "executive", "coordinator", "chuyen vien", "nhan vien"],
  ["consultant", "advisor", "tu van vien", "chuyen vien tu van"],
  ["accountant", "ke toan", "ke toan vien"],
  ["recruiter", "chuyen vien tuyen dung", "nhan vien tuyen dung"]
];

const DOMAIN_SYNONYM_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ["frontend", "front-end", "front end"],
  ["backend", "back-end", "back end"],
  ["fullstack", "full-stack", "full stack"],
  ["software", "phan mem"],
  ["mobile", "di dong"],
  ["data", "du lieu"],
  ["product", "san pham"],
  ["project", "du an"],
  ["business", "nghiep vu", "kinh doanh"],
  ["qa", "tester", "quality assurance", "kiem thu"],
  ["devops", "sre"],
  ["cloud", "dien toan dam may"],
  ["ui/ux", "ui ux", "ux/ui", "ux ui"],
  ["graphic", "do hoa"],
  ["marketing", "growth marketing", "tiep thi"],
  ["digital marketing", "tiep thi so"],
  ["content", "noi dung"],
  ["sales", "kinh doanh", "ban hang"],
  ["hr", "human resources", "talent acquisition", "nhan su", "tuyen dung"],
  ["finance", "financial", "tai chinh"],
  ["accounting", "ke toan"],
  ["audit", "kiem toan"],
  ["operations", "van hanh"],
  ["supply chain", "chuoi cung ung"],
  ["logistics", "hau can"],
  ["customer success", "customer service", "cham soc khach hang"],
  ["legal", "phap che", "luat"],
  ["ai", "tri tue nhan tao"]
];

const DIRECT_TITLE_EQUIVALENT_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ["general accountant", "ke toan tong hop"],
  ["chief accountant", "ke toan truong"],
  ["business analyst", "chuyen vien phan tich nghiep vu", "phan tich nghiep vu"],
  ["talent acquisition", "chuyen vien tuyen dung", "tuyen dung nhan su"],
  ["customer success", "cham soc khach hang"],
  ["ui/ux designer", "ui ux designer", "thiet ke ui/ux", "thiet ke ui ux"],
  ["graphic designer", "thiet ke do hoa"]
];

function containsPhraseBoundary(normalizedCv: string, phrase: string): boolean {
  const escaped = escapeRegex(phrase.trim());
  if (!escaped) return false;
  const regex = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u");
  return regex.test(normalizedCv);
}

/**
 * Checks whether the target job title appears in the resume either verbatim or via
 * bilingual EN <-> VI role equivalents (e.g. "Lập trình viên Frontend" <-> "Frontend Engineer" / "Kỹ sư Frontend").
 */
export function matchJobTitleInCv(
  normalizedCv: string,
  rawTargetTitle: string,
  extraAliases: ReadonlyArray<string> = []
): { matched: boolean; matchedAlias?: string } {
  const cleanTitle = rawTargetTitle.trim();
  const normalizedTitle = normalizeForSearch(cleanTitle);
  if (!normalizedTitle || normalizedTitle.length < 2 || normalizedTitle === "target role") {
    return { matched: true };
  }

  if (normalizedCv.includes(normalizedTitle)) {
    return { matched: true };
  }

  for (const rawAlias of extraAliases) {
    const normalizedAlias = normalizeForSearch(rawAlias);
    if (
      normalizedAlias.length >= 2 &&
      normalizedAlias !== "target role" &&
      containsPhraseBoundary(normalizedCv, normalizedAlias)
    ) {
      return { matched: true, matchedAlias: rawAlias.trim() };
    }
  }

  let coreTitle = normalizedTitle;
  for (const seniority of SENIORITY_TOKENS) {
    coreTitle = coreTitle
      .replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(seniority)}(?![\\p{L}\\p{N}])`, "gu"), " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  if (coreTitle.length >= 2 && containsPhraseBoundary(normalizedCv, coreTitle)) {
    return { matched: true, matchedAlias: coreTitle };
  }

  for (const directGroup of DIRECT_TITLE_EQUIVALENT_GROUPS) {
    if (directGroup.some((alias) => containsPhraseBoundary(coreTitle, alias))) {
      for (const candidate of directGroup) {
        if (containsPhraseBoundary(normalizedCv, candidate)) {
          return { matched: true, matchedAlias: candidate };
        }
      }
    }
  }

  const matchedRoleGroup = ROLE_SYNONYM_GROUPS.find((group) =>
    group.some((alias) => containsPhraseBoundary(coreTitle, alias))
  );
  const matchedDomainGroups = DOMAIN_SYNONYM_GROUPS.filter((group) =>
    group.some((alias) => containsPhraseBoundary(coreTitle, alias))
  );

  if (matchedRoleGroup && matchedDomainGroups.length > 0) {
    const primaryDomainGroup = matchedDomainGroups[0]!;
    for (const domainAlias of primaryDomainGroup) {
      for (const roleAlias of matchedRoleGroup) {
        const enOrder = `${domainAlias} ${roleAlias}`;
        if (containsPhraseBoundary(normalizedCv, enOrder)) {
          return { matched: true, matchedAlias: enOrder };
        }
        const viOrder = `${roleAlias} ${domainAlias}`;
        if (containsPhraseBoundary(normalizedCv, viOrder)) {
          return { matched: true, matchedAlias: viOrder };
        }
      }
    }
  }

  return { matched: false };
}

function extractMaxYearsMentioned(text: string): number | null {
  const normalized = normalizeForSearch(text);
  let maxYears: number | null = null;
  for (const match of normalized.matchAll(YEARS_EXPERIENCE_REGEX)) {
    const num = Number(match[1]);
    if (Number.isFinite(num) && num > 0 && num <= 40) {
      maxYears = maxYears === null ? num : Math.max(maxYears, num);
    }
  }
  return maxYears;
}

/**
 * Evaluates ATS Searchability across 5 categories matching English & Vietnamese CVs/JDs.
 */
export function evaluateSearchability(input: {
  cvText: string;
  jdText: string;
  jobTitle?: string;
  jobTitleAliases?: ReadonlyArray<string>;
}): SearchabilityReport {
  const normalizedCv = normalizeForSearch(input.cvText);
  const normalizedJd = normalizeForSearch(input.jdText);
  const cleanTitle = input.jobTitle?.trim() ?? "";
  const normalizedTitle = normalizeForSearch(cleanTitle);

  // 1. Contact Information
  const hasEmail = EMAIL_REGEX.test(input.cvText);
  const hasPhone = PHONE_REGEX.test(input.cvText);
  const hasLocation = LOCATION_REGEX.test(normalizedCv);
  const contactDetails: SearchabilitySubItem[] = [
    {
      label: hasLocation
        ? "Location/address detected for recruiter geo-filtering."
        : "No city or country location found. Adding city/country helps location-based searches.",
      status: hasLocation ? "pass" : "fail"
    },
    {
      label: hasEmail
        ? "Email address found so recruiters can contact you."
        : "No email address detected in your resume.",
      status: hasEmail ? "pass" : "fail"
    },
    {
      label: hasPhone
        ? "Phone number detected in your resume."
        : "No phone number detected in your resume.",
      status: hasPhone ? "pass" : "fail"
    }
  ];
  const contactPass = hasEmail && hasPhone;

  // 2. Section Headings
  const hasEducationSection = EDUCATION_SECTION_REGEX.test(normalizedCv);
  const hasExperienceSection = EXPERIENCE_SECTION_REGEX.test(normalizedCv);
  const hasSkillsSection = SKILLS_SECTION_REGEX.test(normalizedCv);
  const sectionsDetails: SearchabilitySubItem[] = [
    {
      label: hasEducationSection
        ? "Education section or degree details detected."
        : "No clear Education section heading (Education / Học vấn) found.",
      status: hasEducationSection ? "pass" : "fail"
    },
    {
      label: hasExperienceSection
        ? "Work Experience or Projects section detected."
        : "No clear Experience section heading (Work Experience / Kinh nghiệm) found.",
      status: hasExperienceSection ? "pass" : "fail"
    },
    {
      label: hasSkillsSection
        ? "Dedicated Skills section detected."
        : "Consider adding an explicit Skills / Kỹ năng section for ATS parsing.",
      status: hasSkillsSection ? "pass" : "fail"
    }
  ];
  const sectionsPass = hasEducationSection && hasExperienceSection;

  // 3. Job Title Match (verbatim or bilingual EN <-> VI equivalent)
  const hasMeaningfulTitle =
    normalizedTitle.length >= 2 && normalizedTitle !== "target role";
  const titleMatchResult = hasMeaningfulTitle
    ? matchJobTitleInCv(normalizedCv, cleanTitle, input.jobTitleAliases)
    : { matched: true };
  const titleMatched = titleMatchResult.matched;
  const titleSummary = hasMeaningfulTitle
    ? titleMatched
      ? titleMatchResult.matchedAlias
        ? `The target job title "${cleanTitle}" aligns with "${titleMatchResult.matchedAlias}" found in your resume.`
        : `The target job title "${cleanTitle}" appears in your resume.`
      : `The job title "${cleanTitle}" (or an equivalent like Frontend Engineer / Kỹ sư Frontend) was not found in your resume. Include the exact target title in your headline or summary so recruiters find you when filtering by title.`
    : "No specific target job title provided; set a job title for exact title matching.";

  // 4. Seniority Match
  const jdSeniority =
    detectSeniorityLevel(normalizedTitle) ?? detectSeniorityLevel(normalizedJd);
  const cvSeniority = detectSeniorityLevel(normalizedCv);
  const cvYears = extractMaxYearsMentioned(input.cvText);
  let seniorityPass = true;
  let senioritySummary =
    "No explicit seniority restriction detected; your experience level aligns well.";

  if (jdSeniority) {
    if (cvSeniority) {
      const diff = cvSeniority.level - jdSeniority.level;
      if (diff >= -1 && diff <= 1) {
        seniorityPass = true;
        senioritySummary = `Your resume seniority (${cvSeniority.label}) aligns with the target level (${jdSeniority.label}).`;
      } else if (diff < -1) {
        seniorityPass = false;
        senioritySummary = `The role targets ${jdSeniority.label}, whereas your resume reflects ${cvSeniority.label}. Highlight ownership scope to bridge the level gap.`;
      } else {
        seniorityPass = false;
        senioritySummary = `Your resume signals ${cvSeniority.label} for a ${jdSeniority.label} role (risk of appearing overqualified). Tailor your headline to the role scope.`;
      }
    } else if (jdSeniority.level >= 3 && (cvYears === null || cvYears < 4)) {
      seniorityPass = false;
      senioritySummary = `The target role asks for ${jdSeniority.label}, which wasn't clearly reflected in your resume title or years of experience.`;
    } else {
      seniorityPass = true;
      senioritySummary = `Your experience years support the target ${jdSeniority.label} level; consider adding the level in your headline if applicable.`;
    }
  }

  // 5. Date Formatting
  const datesPass = DATE_FORMATS_REGEX.test(normalizedCv);
  const datesSummary = datesPass
    ? "The dates in your experience and education sections follow standard ATS-readable formats."
    : "No standard MM/YYYY or YYYY - YYYY date ranges found. Use consistent dates like 05/2024 - 05/2026 or Present.";

  // 6. Education Match
  const jdRequiresDegree =
    /\b(bachelor|master|phd|degree|computer science|dai hoc|cu nhan|ky su|thac si)\b/i.test(
      normalizedJd
    );
  const educationPass = !jdRequiresDegree || hasEducationSection;
  const educationSummary = jdRequiresDegree
    ? educationPass
      ? "Your resume notes an education background matching the job description."
      : "The job description mentions degree/education requirements that were not detected in your resume."
    : hasEducationSection
      ? "The job description does not list strict degree requirements, and your education is noted."
      : "No explicit education requirement found in the JD, though adding an Education section is recommended.";

  // 7. Certifications & Languages (with CEFR equivalence for IELTS/TOEIC/VSTEP/APTIS/TOEFL)
  const requiredCertsLangs = CERT_LANGUAGE_ENTRIES.filter((entry) =>
    entry.aliases.some((alias) => containsPhraseBoundary(normalizedJd, alias))
  );
  const missingCertsLangs = requiredCertsLangs.filter(
    (entry) => !entry.aliases.some((alias) => containsPhraseBoundary(normalizedCv, alias))
  );
  const matchedCertsLangs = requiredCertsLangs.filter(
    (entry) => !missingCertsLangs.includes(entry)
  );

  const jdEnglish = extractHighestEnglishCert(normalizedJd);
  const cvEnglish = extractHighestEnglishCert(normalizedCv);
  const englishRequirementPresent = jdEnglish !== null;
  let englishPass = true;
  let englishDetailMessage = "";

  if (jdEnglish) {
    if (!cvEnglish) {
      englishPass = false;
      englishDetailMessage = `Missing JD-mentioned English requirement: ${jdEnglish.label} (CEFR ${jdEnglish.cefr}).`;
    } else if (cvEnglish.rank >= jdEnglish.rank) {
      englishPass = true;
      englishDetailMessage =
        cvEnglish.exam === jdEnglish.exam
          ? `${cvEnglish.label} meets JD's ${jdEnglish.label}.`
          : `English proficiency aligns via CEFR equivalence: "${cvEnglish.label} (CEFR ${cvEnglish.cefr})" meets JD's "${jdEnglish.label} (CEFR ${jdEnglish.cefr})".`;
    } else {
      englishPass = false;
      englishDetailMessage = `JD requires ${jdEnglish.label} (CEFR ${jdEnglish.cefr}), whereas your resume shows ${cvEnglish.label} (CEFR ${cvEnglish.cefr}).`;
    }
  }

  const certsLangsPass = missingCertsLangs.length === 0 && englishPass;
  let certsLangsSummary =
    "No mandatory certifications or language test scores specified in the JD.";
  if (requiredCertsLangs.length > 0 || englishRequirementPresent) {
    if (certsLangsPass) {
      const parts = [
        ...(matchedCertsLangs.length > 0
          ? [`Matched: ${matchedCertsLangs.map((e) => e.label).join(", ")}`]
          : []),
        ...(englishDetailMessage ? [englishDetailMessage] : [])
      ];
      certsLangsSummary = parts.join(" • ");
    } else {
      const parts = [
        ...(missingCertsLangs.length > 0
          ? [`Missing: ${missingCertsLangs.map((e) => e.label).join(", ")}`]
          : []),
        ...(!englishPass && englishDetailMessage ? [englishDetailMessage] : [])
      ];
      certsLangsSummary = parts.join(" • ");
    }
  }

  const checks: SearchabilityCheck[] = [
    {
      id: "contact",
      category: "Contact Information",
      status: contactPass ? "pass" : "fail",
      summary: contactPass
        ? "Core contact fields are present for ATS parsing."
        : "Missing essential contact details (email and/or phone).",
      details: contactDetails
    },
    {
      id: "sections",
      category: "Section Headings",
      status: sectionsPass ? "pass" : "fail",
      summary: sectionsPass
        ? "Standard ATS section structure detected."
        : "Standard section headings help ATS group your experience and education accurately.",
      details: sectionsDetails
    },
    {
      id: "job_title",
      category: "Job Title Match",
      status: titleMatched ? "pass" : "fail",
      summary: titleSummary,
      details: []
    },
    {
      id: "seniority",
      category: "Seniority Match",
      status: seniorityPass ? "pass" : "fail",
      summary: senioritySummary,
      details: []
    },
    {
      id: "dates",
      category: "Date Formatting",
      status: datesPass ? "pass" : "fail",
      summary: datesSummary,
      details: []
    },
    {
      id: "education",
      category: "Education Match",
      status: educationPass ? "pass" : "fail",
      summary: educationSummary,
      details: []
    },
    {
      id: "certifications_languages",
      category: "Certs & Languages",
      status: certsLangsPass ? "pass" : "fail",
      summary: certsLangsSummary,
      details: []
    }
  ];

  return {
    passedCount: checks.filter((c) => c.status === "pass").length,
    totalCount: checks.length,
    checks
  };
}

/**
 * Evaluates 6 Recruiter Tips covering summary, seniority match, quantified metrics,
 * resume tone, web presence, and optimal word count.
 */
export function evaluateRecruiterTips(input: {
  cvText: string;
  jdText: string;
}): RecruiterTipsReport {
  const normalizedCv = normalizeForSearch(input.cvText);

  // 1. Summary
  const hasSummary = SUMMARY_SECTION_REGEX.test(normalizedCv);

  // 2. Job Level Match
  const jdYears = extractMaxYearsMentioned(input.jdText);
  const cvYears = extractMaxYearsMentioned(input.cvText);
  let jobLevelStatus: DiagnosticStatus = "warn";
  let jobLevelMessage =
    "No specific years of experience were found in this job description. Focus on aligning your skills and measurable responsibilities.";
  if (jdYears !== null) {
    if (cvYears !== null && cvYears >= jdYears) {
      jobLevelStatus = "pass";
      jobLevelMessage = `Your resume shows ${cvYears}+ years of experience, matching the JD's ${jdYears}+ years target.`;
    } else if (cvYears !== null) {
      jobLevelStatus = "warn";
      jobLevelMessage = `The JD targets ${jdYears}+ years of experience while your resume explicitly mentions ${cvYears} years. Highlight high-impact ownership and scope.`;
    } else {
      jobLevelStatus = "warn";
      jobLevelMessage = `The JD asks for ${jdYears}+ years of experience, but total years were not explicitly stated in your resume summary.`;
    }
  }

  // 3. Measurable Results
  const bulletSegments = input.cvText.split(/\r?\n|•/).filter((s) => s.trim().length > 0);
  const metricCount = bulletSegments.filter((line) =>
    QUANTIFIED_METRIC_REGEX.test(line)
  ).length;
  let metricsStatus: DiagnosticStatus = "fail";
  let metricsMessage =
    "No quantified results detected yet. Add numbers, percentages (%), latency gains, revenue, or team scale using Google XYZ.";
  if (metricCount >= 5) {
    metricsStatus = "pass";
    metricsMessage = `There are ${metricCount} mentions of measurable results in your resume. Employers love concrete impact metrics.`;
  } else if (metricCount >= 1) {
    metricsStatus = "warn";
    metricsMessage = `Found ${metricCount} measurable result(s). Aim for 5+ quantified bullets using percentages, scale, or time saved.`;
  }

  // 4. Resume Tone
  const matchedBuzzwords = BUZZWORD_CLICHES.filter((phrase) =>
    normalizedCv.includes(phrase)
  );
  const toneStatus: DiagnosticStatus = matchedBuzzwords.length === 0 ? "pass" : "warn";
  const toneMessage =
    matchedBuzzwords.length === 0
      ? "The tone of your resume is action-oriented and free of common cliches and buzzwords."
      : `Avoid vague buzzwords (${matchedBuzzwords.slice(0, 3).join(", ")}). Replace them with concrete outcomes and metrics.`;

  // 5. Web Presence
  const hasWebLink = WEB_PRESENCE_REGEX.test(input.cvText);
  const webStatus: DiagnosticStatus = hasWebLink ? "pass" : "warn";
  const webMessage = hasWebLink
    ? "Great — your resume links to an online profile or portfolio (LinkedIn, GitHub, or live demo)."
    : "No LinkedIn, GitHub, or portfolio link found. Adding relevant links strengthens recruiter trust.";

  // 6. Word Count
  const wordCount = countWords(input.cvText);
  let wordStatus: DiagnosticStatus = "pass";
  let wordMessage = `There are ${wordCount} words in your resume, within the sweet spot of 250–1,000 words for ATS and recruiter readability.`;
  if (wordCount < 250) {
    wordStatus = "warn";
    wordMessage = `Your resume has ${wordCount} words (below the recommended 250–1,000 words). Consider expanding project impact bullets.`;
  } else if (wordCount > 1000) {
    wordStatus = "warn";
    wordMessage = `Your resume has ${wordCount} words (above the recommended 1,000-word limit). Tighten repetitive phrasing for concise scanning.`;
  }

  // 7. Career Gap
  const gapAnalysis = detectCareerGaps(input.cvText);
  let gapStatus: DiagnosticStatus = "pass";
  let gapMessage =
    "Your work history timeline is continuous with no unexplained gaps (> 3 months).";
  if (gapAnalysis.largestGapMonths > 3 && gapAnalysis.gapPeriod) {
    gapStatus = "warn";
    gapMessage = `Detected a ${gapAnalysis.largestGapMonths}-month gap (${gapAnalysis.gapPeriod}) in work experience. Add freelance, study, or project context if intentional.`;
  }

  // 8. Spelling & Punctuation
  const spellingIssues = detectSpellingAndPunctuationIssues(input.cvText);
  const spellingStatus: DiagnosticStatus = spellingIssues.length === 0 ? "pass" : "warn";
  const spellingMessage =
    spellingIssues.length === 0
      ? "No obvious typos, repeated words, or punctuation spacing issues detected."
      : `Found formatting/typo issue(s): ${spellingIssues.join(" • ")}.`;

  const items: RecruiterTipItem[] = [
    {
      id: "summary",
      category: "Summary",
      status: hasSummary ? "pass" : "fail",
      message: hasSummary
        ? "We found a summary section on your resume, helping recruiters quickly grasp your value."
        : "No Summary section detected. Adding a 2–3 line professional summary tailored to the target role helps recruiters scan faster."
    },
    {
      id: "job_level",
      category: "Job Level Match",
      status: jobLevelStatus,
      message: jobLevelMessage
    },
    {
      id: "measurable_results",
      category: "Measurable Results",
      status: metricsStatus,
      message: metricsMessage
    },
    {
      id: "resume_tone",
      category: "Resume Tone",
      status: toneStatus,
      message: toneMessage
    },
    {
      id: "web_presence",
      category: "Web Presence",
      status: webStatus,
      message: webMessage
    },
    {
      id: "word_count",
      category: "Word Count",
      status: wordStatus,
      message: wordMessage
    },
    {
      id: "career_gap",
      category: "Career Gap",
      status: gapStatus,
      message: gapMessage
    },
    {
      id: "spelling_punctuation",
      category: "Spelling & Punctuation",
      status: spellingStatus,
      message: spellingMessage
    }
  ];

  return {
    passedCount: items.filter((item) => item.status === "pass").length,
    totalCount: items.length,
    items
  };
}
