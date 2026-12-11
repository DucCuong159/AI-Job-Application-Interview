import { detectLanguage, type DetectedLanguage } from "./language";
import { classifySkillPriorities, countSkillOccurrences, getCanonicalKey } from "./skill-normalizer";
import { countWords, escapeRegex, normalizeForSearch } from "./text";

export interface AtsBreakdown {
  keywordScore: number;
  quantifiedScore: number;
  actionVerbScore: number;
  lengthScore: number;
}

export interface AtsAnalysis {
  score: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  wordCount: number;
  quantifiedBulletCount: number;
  actionVerbCount: number;
  language: DetectedLanguage;
  breakdown: AtsBreakdown;
}

const ACTION_VERBS_NORMALIZED = [
  // English
  "achieved",
  "architected",
  "automated",
  "built",
  "created",
  "delivered",
  "designed",
  "developed",
  "drove",
  "engineered",
  "established",
  "executed",
  "expanded",
  "generated",
  "implemented",
  "improved",
  "increased",
  "launched",
  "led",
  "managed",
  "mentored",
  "migrated",
  "optimized",
  "orchestrated",
  "reduced",
  "refactored",
  "scaled",
  "spearheaded",
  "streamlined",
  // Vietnamese (normalized)
  "xay dung",
  "thiet ke",
  "trien khai",
  "toi uu",
  "phat trien",
  "quan ly",
  "dan dat",
  "cai thien",
  "tang truong",
  "giam thieu",
  "van hanh",
  "nghien cuu",
  "hoan thanh",
  "dat duoc",
  "tu dong hoa",
];

const QUANTIFIED_LINE_REGEX =
  /(?:\d+(?:[.,]\d+)?\s*%|\$\s*\d+|\b\d+(?:[.,]\d+)?\s*(?:x|k|m|b|\+|ms|s|hours?|hrs?|minutes?|mins?|users?|clients?|customers?|projects?|team|members?|engineers?|years?|months?|nam|thang|nguoi|du an)\b)/i;

const OPTIMAL_MIN_WORDS = 250;
const OPTIMAL_MAX_WORDS = 900;
const TARGET_QUANTIFIED_BULLETS = 5;
const TARGET_ACTION_VERBS = 5;

function computeLengthScore(wordCount: number): number {
  if (wordCount === 0) {
    return 0;
  }
  if (wordCount >= OPTIMAL_MIN_WORDS && wordCount <= OPTIMAL_MAX_WORDS) {
    return 5;
  }
  if (wordCount < OPTIMAL_MIN_WORDS) {
    return Math.max(0, (wordCount / OPTIMAL_MIN_WORDS) * 5);
  }
  const overRatio = Math.max(0, 1 - (wordCount - OPTIMAL_MAX_WORDS) / OPTIMAL_MAX_WORDS);
  return overRatio * 5;
}

function countQuantifiedBullets(cvText: string): number {
  const lines = cvText.split(/\r?\n|•/);
  let count = 0;
  for (const line of lines) {
    if (line.trim().length > 0 && QUANTIFIED_LINE_REGEX.test(line)) {
      count += 1;
    }
  }
  return count;
}

function countActionVerbs(normalizedText: string): number {
  let count = 0;
  for (const verb of ACTION_VERBS_NORMALIZED) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(verb)}(?![\\p{L}\\p{N}])`, "u");
    if (pattern.test(normalizedText)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Creates a deterministic client-side ATS analyzer bound to a target keyword list.
 * Supports skill alias matching (ReactJS <-> React.js) with weights:
 * 60% keywords, 25% quantified bullets, 10% action verbs (EN+VI), 5% length (250-900 words).
 */
export function createAtsAnalyzer(
  keywords: string[],
  jdText?: string
): (cvText: string) => AtsAnalysis {
  const seenCanonical = new Set<string>();
  const uniqueKeywords: string[] = [];
  for (const raw of keywords) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const canonical = getCanonicalKey(trimmed);
    if (!canonical || seenCanonical.has(canonical)) continue;
    seenCanonical.add(canonical);
    uniqueKeywords.push(trimmed);
  }
  const priorities = jdText
    ? classifySkillPriorities(uniqueKeywords, jdText)
    : null;

  return (cvText: string): AtsAnalysis => {
    const normalizedText = normalizeForSearch(cvText);
    const matchedKeywords: string[] = [];
    const missingKeywords: string[] = [];
    let matchedWeight = 0;
    let totalWeight = 0;

    for (const keyword of uniqueKeywords) {
      const weight = priorities?.get(keyword) === "nice_to_have" ? 1 : priorities ? 2 : 1;
      totalWeight += weight;

      if (countSkillOccurrences(cvText, keyword) > 0) {
        matchedKeywords.push(keyword);
        matchedWeight += weight;
      } else {
        missingKeywords.push(keyword);
      }
    }

    const keywordScore =
      totalWeight === 0 ? 0 : (matchedWeight / totalWeight) * 60;

    const quantifiedBulletCount = countQuantifiedBullets(cvText);
    const quantifiedScore = Math.min(quantifiedBulletCount / TARGET_QUANTIFIED_BULLETS, 1) * 25;

    const actionVerbCount = countActionVerbs(normalizedText);
    const actionVerbScore = Math.min(actionVerbCount / TARGET_ACTION_VERBS, 1) * 10;

    const wordCount = countWords(cvText);
    const lengthScore = computeLengthScore(wordCount);

    const totalScore = Math.min(
      100,
      Math.max(0, Math.round(keywordScore + quantifiedScore + actionVerbScore + lengthScore))
    );

    return {
      score: totalScore,
      matchedKeywords,
      missingKeywords,
      wordCount,
      quantifiedBulletCount,
      actionVerbCount,
      language: detectLanguage(cvText),
      breakdown: {
        keywordScore: Math.round(keywordScore * 10) / 10,
        quantifiedScore: Math.round(quantifiedScore * 10) / 10,
        actionVerbScore: Math.round(actionVerbScore * 10) / 10,
        lengthScore: Math.round(lengthScore * 10) / 10,
      },
    };
  };
}
