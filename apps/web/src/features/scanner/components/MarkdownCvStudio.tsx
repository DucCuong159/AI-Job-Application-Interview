"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { markdown as markdownLanguage } from "@codemirror/lang-markdown";
import {
  Decoration,
  EditorView,
  StateEffect,
  StateField,
  type DecorationSet,
} from "@uiw/react-codemirror";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  FileText,
  Loader2,
  Pencil,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  CV_FONT_OPTIONS,
  DEFAULT_CV_TYPOGRAPHY,
  buildDefaultPdfFileName,
  isCvFontFamily,
  paginateCvBlocks,
  parseCvMarkdownAst,
  resolveA4Layout,
  type CvFontFamily,
  type CvTypographySettings,
} from "../lib/cv-markdown-ast";
import { MarkdownCvPreview } from "./MarkdownCvPreview";

const CodeMirror = dynamic(() => import("@uiw/react-codemirror"), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-[600px] items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500">
      Loading Markdown editor...
    </div>
  ),
});

export type StudioSaveStatus = "idle" | "saving" | "saved" | "error";

export interface AppliedLineSignal {
  lineNumber: number;
  seq: number;
}

interface MarkdownCvStudioProps {
  cvText: string;
  onChangeCvText: (nextText: string) => void;
  activeTab: "edit" | "preview" | "jd";
  onChangeActiveTab: (nextTab: "edit" | "preview" | "jd") => void;
  jdText: string;
  liveScore: number;
  wordCount: number;
  isEdited: boolean;
  saveStatus: StudioSaveStatus;
  onResetToScanned: () => void;
  disabled?: boolean;
  userName: string;
  jobTitle: string;
  companyName: string;
  appliedLineSignal?: AppliedLineSignal | null;
}

const setAppliedLineEffect = StateEffect.define<number | null>();

const appliedLineField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    let next = tr.docChanged ? Decoration.none : decorations.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setAppliedLineEffect)) {
        if (effect.value === null) {
          return Decoration.none;
        }
        const clampedLine = Math.max(
          1,
          Math.min(effect.value, tr.state.doc.lines),
        );
        const lineInfo = tr.state.doc.line(clampedLine);
        next = Decoration.set([
          Decoration.line({
            attributes: { class: "cm-applied-highlight-line" },
          }).range(lineInfo.from),
        ]);
      }
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const CODEMIRROR_EXTENSIONS = [
  markdownLanguage(),
  EditorView.lineWrapping,
  appliedLineField,
];

function getScoreBadgeClasses(score: number): string {
  if (score >= 75) {
    return "border-emerald-300 bg-emerald-50 text-emerald-700";
  }
  if (score >= 50) {
    return "border-amber-300 bg-amber-50 text-amber-700";
  }
  return "border-red-300 bg-red-50 text-red-700";
}

const TYPOGRAPHY_STORAGE_KEY = "career-os:cv-typography:v1";
const typographyListeners = new Set<() => void>();
let cachedRawTypography: string | null | undefined;
let cachedParsedTypography: CvTypographySettings = DEFAULT_CV_TYPOGRAPHY;

function normalizeStoredTypography(raw: string | null): CvTypographySettings {
  if (!raw) return DEFAULT_CV_TYPOGRAPHY;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return DEFAULT_CV_TYPOGRAPHY;
    const record = parsed as Record<string, unknown>;
    const resolved = resolveA4Layout({
      fontFamily: isCvFontFamily(record.fontFamily)
        ? record.fontFamily
        : DEFAULT_CV_TYPOGRAPHY.fontFamily,
      bodyFontSizePt:
        typeof record.bodyFontSizePt === "number"
          ? record.bodyFontSizePt
          : DEFAULT_CV_TYPOGRAPHY.bodyFontSizePt,
      lineHeightRatio:
        typeof record.lineHeightRatio === "number"
          ? record.lineHeightRatio
          : DEFAULT_CV_TYPOGRAPHY.lineHeightRatio,
    });
    return {
      fontFamily: resolved.fontFamily,
      bodyFontSizePt: resolved.BODY_FONT_SIZE_PT,
      lineHeightRatio: resolved.lineHeightRatio,
    };
  } catch {
    return DEFAULT_CV_TYPOGRAPHY;
  }
}

function subscribeTypography(listener: () => void): () => void {
  typographyListeners.add(listener);
  if (typeof window === "undefined") {
    return () => typographyListeners.delete(listener);
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === TYPOGRAPHY_STORAGE_KEY) {
      cachedRawTypography = undefined;
      listener();
    }
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    typographyListeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

function getTypographySnapshot(): CvTypographySettings {
  if (typeof window === "undefined") return DEFAULT_CV_TYPOGRAPHY;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(TYPOGRAPHY_STORAGE_KEY);
  } catch {
    return DEFAULT_CV_TYPOGRAPHY;
  }
  if (raw !== cachedRawTypography) {
    cachedRawTypography = raw;
    cachedParsedTypography = normalizeStoredTypography(raw);
  }
  return cachedParsedTypography;
}

function getTypographyServerSnapshot(): CvTypographySettings {
  return DEFAULT_CV_TYPOGRAPHY;
}

function persistTypography(next: CvTypographySettings): void {
  const serialized = JSON.stringify(next);
  cachedRawTypography = serialized;
  cachedParsedTypography = next;
  try {
    window.localStorage.setItem(TYPOGRAPHY_STORAGE_KEY, serialized);
  } catch {
    // Storage quota or privacy mode may reject writes
  }
  typographyListeners.forEach((listener) => listener());
}

function isDefaultTypography(typography: CvTypographySettings): boolean {
  return (
    typography.fontFamily === DEFAULT_CV_TYPOGRAPHY.fontFamily &&
    typography.bodyFontSizePt === DEFAULT_CV_TYPOGRAPHY.bodyFontSizePt &&
    typography.lineHeightRatio === DEFAULT_CV_TYPOGRAPHY.lineHeightRatio
  );
}

export function MarkdownCvStudio({
  cvText,
  onChangeCvText,
  activeTab,
  onChangeActiveTab,
  jdText,
  liveScore,
  wordCount,
  isEdited,
  saveStatus,
  onResetToScanned,
  disabled = false,
  userName,
  jobTitle,
  companyName,
  appliedLineSignal = null,
}: MarkdownCvStudioProps) {
  const [copiedJd, setCopiedJd] = React.useState(false);
  const [isExportingPdf, setIsExportingPdf] = React.useState(false);
  const [pdfError, setPdfError] = React.useState<string | null>(null);
  const [customFileName, setCustomFileName] = React.useState<string | null>(
    null,
  );
  const [isThemeBarOpen, setIsThemeBarOpen] = React.useState(false);
  const typography = React.useSyncExternalStore(
    subscribeTypography,
    getTypographySnapshot,
    getTypographyServerSnapshot,
  );
  const isTypographyCustomized = !isDefaultTypography(typography);
  const editorViewRef = React.useRef<EditorView | null>(null);
  const consumedSignalSeqRef = React.useRef<number | null>(null);

  const applyHighlightToView = React.useCallback(
    (view: EditorView, signal: AppliedLineSignal) => {
      if (consumedSignalSeqRef.current === signal.seq) return;
      consumedSignalSeqRef.current = signal.seq;

      const clampedLine = Math.max(
        1,
        Math.min(signal.lineNumber, view.state.doc.lines),
      );
      const lineInfo = view.state.doc.line(clampedLine);
      view.dispatch({
        selection: { anchor: lineInfo.from },
        effects: [
          setAppliedLineEffect.of(clampedLine),
          EditorView.scrollIntoView(lineInfo.from, { y: "center" }),
        ],
      });
      view.focus();
    },
    [],
  );

  React.useEffect(() => {
    if (!appliedLineSignal || activeTab !== "edit") return;

    const frameId = window.requestAnimationFrame(() => {
      if (editorViewRef.current) {
        applyHighlightToView(editorViewRef.current, appliedLineSignal);
      }
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [appliedLineSignal, activeTab, applyHighlightToView]);

  const defaultFileName = React.useMemo(
    () =>
      buildDefaultPdfFileName({
        markdown: cvText,
        userName,
        jobTitle,
        companyName,
      }),
    [cvText, userName, jobTitle, companyName],
  );
  const fileName = customFileName ?? defaultFileName;

  const pageCount = React.useMemo(
    () => paginateCvBlocks(parseCvMarkdownAst(cvText), typography).length,
    [cvText, typography],
  );

  function updateTypography(patch: Partial<CvTypographySettings>) {
    const resolved = resolveA4Layout({ ...typography, ...patch });
    persistTypography({
      fontFamily: resolved.fontFamily,
      bodyFontSizePt: resolved.BODY_FONT_SIZE_PT,
      lineHeightRatio: resolved.lineHeightRatio,
    });
  }

  function handleToggleThemeBar() {
    if (activeTab === "jd") {
      onChangeActiveTab("preview");
      setIsThemeBarOpen(true);
      return;
    }
    setIsThemeBarOpen((prev) => !prev);
  }

  async function handleCopyJd() {
    try {
      await navigator.clipboard?.writeText(jdText);
      setCopiedJd(true);
      window.setTimeout(() => setCopiedJd(false), 1600);
    } catch {
      // Clipboard API may be blocked in restricted browser contexts
    }
  }

  function handleInsertPageBreak() {
    if (disabled) return;
    const suffix = cvText.endsWith("\n")
      ? "\n\\pagebreak\n\n"
      : "\n\n\\pagebreak\n\n";
    onChangeCvText(`${cvText}${suffix}`);
  }

  async function handleDownloadPdf() {
    if (isExportingPdf) return;
    setPdfError(null);
    setIsExportingPdf(true);

    try {
      const { downloadCvAsPdf } = await import("./CvPdfDocument");
      await downloadCvAsPdf(cvText, fileName, typography);
    } catch (error: unknown) {
      setPdfError(
        error instanceof Error
          ? `Failed to generate PDF: ${error.message}`
          : "Failed to generate PDF.",
      );
    } finally {
      setIsExportingPdf(false);
    }
  }

  return (
    <Card className="flex flex-col lg:sticky lg:top-6">
      <CardHeader className="space-y-3 border-b border-slate-200 pb-3">
        {/* Top Row: ATS Status Badges & Mode Switcher Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="toggle-ats-theme-btn"
              aria-expanded={isThemeBarOpen && activeTab !== "jd"}
              aria-controls="cv-typography-bar"
              onClick={handleToggleThemeBar}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors ${
                isThemeBarOpen && activeTab !== "jd"
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              <span>ATS theme</span>
              {isTypographyCustomized ? (
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    isThemeBarOpen && activeTab !== "jd"
                      ? "bg-emerald-400"
                      : "bg-blue-600"
                  }`}
                />
              ) : null}
              {isThemeBarOpen && activeTab !== "jd" ? (
                <ChevronUp className="h-3 w-3 opacity-80" />
              ) : (
                <ChevronDown className="h-3 w-3 opacity-80" />
              )}
            </button>
            <span
              data-testid="studio-live-score"
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${getScoreBadgeClasses(liveScore)}`}
            >
              {liveScore}/100
            </span>
            <Badge
              data-testid="studio-edit-status-badge"
              variant={isEdited ? "secondary" : "outline"}
              className={
                isEdited
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
              }
            >
              {isEdited ? "Edited" : "Scanned"}
            </Badge>
            <span
              data-testid="studio-save-status"
              className="text-xs text-slate-500"
            >
              {saveStatus === "saving"
                ? "Saving..."
                : saveStatus === "error"
                  ? "Save failed"
                  : saveStatus === "saved"
                    ? "Saved"
                    : "Synced"}
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Markdown CV Studio views"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "edit"}
              onClick={() => onChangeActiveTab("edit")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                activeTab === "edit"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "preview"}
              onClick={() => onChangeActiveTab("preview")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                activeTab === "preview"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Preview
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "jd"}
              onClick={() => onChangeActiveTab("jd")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                activeTab === "jd"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Job Description
            </button>
          </div>
        </div>

        {isThemeBarOpen && activeTab !== "jd" ? (
          <div
            id="cv-typography-bar"
            data-testid="cv-typography-bar"
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
          >
            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="font-medium text-slate-700">Font</span>
              <select
                aria-label="CV font family"
                value={typography.fontFamily}
                onChange={(event) =>
                  updateTypography({
                    fontFamily: event.target.value as CvFontFamily,
                  })
                }
                className="h-6 rounded border border-slate-200 bg-white px-1.5 text-xs font-medium text-slate-800 focus:border-slate-400 focus:outline-none"
              >
                {CV_FONT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="font-medium text-slate-700">Cỡ chữ</span>
              <input
                type="range"
                aria-label="CV font size"
                min={8.5}
                max={11.5}
                step={0.5}
                value={typography.bodyFontSizePt}
                onChange={(event) =>
                  updateTypography({
                    bodyFontSizePt: Number(event.target.value),
                  })
                }
                className="h-1.5 w-20 cursor-pointer accent-slate-900"
              />
              <span className="w-9 font-mono text-[11px] font-medium text-slate-700 tabular-nums">
                {typography.bodyFontSizePt.toFixed(1)}pt
              </span>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="font-medium text-slate-700">Giãn dòng</span>
              <input
                type="range"
                aria-label="CV line spacing"
                min={1.1}
                max={1.8}
                step={0.1}
                value={typography.lineHeightRatio}
                onChange={(event) =>
                  updateTypography({
                    lineHeightRatio: Number(event.target.value),
                  })
                }
                className="h-1.5 w-20 cursor-pointer accent-slate-900"
              />
              <span className="w-7 font-mono text-[11px] font-medium text-slate-700 tabular-nums">
                {typography.lineHeightRatio.toFixed(1)}
              </span>
            </label>

            <button
              type="button"
              aria-label="Reset typography"
              title="Reset font, size, and line spacing"
              disabled={!isTypographyCustomized}
              onClick={() => persistTypography(DEFAULT_CV_TYPOGRAPHY)}
              className="ml-auto inline-flex h-6 items-center gap-1 rounded border border-slate-200 bg-white px-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          </div>
        ) : null}

        {/* Second Row: CV Utilities or JD Actions */}
        {activeTab === "jd" ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-600">
              Original Job Description ({jdText.length.toLocaleString()}{" "}
              characters)
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopyJd}
              className="h-8"
            >
              {copiedJd ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedJd ? "Copied JD" : "Copy JD"}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>
                {wordCount} words • {pageCount}{" "}
                {pageCount === 1 ? "page" : "pages"}
              </span>

              {activeTab === "edit" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={handleInsertPageBreak}
                  disabled={disabled}
                  className="h-7 px-2 text-xs"
                >
                  <Scissors className="h-3.5 w-3.5" />+ Page Break
                </Button>
              ) : null}

              {isEdited ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onResetToScanned}
                  disabled={disabled}
                  className="h-7 px-2 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset to Scanned
                </Button>
              ) : null}
            </div>

            <div className="flex flex-1 flex-wrap items-center justify-end gap-1.5 sm:flex-initial">
              <Input
                aria-label="PDF file name"
                value={fileName}
                onChange={(event) => setCustomFileName(event.target.value)}
                className="h-8 w-48 font-mono text-xs sm:w-56"
                placeholder="resume-cv.pdf"
              />
              <Button
                type="button"
                size="sm"
                onClick={handleDownloadPdf}
                disabled={isExportingPdf || !cvText.trim()}
                className="h-8 gap-1.5 bg-blue-600 text-white hover:bg-blue-700"
              >
                {isExportingPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {isExportingPdf ? "Exporting..." : "Download PDF"}
              </Button>
            </div>
          </div>
        )}

        {pdfError && activeTab !== "jd" ? (
          <p className="text-xs text-red-600">{pdfError}</p>
        ) : null}
      </CardHeader>

      <CardContent className="flex-1 pt-4">
        {activeTab === "edit" ? (
          <div className="space-y-1.5">
            <div className="overflow-hidden rounded-lg border border-slate-200 text-xs">
              <CodeMirror
                value={cvText}
                height="620px"
                theme="light"
                extensions={CODEMIRROR_EXTENSIONS}
                editable={!disabled}
                basicSetup={{
                  lineNumbers: true,
                  foldGutter: false,
                  highlightActiveLineGutter: true,
                  highlightActiveLine: true,
                  history: true,
                  bracketMatching: false,
                }}
                onCreateEditor={(view) => {
                  editorViewRef.current = view;
                  if (appliedLineSignal) {
                    window.requestAnimationFrame(() => {
                      applyHighlightToView(view, appliedLineSignal);
                    });
                  }
                }}
                onChange={(nextValue) => onChangeCvText(nextValue)}
              />
            </div>
          </div>
        ) : activeTab === "preview" ? (
          <MarkdownCvPreview markdown={cvText} typography={typography} />
        ) : (
          <pre className="max-h-[640px] overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-800">
            {jdText}
          </pre>
        )}
      </CardContent>
    </Card>
  );
}
