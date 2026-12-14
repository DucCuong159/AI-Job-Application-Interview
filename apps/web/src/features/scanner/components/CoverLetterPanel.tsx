"use client";

import * as React from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Languages,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import {
  countWords,
  type EmailLanguage,
  type GeneratedCoverLetterEntry,
  type GeneratedCoverLettersMap,
} from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api-client";

interface CoverLetterPanelProps {
  applicationId: string;
  initialCoverLetters?: GeneratedCoverLettersMap | null;
}

function getKeyForLanguage(
  lang: EmailLanguage,
): "cover_letter_en" | "cover_letter_vi" {
  return lang === "VI" ? "cover_letter_vi" : "cover_letter_en";
}

export function CoverLetterPanel({
  applicationId,
  initialCoverLetters = null,
}: CoverLetterPanelProps) {
  const [isOpen, setIsOpen] = React.useState(true);
  const [language, setLanguage] = React.useState<EmailLanguage>(() =>
    initialCoverLetters?.cover_letter_vi &&
    !initialCoverLetters?.cover_letter_en
      ? "VI"
      : "EN",
  );
  const [coverLetters, setCoverLetters] =
    React.useState<GeneratedCoverLettersMap>(initialCoverLetters ?? {});
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [saveStatusByLang, setSaveStatusByLang] = React.useState<
    Record<EmailLanguage, "idle" | "saving" | "saved" | "error">
  >({ EN: "idle", VI: "idle" });
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const saveTimersRef = React.useRef<Record<EmailLanguage, number | null>>({
    EN: null,
    VI: null,
  });
  const copyTimerRef = React.useRef<number | null>(null);
  const saveSeqRef = React.useRef<Record<EmailLanguage, number>>({
    EN: 0,
    VI: 0,
  });

  React.useEffect(() => {
    const timers = saveTimersRef.current;
    return () => {
      for (const id of Object.values(timers)) {
        if (id !== null) {
          window.clearTimeout(id);
        }
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const activeKey = getKeyForLanguage(language);
  const currentCoverLetter = coverLetters[activeKey];
  const saveStatus = saveStatusByLang[language];
  const wordCount = currentCoverLetter
    ? countWords(currentCoverLetter.content)
    : 0;
  const charCount = currentCoverLetter ? currentCoverLetter.content.length : 0;

  function setLangSaveStatus(
    targetLang: EmailLanguage,
    status: "idle" | "saving" | "saved" | "error",
  ) {
    setSaveStatusByLang((prev) =>
      prev[targetLang] === status ? prev : { ...prev, [targetLang]: status },
    );
  }

  async function persistCoverLetterDraft(
    targetLang: EmailLanguage,
    entry: GeneratedCoverLetterEntry,
  ) {
    const seq = ++saveSeqRef.current[targetLang];
    setLangSaveStatus(targetLang, "saving");

    try {
      const response = await apiFetch(`/api/scans/${applicationId}/cover-letter`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: targetLang,
          content: entry.content,
        }),
      });
      if (seq !== saveSeqRef.current[targetLang]) return;
      setLangSaveStatus(targetLang, response.ok ? "saved" : "error");
    } catch {
      if (seq !== saveSeqRef.current[targetLang]) return;
      setLangSaveStatus(targetLang, "error");
    }
  }

  function updateContent(value: string) {
    if (!currentCoverLetter) return;
    const nextEntry: GeneratedCoverLetterEntry = {
      ...currentCoverLetter,
      content: value,
    };
    const targetLang = language;

    setCoverLetters((prev) => ({
      ...prev,
      [activeKey]: nextEntry,
    }));

    const existingTimer = saveTimersRef.current[targetLang];
    if (existingTimer !== null) {
      window.clearTimeout(existingTimer);
      saveTimersRef.current[targetLang] = null;
    }

    if (nextEntry.content.trim().length > 0) {
      setLangSaveStatus(targetLang, "saving");
      saveTimersRef.current[targetLang] = window.setTimeout(() => {
        saveTimersRef.current[targetLang] = null;
        void persistCoverLetterDraft(targetLang, nextEntry);
      }, 1200);
    } else {
      saveSeqRef.current[targetLang] += 1;
      setLangSaveStatus(targetLang, "idle");
    }
  }

  async function handleGenerate(targetLang: EmailLanguage = language) {
    if (isGenerating) return;
    const pendingTimer = saveTimersRef.current[targetLang];
    if (pendingTimer !== null) {
      window.clearTimeout(pendingTimer);
      saveTimersRef.current[targetLang] = null;
    }
    saveSeqRef.current[targetLang] += 1;
    setLangSaveStatus(targetLang, "idle");
    setError(null);
    setIsGenerating(true);

    try {
      const response = await apiFetch(
        `/api/scans/${applicationId}/cover-letter`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language: targetLang }),
        },
      );

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        if (response.status === 429) {
          setError(
            payload?.error?.message ??
              "Rate limit reached (20 requests/hour). Please try again later.",
          );
          return;
        }
        setError(
          payload?.error?.message ??
            `Failed to generate cover letter (HTTP ${response.status}).`,
        );
        return;
      }

      const data = (await response.json()) as {
        coverLetter: GeneratedCoverLetterEntry;
        generatedCoverLetters: GeneratedCoverLettersMap;
      };
      const key = getKeyForLanguage(targetLang);
      setCoverLetters((prev) => ({
        ...prev,
        ...data.generatedCoverLetters,
        [key]: data.coverLetter,
      }));
    } catch {
      setError("Network error while generating cover letter.");
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleCopyCoverLetter() {
    if (!currentCoverLetter) return;
    try {
      await navigator.clipboard?.writeText(currentCoverLetter.content);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      // Clipboard API may be blocked in restricted browser contexts
    }
  }

  return (
    <Card>
      <CardHeader className={isOpen ? "pb-3" : "py-3.5"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base">Cover Letter</CardTitle>
          </div>
          <div className="flex items-center gap-1.5">
            {isOpen ? (
              <div
                role="group"
                aria-label="Cover letter language switch"
                className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5"
              >
                <Languages className="mx-1.5 h-3.5 w-3.5 text-slate-500" />
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => {
                    setLanguage("EN");
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                    language === "EN"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>English</span>
                  {coverLetters.cover_letter_en ? (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => {
                    setLanguage("VI");
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                    language === "VI"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <span>Tiếng Việt</span>
                  {coverLetters.cover_letter_vi ? (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              </div>
            ) : null}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={isOpen}
              aria-label="Toggle Cover Letter"
              onClick={() => setIsOpen((prev) => !prev)}
              className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
            >
              {isOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>

        {isOpen ? (
          <CardDescription>
            Generate a tailored cover letter ready to paste into company
            application portals.
          </CardDescription>
        ) : null}
      </CardHeader>

      {isOpen ? (
        <CardContent className="space-y-4">
          {error ? <Alert variant="destructive">{error}</Alert> : null}

          {!currentCoverLetter ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center">
              <p className="max-w-sm text-xs leading-relaxed text-slate-600">
                {language === "VI"
                  ? "Tạo Cover Letter bằng tiếng Việt tối ưu để dán trực tiếp vào form nộp hồ sơ tuyển dụng."
                  : "Create an English cover letter tailored to this company and ready to paste into portal forms."}
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleGenerate(language)}
                disabled={isGenerating}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Generate Cover Letter ({language})
                  </>
                )}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="cover-letter-content" className="text-xs">
                    Cover Letter Content
                  </Label>
                  <span className="text-[11px] text-slate-500">
                    {wordCount} words • {charCount.toLocaleString("en-US")}{" "}
                    characters
                    {saveStatus !== "idle" ? (
                      <span
                        className={`ml-2 ${
                          saveStatus === "error"
                            ? "text-red-600"
                            : saveStatus === "saved"
                              ? "text-emerald-600"
                              : "text-slate-500"
                        }`}
                      >
                        •{" "}
                        {saveStatus === "saving"
                          ? "Saving..."
                          : saveStatus === "saved"
                            ? "Saved"
                            : "Save failed"}
                      </span>
                    ) : null}
                  </span>
                </div>
                <Textarea
                  id="cover-letter-content"
                  rows={11}
                  value={currentCoverLetter.content}
                  onChange={(e) => updateContent(e.target.value)}
                  className="resize-y text-xs leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleGenerate(language)}
                  disabled={isGenerating}
                  className="h-8 px-2.5 text-xs"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isGenerating ? "animate-spin" : ""}`}
                  />
                  {isGenerating ? "Regenerating..." : "Regenerate"}
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleCopyCoverLetter}
                  className="h-8 text-xs"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copied ? "Copied Cover Letter" : "Copy Cover Letter"}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
