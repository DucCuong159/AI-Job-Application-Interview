import { marked, type Token, type Tokens } from "marked";
import { toAsciiFileName } from "@career-os/shared";

/** Canonical A4 geometry & typography metrics shared 1:1 between Preview & PDF. */
export const A4_LAYOUT = {
  WIDTH_PT: 595.28,
  HEIGHT_PT: 841.89,
  PADDING_X_PT: 36,
  PADDING_Y_PT: 30,
  CONTENT_WIDTH_PT: 595.28 - 36 * 2, // 523.28pt
  CONTENT_HEIGHT_PT: 841.89 - 30 * 2, // 781.89pt
  H1_FONT_SIZE_PT: 20,
  H1_LINE_HEIGHT_PT: 25,
  H2_FONT_SIZE_PT: 10.5,
  H2_LINE_HEIGHT_PT: 14,
  H3_FONT_SIZE_PT: 10,
  H3_LINE_HEIGHT_PT: 14,
  BODY_FONT_SIZE_PT: 9.5,
  BODY_LINE_HEIGHT_PT: 13.5,
  CONTACT_FONT_SIZE_PT: 9,
  CONTACT_LINE_HEIGHT_PT: 12.8,
  JOB_TITLE_FONT_SIZE_PT: 11,
  JOB_TITLE_LINE_HEIGHT_PT: 15,
} as const;

export type CvFontFamily = "Roboto" | "Be Vietnam Pro" | "Tinos";

export interface CvTypographySettings {
  fontFamily: CvFontFamily;
  bodyFontSizePt: number;
  lineHeightRatio: number;
}

export const DEFAULT_CV_TYPOGRAPHY: CvTypographySettings = {
  fontFamily: "Roboto",
  bodyFontSizePt: 9.5,
  lineHeightRatio: 1.4,
};

export const CV_FONT_OPTIONS: ReadonlyArray<{
  value: CvFontFamily;
  label: string;
}> = [
  { value: "Roboto", label: "Roboto" },
  { value: "Be Vietnam Pro", label: "Be Vietnam Pro" },
  { value: "Tinos", label: "Tinos (Serif)" },
];

export interface ResolvedA4Layout {
  WIDTH_PT: number;
  HEIGHT_PT: number;
  PADDING_X_PT: number;
  PADDING_Y_PT: number;
  CONTENT_WIDTH_PT: number;
  CONTENT_HEIGHT_PT: number;
  H1_FONT_SIZE_PT: number;
  H1_LINE_HEIGHT_PT: number;
  H2_FONT_SIZE_PT: number;
  H2_LINE_HEIGHT_PT: number;
  H3_FONT_SIZE_PT: number;
  H3_LINE_HEIGHT_PT: number;
  BODY_FONT_SIZE_PT: number;
  BODY_LINE_HEIGHT_PT: number;
  CONTACT_FONT_SIZE_PT: number;
  CONTACT_LINE_HEIGHT_PT: number;
  JOB_TITLE_FONT_SIZE_PT: number;
  JOB_TITLE_LINE_HEIGHT_PT: number;
  fontFamily: CvFontFamily;
  cssFontFamily: string;
  bodyScale: number;
  lineHeightRatio: number;
}

const CSS_FONT_FAMILY_MAP: Record<CvFontFamily, string> = {
  Roboto: '"CvRoboto", ui-sans-serif, system-ui, sans-serif',
  "Be Vietnam Pro": '"CvBeVietnamPro", ui-sans-serif, system-ui, sans-serif',
  Tinos: '"CvTinos", Georgia, "Times New Roman", serif',
};

function roundPt(value: number): number {
  return Math.round(value * 100) / 100;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function isCvFontFamily(value: unknown): value is CvFontFamily {
  return value === "Roboto" || value === "Be Vietnam Pro" || value === "Tinos";
}

/**
 * Resolves font family, scaled typography sizes, and line heights for A4 Preview,
 * pagination estimation, and vector PDF rendering.
 */
export function resolveA4Layout(
  typography?: Partial<CvTypographySettings>,
): ResolvedA4Layout {
  const fontFamily: CvFontFamily = isCvFontFamily(typography?.fontFamily)
    ? typography.fontFamily
    : DEFAULT_CV_TYPOGRAPHY.fontFamily;

  const rawBodyFontSize = typography?.bodyFontSizePt;
  const bodyFontSizePt =
    typeof rawBodyFontSize === "number" && Number.isFinite(rawBodyFontSize)
      ? roundPt(clampNumber(rawBodyFontSize, 8.5, 11.5))
      : DEFAULT_CV_TYPOGRAPHY.bodyFontSizePt;

  const rawLineHeightRatio = typography?.lineHeightRatio;
  const lineHeightRatio =
    typeof rawLineHeightRatio === "number" && Number.isFinite(rawLineHeightRatio)
      ? roundPt(clampNumber(rawLineHeightRatio, 1.1, 1.8))
      : DEFAULT_CV_TYPOGRAPHY.lineHeightRatio;

  const bodyScale = bodyFontSizePt / A4_LAYOUT.BODY_FONT_SIZE_PT;
  const lineSpacingScale =
    lineHeightRatio / DEFAULT_CV_TYPOGRAPHY.lineHeightRatio;

  const h1FontSizePt = roundPt(A4_LAYOUT.H1_FONT_SIZE_PT * bodyScale);
  const h2FontSizePt = roundPt(A4_LAYOUT.H2_FONT_SIZE_PT * bodyScale);
  const h3FontSizePt = roundPt(A4_LAYOUT.H3_FONT_SIZE_PT * bodyScale);
  const contactFontSizePt = roundPt(A4_LAYOUT.CONTACT_FONT_SIZE_PT * bodyScale);
  const jobTitleFontSizePt = roundPt(
    A4_LAYOUT.JOB_TITLE_FONT_SIZE_PT * bodyScale,
  );

  return {
    WIDTH_PT: A4_LAYOUT.WIDTH_PT,
    HEIGHT_PT: A4_LAYOUT.HEIGHT_PT,
    PADDING_X_PT: A4_LAYOUT.PADDING_X_PT,
    PADDING_Y_PT: A4_LAYOUT.PADDING_Y_PT,
    CONTENT_WIDTH_PT: A4_LAYOUT.CONTENT_WIDTH_PT,
    CONTENT_HEIGHT_PT: A4_LAYOUT.CONTENT_HEIGHT_PT,
    H1_FONT_SIZE_PT: h1FontSizePt,
    H1_LINE_HEIGHT_PT: roundPt(
      A4_LAYOUT.H1_LINE_HEIGHT_PT * bodyScale * Math.max(0.85, lineSpacingScale),
    ),
    H2_FONT_SIZE_PT: h2FontSizePt,
    H2_LINE_HEIGHT_PT: roundPt(
      A4_LAYOUT.H2_LINE_HEIGHT_PT * bodyScale * lineSpacingScale,
    ),
    H3_FONT_SIZE_PT: h3FontSizePt,
    H3_LINE_HEIGHT_PT: roundPt(
      A4_LAYOUT.H3_LINE_HEIGHT_PT * bodyScale * lineSpacingScale,
    ),
    BODY_FONT_SIZE_PT: bodyFontSizePt,
    BODY_LINE_HEIGHT_PT: roundPt(
      A4_LAYOUT.BODY_LINE_HEIGHT_PT * bodyScale * lineSpacingScale,
    ),
    CONTACT_FONT_SIZE_PT: contactFontSizePt,
    CONTACT_LINE_HEIGHT_PT: roundPt(
      A4_LAYOUT.CONTACT_LINE_HEIGHT_PT * bodyScale * lineSpacingScale,
    ),
    JOB_TITLE_FONT_SIZE_PT: jobTitleFontSizePt,
    JOB_TITLE_LINE_HEIGHT_PT: roundPt(
      A4_LAYOUT.JOB_TITLE_LINE_HEIGHT_PT * bodyScale * lineSpacingScale,
    ),
    fontFamily,
    cssFontFamily: CSS_FONT_FAMILY_MAP[fontFamily],
    bodyScale,
    lineHeightRatio,
  };
}

export type CvInlineRun =
  | {
      type: "text";
      text: string;
      bold?: boolean;
      italic?: boolean;
      code?: boolean;
    }
  | {
      type: "link";
      text: string;
      href: string;
      bold?: boolean;
      italic?: boolean;
    };

export type CvBlock =
  | { type: "heading"; level: 1 | 2 | 3; inlines: CvInlineRun[] }
    | {
      type: "paragraph";
      inlines: CvInlineRun[];
      centered: boolean;
      isJobTitle?: boolean;
      rightText?: string;
    }
  | {
      type: "bullet";
      inlines: CvInlineRun[];
      indexLabel?: string;
      depth?: number;
      rightText?: string;
    }
  | { type: "divider" }
  | { type: "pagebreak" };

const PAGEBREAK_SPLIT_REGEX =
  /^[ \t]*(?:\\{1,2}pagebreak|<!--\s*pagebreak\s*-->)[ \t]*$/gim;
const SAFE_PROTOCOL_REGEX = /^(https?:|mailto:|tel:)/i;
const TRAILING_DATE_REGEX =
  /\s*(?:[|–—-])\s*((?:0?[1-9]|1[0-2])\/\d{4}\s*[–—-]\s*(?:(?:0?[1-9]|1[0-2])\/\d{4}|now|present|hiện tại)|\d{4})$/i;

function extractTrailingDate(runs: CvInlineRun[]): {
  inlines: CvInlineRun[];
  rightText?: string;
} {
  if (runs.length === 0) return { inlines: runs };
  const last = runs[runs.length - 1];
  if (!last || last.type !== "text") return { inlines: runs };

  const match = TRAILING_DATE_REGEX.exec(last.text);
  if (!match || !match[1]) return { inlines: runs };

  const rightText = match[1].trim();
  const strippedText = last.text.slice(0, match.index).trimEnd();
  const nextRuns =
    strippedText.length > 0
      ? [...runs.slice(0, -1), { ...last, text: strippedText }]
      : runs.slice(0, -1);

  if (nextRuns.length === 0) return { inlines: runs };
  return { inlines: nextRuns, rightText };
}

/**
 * Validates Markdown link hrefs strictly against safe ATS resume schemes
 * (`https:`, `http:`, `mailto:`, `tel:`), rejecting XSS/scripted URIs.
 */
export function sanitizeCvHref(
  rawHref: string | null | undefined,
): string | null {
  if (!rawHref) return null;
  const trimmed = rawHref.trim();
  if (!trimmed || /^[\u0000-\u0020]/.test(trimmed)) {
    return null;
  }
  if (!SAFE_PROTOCOL_REGEX.test(trimmed)) {
    return null;
  }
  if (/^(https?:)/i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return null;
      }
      return trimmed;
    } catch {
      return null;
    }
  }
  return trimmed;
}

function flattenInlineTokens(
  tokens: Token[] | undefined,
  style: { bold?: boolean; italic?: boolean } = {},
): CvInlineRun[] {
  if (!tokens || tokens.length === 0) {
    return [];
  }

  const runs: CvInlineRun[] = [];

  for (const token of tokens) {
    switch (token.type) {
      case "text": {
        if (
          "tokens" in token &&
          Array.isArray(token.tokens) &&
          token.tokens.length > 0
        ) {
          runs.push(...flattenInlineTokens(token.tokens, style));
        } else if (token.text) {
          runs.push({ type: "text", text: token.text, ...style });
        }
        break;
      }
      case "escape": {
        if ("text" in token && typeof token.text === "string") {
          runs.push({ type: "text", text: token.text, ...style });
        }
        break;
      }
      case "strong": {
        runs.push(
          ...flattenInlineTokens(token.tokens, { ...style, bold: true }),
        );
        break;
      }
      case "em": {
        runs.push(
          ...flattenInlineTokens(token.tokens, { ...style, italic: true }),
        );
        break;
      }
      case "codespan": {
        if ("text" in token && typeof token.text === "string") {
          runs.push({ type: "text", text: token.text, code: true, ...style });
        }
        break;
      }
      case "br": {
        runs.push({ type: "text", text: "\n", ...style });
        break;
      }
      case "link": {
        const labelTokens =
          "tokens" in token && Array.isArray(token.tokens) ? token.tokens : [];
        const labelText =
          labelTokens.length > 0
            ? flattenInlineTokens(labelTokens, style)
                .map((r) => r.text)
                .join("")
            : "text" in token && typeof token.text === "string"
              ? token.text
              : "";
        const safeHref = sanitizeCvHref(
          "href" in token ? String(token.href) : "",
        );
        if (safeHref) {
          runs.push({
            type: "link",
            text: labelText || safeHref,
            href: safeHref,
            ...style,
          });
        } else if (labelText) {
          runs.push({ type: "text", text: labelText, ...style });
        }
        break;
      }
      default: {
        if (
          "tokens" in token &&
          Array.isArray(token.tokens) &&
          token.tokens.length > 0
        ) {
          runs.push(...flattenInlineTokens(token.tokens, style));
        } else if (
          "text" in token &&
          typeof token.text === "string" &&
          token.text.length > 0
        ) {
          runs.push({ type: "text", text: token.text, ...style });
        }
        break;
      }
    }
  }

  return runs;
}

function splitParagraphOnSoftBreaks(inlines: CvInlineRun[]): CvInlineRun[][] {
  const lines: CvInlineRun[][] = [[]];

  for (const run of inlines) {
    if (!run.text.includes("\n")) {
      lines[lines.length - 1]!.push(run);
      continue;
    }

    const parts = run.text.split("\n");
    parts.forEach((part, idx) => {
      if (part.length > 0) {
        lines[lines.length - 1]!.push({ ...run, text: part });
      }
      if (idx < parts.length - 1) {
        lines.push([]);
      }
    });
  }

  return lines.filter((line) => line.length > 0);
}

function appendListBlocks(
  listToken: Tokens.List,
  blocks: CvBlock[],
  depth = 0,
): void {
  const startNum = typeof listToken.start === "number" ? listToken.start : 1;
  listToken.items.forEach((item: Tokens.ListItem, idx: number) => {
    const inlineTokens: Token[] = [];
    const nestedLists: Tokens.List[] = [];

    for (const child of item.tokens) {
      if (
        child.type === "list" &&
        "items" in child &&
        Array.isArray(child.items)
      ) {
        nestedLists.push(child as Tokens.List);
      } else {
        inlineTokens.push(child);
      }
    }

    const itemRuns = flattenInlineTokens(inlineTokens);
    if (itemRuns.length > 0) {
      const { inlines, rightText } = extractTrailingDate(itemRuns);
      blocks.push({
        type: "bullet",
        inlines,
        indexLabel: listToken.ordered ? `${startNum + idx}.` : undefined,
        depth,
        ...(rightText ? { rightText } : {}),
      });
    }

    for (const nested of nestedLists) {
      appendListBlocks(nested, blocks, depth + 1);
    }
  });
}

/**
 * Parses CV Markdown into normalized ATS blocks, splitting explicit pagebreak directives
 * (`\pagebreak` or `<!-- pagebreak -->`) cleanly into `{ type: "pagebreak" }`.
 */
export function parseCvMarkdownAst(markdown: string): CvBlock[] {
  const normalized = markdown.replace(/\r\n?/g, "\n");
  const segments = normalized.split(PAGEBREAK_SPLIT_REGEX);
  const blocks: CvBlock[] = [];
  let inHeaderIntro = false;

  segments.forEach((segment, segmentIdx) => {
    if (segmentIdx > 0) {
      blocks.push({ type: "pagebreak" });
      inHeaderIntro = false;
    }

    const trimmedSegment = segment.trim();
    if (!trimmedSegment) {
      return;
    }

    const tokens = marked.lexer(trimmedSegment, { gfm: true, breaks: false });

    for (const token of tokens) {
      if (token.type === "space") {
        continue;
      }

      if (token.type === "heading") {
        const level = token.depth <= 1 ? 1 : token.depth === 2 ? 2 : 3;
        if (level === 1) {
          inHeaderIntro = true;
        } else if (level >= 2) {
          inHeaderIntro = false;
        }
        blocks.push({
          type: "heading",
          level,
          inlines: flattenInlineTokens(token.tokens),
        });
        continue;
      }

      if (token.type === "hr") {
        inHeaderIntro = false;
        blocks.push({ type: "divider" });
        continue;
      }

      if (token.type === "paragraph" || token.type === "text") {
        const inlineRuns = flattenInlineTokens(
          "tokens" in token ? token.tokens : undefined,
        );
        const rawLines = splitParagraphOnSoftBreaks(
          inlineRuns.length > 0
            ? inlineRuns
            : [{ type: "text", text: token.text }],
        );
        for (const lineRuns of rawLines) {
          const plainLine = lineRuns
            .map((r) => r.text)
            .join("")
            .trim();
          const hasLink = lineRuns.some((r) => r.type === "link");
          const looksLikeContact =
            hasLink ||
            plainLine.includes("@") ||
            plainLine.includes("|") ||
            /https?:\/\//i.test(plainLine) ||
            /\d{7,}/.test(plainLine.replace(/[\s\-().+]/g, ""));
          const extracted = inHeaderIntro
            ? { inlines: lineRuns, rightText: undefined }
            : extractTrailingDate(lineRuns);
          blocks.push({
            type: "paragraph",
            inlines: extracted.inlines,
            centered: inHeaderIntro,
            ...(inHeaderIntro && !looksLikeContact && plainLine.length > 0
              ? { isJobTitle: true }
              : {}),
            ...(extracted.rightText ? { rightText: extracted.rightText } : {}),
          });
        }
        continue;
      }

      if (
        token.type === "list" &&
        "items" in token &&
        Array.isArray(token.items)
      ) {
        inHeaderIntro = false;
        appendListBlocks(token as Tokens.List, blocks, 0);
        continue;
      }

      if (token.type === "blockquote") {
        inHeaderIntro = false;
        const runs = flattenInlineTokens(token.tokens);
        if (runs.length > 0) {
          blocks.push({ type: "paragraph", inlines: runs, centered: false });
        }
      }
    }
  });

  return blocks;
}

function estimateBlockHeightPt(
  block: CvBlock,
  layout: ResolvedA4Layout,
): number {
  if (block.type === "pagebreak") return 0;
  if (block.type === "divider") return 10;

  const plainText = block.inlines.map((r) => r.text).join("");
  if (block.type === "heading") {
    if (block.level === 1) {
      const charsPerLine = Math.max(24, Math.round(46 / layout.bodyScale));
      const lines = Math.max(1, Math.ceil(plainText.length / charsPerLine));
      return lines * layout.H1_LINE_HEIGHT_PT + 4;
    }
    if (block.level === 2) {
      return layout.H2_LINE_HEIGHT_PT + 13;
    }
    return layout.H3_LINE_HEIGHT_PT + 7;
  }

  if (block.type === "bullet") {
    // 523pt usable width minus indent fits ~104 average 9.5pt characters per line at depth 0
    const indentChars = Math.min(block.depth ?? 0, 3) * 3;
    const baseChars = Math.max(70, 104 - indentChars);
    const charsPerLine = Math.max(55, Math.round(baseChars / layout.bodyScale));
    const lines = Math.max(1, Math.ceil(plainText.length / charsPerLine));
    return lines * layout.BODY_LINE_HEIGHT_PT + 2.5;
  }

  const baseChars = block.centered ? 104 : 108;
  const charsPerLine = Math.max(55, Math.round(baseChars / layout.bodyScale));
  const lineHeight = block.centered
    ? block.isJobTitle
      ? layout.JOB_TITLE_LINE_HEIGHT_PT
      : layout.CONTACT_LINE_HEIGHT_PT
    : layout.BODY_LINE_HEIGHT_PT;
  const lines = Math.max(1, Math.ceil(plainText.length / charsPerLine));
  return lines * lineHeight + 3.5;
}

function shouldKeepWithNext(block: CvBlock): boolean {
  if (block.type === "heading" && (block.level === 2 || block.level === 3)) {
    return true;
  }
  if (
    block.type === "paragraph" &&
    !block.centered &&
    block.inlines.length > 0
  ) {
    const first = block.inlines[0]!;
    const plainLength = block.inlines.map((r) => r.text).join("").length;
    // Company / Project header line (e.g. **Samsung R&D** or **AI Asset Hub**) should stay with its role/bullets
    if (first.bold && plainLength <= 140) {
      return true;
    }
  }
  return false;
}

/**
 * Splits normalized AST blocks into A4 pages using shared height constants and
 * explicit `pagebreak` markers, preventing orphan headings or project headers at page bottoms.
 */
export function paginateCvBlocks(
  blocks: CvBlock[],
  typography?: Partial<CvTypographySettings>,
): CvBlock[][] {
  const layout = resolveA4Layout(typography);
  const pages: CvBlock[][] = [];
  let currentPage: CvBlock[] = [];
  let currentHeightPt = 0;

  function pushPage(): void {
    if (currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      currentHeightPt = 0;
    }
  }

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i]!;

    if (block.type === "pagebreak") {
      pushPage();
      continue;
    }

    const blockHeight = estimateBlockHeightPt(block, layout);
    let requiredHeight = blockHeight;

    if (shouldKeepWithNext(block)) {
      let lookahead = 0;
      for (let j = i + 1; j < blocks.length && j <= i + 2; j += 1) {
        const follower = blocks[j]!;
        if (follower.type === "pagebreak") break;
        lookahead += estimateBlockHeightPt(follower, layout);
        if (!shouldKeepWithNext(follower)) break;
      }
      requiredHeight += lookahead;
    }

    if (
      currentPage.length > 0 &&
      currentHeightPt + requiredHeight > layout.CONTENT_HEIGHT_PT
    ) {
      pushPage();
    }

    currentPage.push(block);
    currentHeightPt += blockHeight;
  }

  if (currentPage.length > 0 || pages.length === 0) {
    pages.push(currentPage);
  }

  return pages;
}

/**
 * Builds the default accent-free ASCII `.pdf` filename from candidate H1 name
 * (falling back to account user name), job title, and company name.
 */
export function buildDefaultPdfFileName(input: {
  markdown: string;
  userName?: string | null;
  jobTitle?: string | null;
  companyName?: string | null;
}): string {
  const blocks = parseCvMarkdownAst(input.markdown);
  const h1 = blocks.find(
    (b): b is Extract<CvBlock, { type: "heading" }> =>
      b.type === "heading" && b.level === 1,
  );
  const h1Name = h1?.inlines
    .map((r) => r.text)
    .join("")
    .trim();
  const candidateName =
    h1Name && h1Name.length >= 2 && h1Name.length <= 80
      ? h1Name
      : input.userName;

  return toAsciiFileName(
    [candidateName, input.jobTitle, input.companyName],
    "resume-cv",
  );
}
