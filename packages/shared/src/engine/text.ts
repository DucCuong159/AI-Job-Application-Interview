const PAGEBREAK_LINE_REGEX = /^(?:\\pagebreak|<!--\s*pagebreak\s*-->)$/gim;
const MD_LINK_REGEX = /\[([^\]]+)\]\((?:[^()\s]+(?:\([^()]*\)[^()\s]*)*)\)/g;
const MD_HEADING_PREFIX_REGEX = /^[ \t]*#{1,6}[ \t]+/gm;
const MD_LIST_PREFIX_REGEX = /^[ \t]*(?:[-*+]|\d+\.)[ \t]+/gm;
const MD_HR_REGEX = /^[ \t]*(?:---+|\*\*\*+|___+)[ \t]*$/gm;
const MD_EMPHASIS_REGEX = /[*_`~]+/g;
const STANDALONE_PIPE_REGEX = /(?:^|\s)\|(?=\s|$)/g;

/**
 * Normalizes text for deterministic keyword matching:
 * NFD decomposes, strips diacritics (including đ/Đ -> d), lowercases, and collapses whitespace.
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Escapes special regular expression characters in a literal string. */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Strips Markdown formatting tokens, link URLs, dividers, and page break markers
 * so word counts reflect visible CV content accurately.
 */
export function stripMarkdown(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(PAGEBREAK_LINE_REGEX, " ")
    .replace(MD_LINK_REGEX, "$1")
    .replace(MD_HR_REGEX, " ")
    .replace(MD_HEADING_PREFIX_REGEX, "")
    .replace(MD_LIST_PREFIX_REGEX, "")
    .replace(MD_EMPHASIS_REGEX, "")
    .replace(STANDALONE_PIPE_REGEX, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

/** Counts whitespace-delimited visible words after stripping Markdown formatting tokens. */
export function countWords(text: string): number {
  const plain = stripMarkdown(text);
  if (!plain) {
    return 0;
  }
  return plain.split(/\s+/).length;
}

/**
 * Builds an ASCII, accent-free `.pdf` filename from candidate, role, and company parts.
 */
export function toAsciiFileName(
  parts: ReadonlyArray<string | null | undefined>,
  fallback = "resume-cv"
): string {
  const slugs = parts
    .map((part) => (part ?? "").trim())
    .filter(Boolean)
    .map((part) =>
      part
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .replace(/[^A-Za-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
    )
    .filter(Boolean);

  const base = slugs.length > 0 ? slugs.join("-") : fallback;
  const cleanBase = base.replace(/\.pdf$/i, "").slice(0, 120) || fallback;
  return `${cleanBase}.pdf`;
}
