import {
  detectLanguage as detectSharedLanguage,
  extractSkillsFromText,
  type IndustryType,
} from "@career-os/shared";
import { convertCvToMarkdownDeterministic } from "./cv-markdown-converter";
import type {
  AiScanOutput,
  AnalyzeInput,
  ScanAnalyzer,
  XyzSuggestion,
} from "./scanner-analyzer";

const INDUSTRY_PATTERNS: ReadonlyArray<{
  industry: IndustryType;
  patterns: RegExp[];
}> = [
  {
    industry: "MARKETING",
    patterns: [
      /\b(seo|sem|campaign|brand|content marketing|growth|roas|ctr)\b/i,
    ],
  },
  {
    industry: "SALES",
    patterns: [
      /\b(quota|pipeline|b2b|crm|salesforce|account executive|revenue)\b/i,
    ],
  },
  {
    industry: "FINANCE",
    patterns: [
      /\b(financial|accounting|audit|ifrs|forecasting|p&l|valuation)\b/i,
    ],
  },
  {
    industry: "PRODUCT",
    patterns: [
      /\b(product manager|roadmap|prd|okr|user research|stakeholder)\b/i,
    ],
  },
  {
    industry: "HR",
    patterns: [
      /\b(recruiting|talent acquisition|onboarding|hris|compensation|people ops)\b/i,
    ],
  },
  {
    industry: "OPERATIONS",
    patterns: [
      /\b(supply chain|logistics|procurement|lean|six sigma|sop|inventory)\b/i,
    ],
  },
  {
    industry: "SOFTWARE_ENGINEERING",
    patterns: [
      /\b(reactjs|react\.js|react|typescript|javascript|next\.js|node\.js|python|sql|docker|kubernetes|api)\b/i,
    ],
  },
];

function detectIndustry(jdText: string): IndustryType {
  for (const entry of INDUSTRY_PATTERNS) {
    if (entry.patterns.some((pattern) => pattern.test(jdText))) {
      return entry.industry;
    }
  }
  return "SOFTWARE_ENGINEERING";
}

function extractLineValue(text: string, labelPattern: RegExp): string | null {
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = line.match(labelPattern);
    if (match && match[1]) {
      const value = match[1].trim();
      if (value.length > 0 && value.length <= 100) {
        return value;
      }
    }
  }
  return null;
}

const HEADING_SKIP_REGEX =
  /^(SUMMARY|SKILLS|WORK EXPERIENCE|EXPERIENCE|PERSONAL PROJECTS|PROJECTS|EDUCATION|CERTIFICATIONS|MỤC TIÊU|TÓM TẮT|KỸ NĂNG|KINH NGHIỆM|DỰ ÁN|HỌC VẤN)/i;

function extractCandidateBullets(formattedCv: string): Array<{
  sectionContext: string | null;
  original: string;
}> {
  const lines = formattedCv.split(/\r?\n/);
  const bullets: Array<{ sectionContext: string | null; original: string }> =
    [];
  let currentSection: string | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const plainHeading = line.replace(/^#{1,6}\s+/, "");
    if (HEADING_SKIP_REGEX.test(plainHeading) && plainHeading.length <= 60) {
      currentSection = plainHeading.replace(/:$/, "");
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      const cleanBullet = line.replace(/^[-*•]\s+/, "").trim();
      if (cleanBullet.length >= 25 && cleanBullet.length <= 300) {
        bullets.push({
          sectionContext: currentSection,
          original: cleanBullet,
        });
        if (bullets.length >= 4) {
          break;
        }
      }
    }
  }

  return bullets;
}

function buildXyzSuggestions(
  formattedCv: string,
  cvLanguage: "EN" | "VI",
  skills: string[],
): XyzSuggestion[] {
  const candidates = extractCandidateBullets(formattedCv);
  const items =
    candidates.length > 0
      ? candidates
      : [
          {
            sectionContext:
              cvLanguage === "VI" ? "KINH NGHIỆM LÀM VIỆC" : "WORK EXPERIENCE",
            original:
              cvLanguage === "VI"
                ? "Tham gia phát triển và tối ưu các tính năng cốt lõi cho hệ thống."
                : "Built and maintained core application workflows across cross-functional sprints.",
          },
        ];

  return items.slice(0, 3).map((item, idx) => {
    const focusSkill =
      skills[idx] ??
      skills[0] ??
      (cvLanguage === "VI" ? "kiến trúc mô-đun" : "modular architecture");

    if (cvLanguage === "VI") {
      return {
        sectionContext: item.sectionContext,
        original: item.original,
        rewritten: `Cải thiện [số liệu]% hiệu suất xử lý, được đo bằng [số liệu] thời gian phản hồi, thông qua việc chuẩn hóa và triển khai ${focusSkill}.`,
        reason:
          "Áp dụng công thức Google XYZ (Kết quả X - Đo lường Y - Cách làm Z) bám sát ngôn ngữ CV, giữ placeholder [số liệu] để tránh tự bịa số.",
      };
    }

    return {
      sectionContext: item.sectionContext,
      original: item.original,
      rewritten: `Accomplished [metric]% improvement in delivery performance as measured by [metric] by engineering scalable workflows with ${focusSkill}.`,
      reason:
        "Follows the Google XYZ formula (Accomplished X as measured by Y by doing Z) matched to the CV language using [metric] placeholders without inventing numbers.",
    };
  });
}

export function createMockAnalyzer(): ScanAnalyzer {
  return {
    async analyze({
      cvText,
      jdText,
      signal,
    }: AnalyzeInput): Promise<AiScanOutput> {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }

      const formattedCvText = convertCvToMarkdownDeterministic(cvText);
      const cvLanguage = detectSharedLanguage(cvText);
      const combinedLanguage = detectSharedLanguage(`${cvText}\n${jdText}`);
      const industry = detectIndustry(jdText);
      const companyName = extractLineValue(
        jdText,
        /^(?:company|công ty)\s*[:-]\s*(.+)$/i,
      );
      const jobTitle = extractLineValue(
        jdText,
        /^(?:role|title|position|vị trí)\s*[:-]\s*(.+)$/i,
      );

      const jdKeywords = extractSkillsFromText(jdText, industry, 25);
      const xyzSuggestions = buildXyzSuggestions(
        formattedCvText,
        cvLanguage,
        jdKeywords,
      );

      const summary =
        combinedLanguage === "VI"
          ? `Phân tích kỹ năng chuyên môn cho lĩnh vực ${industry} với ${jdKeywords.length} kỹ năng trọng tâm được trích xuất từ JD.`
          : `Deterministic skill & ATS analysis for ${industry} with ${jdKeywords.length} extracted JD skills.`;

      return {
        language: combinedLanguage,
        industry,
        companyName,
        jobTitle,
        jobTitleAliases: jobTitle ? [jobTitle] : [],
        jdKeywords,
        xyzSuggestions,
        summary,
        formattedCvText,
      };
    },
  };
}
