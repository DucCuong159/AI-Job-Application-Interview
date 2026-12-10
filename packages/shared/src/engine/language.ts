import { normalizeForSearch } from "./text";

export type DetectedLanguage = "EN" | "VI";

const ALPHA_WORD_REGEX = /[\p{L}]+/gu;

const VIETNAMESE_DIACRITICS_REGEX =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

const VIETNAMESE_PROSE_PATTERNS: ReadonlyArray<RegExp> = [
  /\bkinh nghiem\b/,
  /\bky nang\b/,
  /\bhoc van\b/,
  /\bdu an\b/,
  /\bcong ty\b/,
  /\bvi tri\b/,
  /\btrach nhiem\b/,
  /\bthanh tich\b/,
  /\bmuc tieu\b/,
  /\bphat trien\b/,
  /\bxay dung\b/,
  /\btoi uu\b/,
  /\bhe thong\b/,
  /\bung dung\b/,
  /\bquan ly\b/,
  /\bung vien\b/,
  /\byeu cau\b/,
  /\blap trinh vien\b/
];

/**
 * Detects whether the provided text is primarily Vietnamese ("VI") or English ("EN").
 * Uses Vietnamese-word ratio (>= 15%) and multi-marker prose checks so an English CV
 * with a candidate's Vietnamese name/address (e.g. "Phạm Đức Cương, Hà Nội") stays "EN".
 */
export function detectLanguage(text: string): DetectedLanguage {
  const words = text.match(ALPHA_WORD_REGEX) ?? [];
  if (words.length > 0) {
    let viWordCount = 0;
    for (const word of words) {
      if (VIETNAMESE_DIACRITICS_REGEX.test(word)) {
        viWordCount += 1;
      }
    }
    if (viWordCount / words.length >= 0.15) {
      return "VI";
    }
  }

  const normalized = normalizeForSearch(text);
  let proseMatches = 0;
  for (const pattern of VIETNAMESE_PROSE_PATTERNS) {
    if (pattern.test(normalized)) {
      proseMatches += 1;
      if (proseMatches >= 2) {
        return "VI";
      }
    }
  }

  return "EN";
}
