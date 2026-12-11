export type CvParseErrorCode =
  | "UNSUPPORTED_FILE_TYPE"
  | "FILE_TOO_LARGE"
  | "PDF_TOO_MANY_PAGES"
  | "CV_TEXT_TOO_SHORT"
  | "CV_TEXT_TOO_LONG"
  | "FILE_UNREADABLE";

export class CvParseError extends Error {
  public readonly code: CvParseErrorCode;
  public readonly statusCode: number;

  constructor(code: CvParseErrorCode, statusCode: number, message: string) {
    super(message);
    this.name = "CvParseError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export type CvParseInput =
  | {
      buffer: Buffer;
      fileName: string;
      mimeType?: string;
    }
  | {
      rawText: string;
    };

export interface CvParseResult {
  text: string;
  sourceType: "pdf" | "text";
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_PAGES = 30;
const MIN_CV_TEXT_LENGTH = 100;
const MAX_CV_TEXT_LENGTH = 100_000;
const PDF_HEADER_SCAN_BYTES = 1024;
const PDF_LINE_Y_TOLERANCE_PT = 2.5;
const PDF_COLUMN_GAP_PT = 28;
const PDF_WORD_GAP_PT = 1.2;
const FAUX_BOLD_X_OFFSET_PT = 0.8;
const FAUX_ITALIC_SKEW_THRESHOLD = 0.12;

const PDF_MAGIC = Buffer.from("%PDF-");
const BOLD_FONT_REGEX =
  /bold|semibold|demibold|extrabold|ultrabold|black|heavy|[-_](?:bd|bol)(?=[-_+]|$)|\b[7-9]00\b/i;
const ITALIC_FONT_REGEX = /italic|oblique|slant|[-_](?:it|ob)(?=[-_+]|$)/i;
const HAS_ALNUM_REGEX = /[\p{L}\p{N}]/u;
const LEADING_BULLET_REGEX = /^([•▪◦●○■□▸►])\s*/;

interface PdfTextItemLike {
  str: string;
  fontName?: string;
  transform?: number[];
  width?: number;
}

interface PdfFontStyleInfo {
  fontFamily?: string;
}

interface PdfResolvedFontObj {
  name?: string;
  bold?: boolean;
  italic?: boolean;
  black?: boolean;
}

interface PdfCommonObjsLike {
  has?(name: string): boolean;
  get?(name: string): PdfResolvedFontObj | undefined;
}

interface PdfPageLike {
  getOperatorList?(): Promise<unknown>;
  getTextContent(): Promise<{
    items: Array<PdfTextItemLike | Record<string, unknown>>;
    styles?: Record<string, PdfFontStyleInfo | undefined>;
  }>;
  commonObjs?: PdfCommonObjsLike;
  cleanup?(): void;
}

interface PdfDocumentLike {
  numPages: number;
  getPage?(pageNumber: number): Promise<PdfPageLike>;
}

interface StyledPdfSpan {
  text: string;
  bold: boolean;
  italic: boolean;
}

/**
 * Per ISO 32000-1 / PDF 1.7 (Appendix H) and pdf.js, %PDF- may appear anywhere
 * within the first 1024 bytes when preceded by a UTF-8 BOM, whitespace, or preamble.
 */
function hasPdfSignature(buffer: Buffer): boolean {
  if (buffer.length < PDF_MAGIC.length) {
    return false;
  }
  const headerSlice = buffer.subarray(
    0,
    Math.min(buffer.length, PDF_HEADER_SCAN_BYTES),
  );
  return headerSlice.indexOf(PDF_MAGIC) !== -1;
}

export function stripNullBytes(value: string): string {
  return value.replaceAll("\0", "");
}

export function sanitizeCvText(rawText: string): string {
  const withoutNul = stripNullBytes(rawText)
    .replace(/\r\n?/g, "\n")
    // Replace private-use PDF glyph icons / replacement chars between tokens with clean separator
    .replace(/[\uE000-\uF8FF\uFFFD]+/g, " | ")
    // Put inline bullet characters on their own line
    .replace(/\s*•\s*/g, "\n- ");

  const lines = withoutNul.split("\n").map((line) =>
    line
      .replace(/[ \t]+/g, " ")
      .replace(/(?:\s*\|\s*){2,}/g, " | ")
      .replace(/^\|\s*|\s*\|$/g, "")
      .trim(),
  );

  // Collapse consecutive blank lines while keeping paragraph separation
  const cleanedLines: string[] = [];
  let blankRun = 0;
  for (const line of lines) {
    if (line.length === 0) {
      blankRun += 1;
      if (blankRun <= 1 && cleanedLines.length > 0) {
        cleanedLines.push("");
      }
    } else {
      blankRun = 0;
      cleanedLines.push(line);
    }
  }

  return cleanedLines.join("\n").trim();
}

function normalizeAndValidateText(
  rawText: string,
  sourceType: CvParseResult["sourceType"],
): CvParseResult {
  const normalized = sanitizeCvText(rawText);

  if (normalized.length < MIN_CV_TEXT_LENGTH) {
    throw new CvParseError(
      "CV_TEXT_TOO_SHORT",
      422,
      "Extracted CV text is too short (minimum 100 characters). If you uploaded a scanned PDF, please upload a text-based PDF or paste raw text.",
    );
  }

  if (normalized.length > MAX_CV_TEXT_LENGTH) {
    throw new CvParseError(
      "CV_TEXT_TOO_LONG",
      422,
      `CV text exceeds maximum allowed length of ${MAX_CV_TEXT_LENGTH.toLocaleString()} characters.`,
    );
  }

  return { text: normalized, sourceType };
}

function assertValidPdfFile(
  buffer: Buffer,
  fileName: string,
  mimeType?: string,
): void {
  const lowerName = fileName.toLowerCase();
  const normalizedMime = mimeType?.toLowerCase().trim();

  if (lowerName.endsWith(".pdf") || normalizedMime === "application/pdf") {
    if (
      !lowerName.endsWith(".pdf") ||
      (normalizedMime && normalizedMime !== "application/pdf")
    ) {
      throw new CvParseError(
        "UNSUPPORTED_FILE_TYPE",
        415,
        "File extension and MIME type do not match PDF.",
      );
    }
    if (!hasPdfSignature(buffer)) {
      throw new CvParseError(
        "UNSUPPORTED_FILE_TYPE",
        415,
        "Invalid PDF file signature.",
      );
    }
    return;
  }

  throw new CvParseError(
    "UNSUPPORTED_FILE_TYPE",
    415,
    "Unsupported file type. Please upload a PDF file.",
  );
}

function isPdfTextItem(value: unknown): value is PdfTextItemLike {
  return (
    typeof value === "object" &&
    value !== null &&
    "str" in value &&
    typeof (value as { str: unknown }).str === "string"
  );
}

function resolvePdfFontFlags(
  fontName: string | undefined,
  styles: Record<string, PdfFontStyleInfo | undefined> | undefined,
  commonObjs: PdfCommonObjsLike | undefined,
  transform: number[],
): { bold: boolean; italic: boolean } {
  const skewX =
    typeof transform[2] === "number" && Number.isFinite(transform[2])
      ? transform[2]
      : 0;
  const scaleY =
    typeof transform[3] === "number" && Number.isFinite(transform[3])
      ? transform[3]
      : 0;
  const fauxItalic =
    scaleY !== 0 && Math.abs(skewX / scaleY) > FAUX_ITALIC_SKEW_THRESHOLD;

  if (!fontName) {
    return { bold: false, italic: fauxItalic };
  }

  let descriptor = fontName;
  const fontFamily = styles?.[fontName]?.fontFamily;
  if (fontFamily) {
    descriptor += ` ${fontFamily}`;
  }

  let descriptorBold = false;
  let descriptorItalic = false;

  try {
    if (commonObjs?.has?.(fontName)) {
      const resolved = commonObjs.get?.(fontName);
      if (resolved?.name) {
        descriptor += ` ${resolved.name}`;
      }
      descriptorBold = Boolean(resolved?.bold || resolved?.black);
      descriptorItalic = Boolean(resolved?.italic);
    }
  } catch {
    // Ignore unresolved PDF commonObjs descriptors and fall back to style/fontName
  }

  return {
    bold: descriptorBold || BOLD_FONT_REGEX.test(descriptor),
    italic:
      descriptorItalic || fauxItalic || ITALIC_FONT_REGEX.test(descriptor),
  };
}

function formatStyledSpan(span: StyledPdfSpan): string {
  if (!span.bold && !span.italic) {
    return span.text;
  }
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(span.text);
  if (!match) {
    return span.text;
  }
  const leading = match[1] ?? "";
  const core = match[2] ?? "";
  const trailing = match[3] ?? "";
  if (!core || !HAS_ALNUM_REGEX.test(core)) {
    return span.text;
  }
  const marker = span.bold && span.italic ? "***" : span.bold ? "**" : "*";
  return `${leading}${marker}${core}${marker}${trailing}`;
}

function formatPdfPageLines(
  items: Array<PdfTextItemLike | Record<string, unknown>>,
  styles: Record<string, PdfFontStyleInfo | undefined> | undefined,
  commonObjs: PdfCommonObjsLike | undefined,
): string {
  interface PositionedItem {
    x: number;
    y: number;
    width: number;
    str: string;
    bold: boolean;
    italic: boolean;
  }

  const positioned: PositionedItem[] = [];
  for (const rawItem of items) {
    if (!isPdfTextItem(rawItem)) continue;
    const text = stripNullBytes(rawItem.str);
    if (text.length === 0) continue;

    const transform = Array.isArray(rawItem.transform) ? rawItem.transform : [];
    const x =
      typeof transform[4] === "number" && Number.isFinite(transform[4])
        ? transform[4]
        : 0;
    const y =
      typeof transform[5] === "number" && Number.isFinite(transform[5])
        ? transform[5]
        : 0;
    const width =
      typeof rawItem.width === "number" && Number.isFinite(rawItem.width)
        ? rawItem.width
        : 0;
    const flags = resolvePdfFontFlags(
      rawItem.fontName,
      styles,
      commonObjs,
      transform,
    );
    positioned.push({
      x,
      y,
      width,
      str: text,
      bold: flags.bold,
      italic: flags.italic,
    });
  }

  if (positioned.length === 0) {
    return "";
  }

  // Group into visual lines by Y-coordinate (PDF origin is bottom-left, so sort Y descending).
  positioned.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Array<{ y: number; items: PositionedItem[] }> = [];

  for (const item of positioned) {
    const existingLine = lines.find(
      (line) => Math.abs(line.y - item.y) <= PDF_LINE_Y_TOLERANCE_PT,
    );
    if (existingLine) {
      existingLine.items.push(item);
    } else {
      lines.push({ y: item.y, items: [item] });
    }
  }

  lines.sort((a, b) => b.y - a.y);

  const renderedLines: string[] = [];
  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);

    // Collapse faux-bold double-struck items printed within < 0.8pt horizontal offset.
    const dedupedItems: PositionedItem[] = [];
    for (const item of line.items) {
      const prev = dedupedItems[dedupedItems.length - 1];
      if (
        prev &&
        prev.str === item.str &&
        Math.abs(item.x - prev.x) < FAUX_BOLD_X_OFFSET_PT
      ) {
        prev.bold = true;
        continue;
      }
      dedupedItems.push(item);
    }

    const spans: StyledPdfSpan[] = [];
    let prevRightX: number | null = null;
    let prevText = "";

    const pushSpan = (text: string, bold: boolean, italic: boolean) => {
      const last = spans[spans.length - 1];
      if (last && last.bold === bold && last.italic === italic) {
        last.text += text;
      } else {
        spans.push({ text, bold, italic });
      }
    };

    for (let idx = 0; idx < dedupedItems.length; idx += 1) {
      const item = dedupedItems[idx];
      if (!item) continue;

      if (prevRightX !== null) {
        const gap = item.x - prevRightX;
        if (gap > PDF_COLUMN_GAP_PT) {
          pushSpan(" | ", false, false);
        } else if (
          gap > PDF_WORD_GAP_PT &&
          !/\s$/.test(prevText) &&
          !/^\s/.test(item.str)
        ) {
          const prevSpan = spans[spans.length - 1];
          const sameStyle =
            prevSpan !== undefined &&
            prevSpan.bold === item.bold &&
            prevSpan.italic === item.italic;
          pushSpan(
            " ",
            sameStyle ? item.bold : false,
            sameStyle ? item.italic : false,
          );
        }
      }

      // Bridge unstyled whitespace-only runs between two identically styled runs.
      const prevSpan = spans[spans.length - 1];
      const nextItem = dedupedItems[idx + 1];
      if (
        item.str.trim().length === 0 &&
        prevSpan &&
        nextItem &&
        (prevSpan.bold || prevSpan.italic) &&
        prevSpan.bold === nextItem.bold &&
        prevSpan.italic === nextItem.italic &&
        nextItem.x - (item.x + Math.max(0, item.width)) <= PDF_COLUMN_GAP_PT
      ) {
        pushSpan(item.str, prevSpan.bold, prevSpan.italic);
      } else {
        // Normalize bullet glyphs into unstyled "- " so bullets never become bold/italic markers.
        const bulletMatch =
          spans.length === 0 ? LEADING_BULLET_REGEX.exec(item.str) : null;
        if (bulletMatch) {
          pushSpan("- ", false, false);
          const rest = item.str.slice(bulletMatch[0].length);
          if (rest.length > 0) {
            pushSpan(rest, item.bold, item.italic);
          }
        } else {
          pushSpan(item.str, item.bold, item.italic);
        }
      }

      prevRightX = item.x + Math.max(0, item.width);
      prevText = item.str;
    }

    const formattedLine = spans
      .map(formatStyledSpan)
      .join("")
      .replace(/\*\*\*\s+\*\*\*/g, " ")
      .replace(/\*\*\s+\*\*/g, " ")
      .replace(/(?<!\*)\*\s+\*(?!\*)/g, " ")
      .trim();

    if (formattedLine.length > 0) {
      renderedLines.push(formattedLine);
    }
  }

  return renderedLines.join("\n");
}

async function extractRichPdfText(pdf: PdfDocumentLike): Promise<string> {
  if (typeof pdf.getPage !== "function") {
    return "";
  }

  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    try {
      if (typeof page.getOperatorList === "function") {
        try {
          await page.getOperatorList();
        } catch {
          // Non-fatal if operator list cannot be parsed; styles still fall back safely
        }
      }
      const content = await page.getTextContent();
      const pageText = formatPdfPageLines(
        content.items,
        content.styles,
        page.commonObjs,
      );
      if (pageText.length > 0) {
        pages.push(pageText);
      }
    } finally {
      page.cleanup?.();
    }
  }

  return pages.join("\n\n");
}

async function extractPdfText(buffer: Buffer): Promise<string> {
  try {
    const { getDocumentProxy, extractText } = await import("unpdf");
    const pdf = (await getDocumentProxy(
      new Uint8Array(buffer),
    )) as unknown as PdfDocumentLike;
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new CvParseError(
        "PDF_TOO_MANY_PAGES",
        422,
        `PDF exceeds maximum allowed page count of ${MAX_PDF_PAGES} pages.`,
      );
    }

    const richText = await extractRichPdfText(pdf);
    if (richText.trim().length > 0) {
      return richText;
    }

    const { text } = await extractText(
      pdf as unknown as Parameters<typeof extractText>[0],
      { mergePages: false },
    );
    if (Array.isArray(text)) {
      return text.join("\n\n");
    }
    return text;
  } catch (err) {
    if (err instanceof CvParseError) {
      throw err;
    }
    throw new CvParseError(
      "FILE_UNREADABLE",
      422,
      "Failed to read PDF file. The file may be corrupt or encrypted.",
    );
  }
}

/**
 * Parses and validates a CV from either raw text or an uploaded PDF file buffer.
 */
export async function parseCvInput(
  input: CvParseInput,
): Promise<CvParseResult> {
  if ("rawText" in input) {
    return normalizeAndValidateText(input.rawText, "text");
  }

  const { buffer, fileName, mimeType } = input;

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new CvParseError(
      "FILE_TOO_LARGE",
      413,
      "File size exceeds the 5MB limit.",
    );
  }

  assertValidPdfFile(buffer, fileName, mimeType);
  const extractedText = await extractPdfText(buffer);

  return normalizeAndValidateText(extractedText, "pdf");
}
