"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronDown, ChevronUp, Layers, RefreshCw, X } from "lucide-react";
import {
  CV_MIN_TEXT_CHARS,
  compareSkills,
  createAtsAnalyzer,
  evaluateRecruiterTips,
  evaluateSearchability,
  type DebriefSummaryDto,
  type GeneratedCoverLettersMap,
  type GeneratedEmailsMap,
  type InterviewLanguage,
  type InterviewSessionSummaryDto,
  type XyzSuggestion
} from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DebriefHistoryCard } from "@/features/debrief";
import { InterviewPipelineBar } from "@/features/interview";
import { apiFetch } from "@/lib/api-client";
import { CoverLetterPanel } from "./CoverLetterPanel";
import { EmailGeneratorPanel } from "./EmailGeneratorPanel";
import {
  MarkdownCvStudio,
  type AppliedLineSignal,
  type StudioSaveStatus
} from "./MarkdownCvStudio";
import { RecruiterTipsPanel } from "./RecruiterTipsPanel";
import { ScoreSummary } from "./ScoreSummary";
import { SearchabilityPanel } from "./SearchabilityPanel";
import { SkillsComparisonTable } from "./SkillsComparisonTable";
import { XyzSuggestionList } from "./XyzSuggestionList";

export interface PowerEditWorkspaceProps {
  applicationId: string;
  userName: string;
  companyName: string;
  jobTitle: string;
  jdText: string;
  scannedCvText: string;
  initialCvText: string;
  aiScore: number;
  provider: string;
  jdKeywords: string[];
  jobTitleAliases?: string[];
  summary: string;
  xyzSuggestions: XyzSuggestion[];
  generatedEmails?: GeneratedEmailsMap | null;
  generatedCoverLetters?: GeneratedCoverLettersMap | null;
  language?: InterviewLanguage;
  interviewSessions?: readonly InterviewSessionSummaryDto[];
  debriefs?: readonly DebriefSummaryDto[];
}

const AUTO_SAVE_DEBOUNCE_MS = 1500;

export function PowerEditWorkspace({
  applicationId,
  userName,
  companyName,
  jobTitle,
  jdText,
  scannedCvText,
  initialCvText,
  aiScore,
  provider,
  jdKeywords,
  jobTitleAliases = [],
  summary,
  xyzSuggestions,
  generatedEmails = null,
  generatedCoverLetters = null,
  language = "EN",
  interviewSessions = [],
  debriefs = []
}: PowerEditWorkspaceProps) {
  const router = useRouter();
  const [cvText, setCvText] = React.useState(initialCvText);
  const [baselineText, setBaselineText] = React.useState(scannedCvText);
  const [saveStatus, setSaveStatus] = React.useState<StudioSaveStatus>(
    initialCvText === scannedCvText ? "idle" : "saved"
  );
  const [customSkills, setCustomSkills] = React.useState<string[]>([]);
  const [removedSkills, setRemovedSkills] = React.useState<string[]>([]);
  const [studioTab, setStudioTab] = React.useState<"edit" | "preview" | "jd">("edit");
  const [isOverviewOpen, setIsOverviewOpen] = React.useState(true);
  const [appliedLineSignal, setAppliedLineSignal] = React.useState<AppliedLineSignal | null>(null);
  const [isRescanning, setIsRescanning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const lastSavedTextRef = React.useRef(initialCvText);
  const inFlightSaveTextRef = React.useRef<string | null>(null);
  const debounceTimerRef = React.useRef<number | null>(null);
  const abortControllerRef = React.useRef<AbortController | null>(null);
  const saveSeqRef = React.useRef(0);

  const deferredCvText = React.useDeferredValue(cvText);
  const activeKeywords = React.useMemo(() => {
    const removedSet = new Set(removedSkills.map((item) => item.toLowerCase()));
    return Array.from(new Set([...jdKeywords, ...customSkills])).filter(
      (kw) => !removedSet.has(kw.toLowerCase())
    );
  }, [jdKeywords, customSkills, removedSkills]);

  const analyzer = React.useMemo(
    () => createAtsAnalyzer(activeKeywords, jdText),
    [activeKeywords, jdText]
  );
  const liveAts = React.useMemo(() => analyzer(deferredCvText), [analyzer, deferredCvText]);
  const scannedScore = React.useMemo(() => {
    if (customSkills.length === 0 && removedSkills.length === 0 && baselineText === scannedCvText) {
      return aiScore;
    }
    return analyzer(baselineText).score;
  }, [analyzer, baselineText, scannedCvText, aiScore, customSkills.length, removedSkills.length]);

  const skillRows = React.useMemo(
    () => compareSkills(activeKeywords, deferredCvText, jdText),
    [activeKeywords, deferredCvText, jdText]
  );
  const searchabilityReport = React.useMemo(
    () =>
      evaluateSearchability({
        cvText: deferredCvText,
        jdText,
        jobTitle,
        jobTitleAliases
      }),
    [deferredCvText, jdText, jobTitle, jobTitleAliases]
  );
  const recruiterTipsReport = React.useMemo(
    () => evaluateRecruiterTips({ cvText: deferredCvText, jdText }),
    [deferredCvText, jdText]
  );

  const isEdited = cvText !== baselineText;

  const cancelPendingSave = React.useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const persistDraftNow = React.useCallback(
    async (textToPersist: string) => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      if (textToPersist === lastSavedTextRef.current) {
        setSaveStatus("saved");
        return;
      }

      const trimmed = textToPersist.trim();
      if (trimmed.length < CV_MIN_TEXT_CHARS) {
        setSaveStatus("error");
        setError(`CV text must be at least ${CV_MIN_TEXT_CHARS} characters to auto-save.`);
        return;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      inFlightSaveTextRef.current = textToPersist;
      const currentSeq = ++saveSeqRef.current;

      setSaveStatus("saving");
      try {
        const response = await apiFetch(`/api/scans/${applicationId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cvText: trimmed }),
          signal: controller.signal
        });

        if (currentSeq !== saveSeqRef.current) {
          return;
        }

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          setSaveStatus("error");
          setError(payload?.error?.message ?? `Auto-save failed (HTTP ${response.status}).`);
          return;
        }

        lastSavedTextRef.current = textToPersist;
        setSaveStatus("saved");
        setError(null);
      } catch (err: unknown) {
        if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
          return;
        }
        if (currentSeq === saveSeqRef.current) {
          setSaveStatus("error");
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          inFlightSaveTextRef.current = null;
        }
      }
    },
    [applicationId]
  );

  React.useEffect(() => {
    if (
      cvText === lastSavedTextRef.current ||
      cvText === inFlightSaveTextRef.current ||
      isRescanning
    ) {
      return;
    }

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    setSaveStatus("saving");
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void persistDraftNow(cvText);
    }, AUTO_SAVE_DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [cvText, isRescanning, persistDraftNow]);

  React.useEffect(() => {
    if (!notice) return;
    const timerId = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timerId);
  }, [notice]);

  React.useEffect(() => {
    return () => {
      cancelPendingSave();
    };
  }, [cancelPendingSave]);

  function handleAddSkill(skill: string) {
    const clean = skill.trim();
    if (!clean) return;
    setRemovedSkills((prev) => prev.filter((item) => item.toLowerCase() !== clean.toLowerCase()));
    setCustomSkills((prev) =>
      prev.some((item) => item.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
    );
  }

  function handleRemoveSkill(skill: string) {
    const lower = skill.toLowerCase();
    setCustomSkills((prev) => prev.filter((item) => item.toLowerCase() !== lower));
    setRemovedSkills((prev) =>
      prev.some((item) => item.toLowerCase() === lower) ? prev : [...prev, skill]
    );
  }

  function handleRestoreSkills() {
    setRemovedSkills([]);
  }

  function handleApplySuggestion(original: string, rewritten: string) {
    setError(null);
    let nextText: string;
    let lineNumber: number;

    if (cvText.includes(original)) {
      nextText = cvText.replace(original, rewritten);
      const matchIdx = nextText.indexOf(rewritten);
      lineNumber = matchIdx >= 0 ? nextText.slice(0, matchIdx).split("\n").length : 1;
      setNotice(
        "Applied Google XYZ rewrite into the Markdown editor. Replace [metric]/[số liệu] with your real numbers."
      );
    } else {
      nextText = `${cvText.trimEnd()}\n- ${rewritten}`;
      lineNumber = nextText.split("\n").length;
      setNotice("Original bullet was modified earlier; appended the Google XYZ rewrite to your CV.");
    }

    setStudioTab("edit");
    setCvText(nextText);
    setAppliedLineSignal({ lineNumber, seq: Date.now() });
  }

  async function handleResetToScanned() {
    if (isRescanning) return;
    cancelPendingSave();
    setError(null);
    setCvText(baselineText);
    setNotice("Restored resume to the last AI-scanned baseline.");
    await persistDraftNow(baselineText);
  }

  async function handleRescan() {
    if (isRescanning) return;
    setError(null);
    setNotice(null);

    const trimmed = cvText.trim();
    if (trimmed.length < CV_MIN_TEXT_CHARS) {
      setError(`CV content must be at least ${CV_MIN_TEXT_CHARS} characters before re-scanning.`);
      return;
    }

    cancelPendingSave();
    saveSeqRef.current += 1;
    setIsRescanning(true);

    try {
      const response = await apiFetch(`/api/scans/${applicationId}/rescan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cvText: trimmed })
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { code?: string; message?: string };
        } | null;
        if (response.status === 429) {
          setError(
            payload?.error?.message ?? "Rate limit reached (20 scans/hour). Please try again later."
          );
          return;
        }
        if (response.status === 502) {
          setError(
            payload?.error?.message ??
              "AI analysis provider failed or returned invalid output (502)."
          );
          return;
        }
        setError(
          payload?.error?.message ?? `Failed to re-scan with AI (HTTP ${response.status}).`
        );
        return;
      }

      setCvText(trimmed);
      setBaselineText(trimmed);
      lastSavedTextRef.current = trimmed;
      setSaveStatus("saved");
      setNotice("AI re-scan complete. Scanned baseline and diagnostics updated.");
      router.refresh();
    } catch {
      setError("Network error while re-scanning with AI.");
    } finally {
      setIsRescanning(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">
          {jobTitle} — {companyName}
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/vault?applicationIds=${encodeURIComponent(applicationId)}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
          >
            <Layers className="h-3.5 w-3.5" />
            Mở trong Vault
          </Link>
          <Button
            type="button"
            size="sm"
            onClick={handleRescan}
            disabled={isRescanning}
            className="h-8 px-3 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRescanning ? "animate-spin" : ""}`} />
            {isRescanning ? "Re-scanning..." : "Re-scan"}
          </Button>
        </div>
      </div>

      {error ? <Alert variant="destructive">{error}</Alert> : null}

      {notice ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="workspace-toast"
          className="fixed top-5 right-5 z-50 flex max-w-md items-start gap-3 rounded-lg border border-slate-700 bg-slate-900 px-4 py-3 text-xs font-medium text-white shadow-xl"
        >
          <span className="flex-1 leading-relaxed">{notice}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotice(null)}
            className="rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <MarkdownCvStudio
          cvText={cvText}
          onChangeCvText={(nextText) => {
            setError(null);
            setCvText(nextText);
          }}
          activeTab={studioTab}
          onChangeActiveTab={setStudioTab}
          jdText={jdText}
          liveScore={liveAts.score}
          wordCount={liveAts.wordCount}
          isEdited={isEdited}
          saveStatus={saveStatus}
          onResetToScanned={() => void handleResetToScanned()}
          disabled={isRescanning}
          userName={userName}
          jobTitle={jobTitle}
          companyName={companyName}
          appliedLineSignal={appliedLineSignal}
        />

        <div className="space-y-4">
          <ScoreSummary scannedScore={scannedScore} provider={provider} liveAts={liveAts} />

          <InterviewPipelineBar
            collapsible
            jobApplicationId={applicationId}
            companyName={companyName}
            jobTitle={jobTitle}
            defaultLanguage={language}
            sessions={interviewSessions}
          />

          <DebriefHistoryCard
            jobApplicationId={applicationId}
            debriefs={debriefs}
          />

          {summary ? (
            <Card>
              <CardHeader className={isOverviewOpen ? "pb-2" : "py-3.5"}>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">AI Overview</CardTitle>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-expanded={isOverviewOpen}
                    aria-label="Toggle AI Overview"
                    onClick={() => setIsOverviewOpen((prev) => !prev)}
                    className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
                  >
                    {isOverviewOpen ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </CardHeader>
              {isOverviewOpen ? (
                <CardContent>
                  <p className="text-sm leading-relaxed text-slate-700">{summary}</p>
                </CardContent>
              ) : null}
            </Card>
          ) : null}

          <SearchabilityPanel report={searchabilityReport} />

          <SkillsComparisonTable
            rows={skillRows}
            onAddSkill={handleAddSkill}
            onRemoveSkill={handleRemoveSkill}
            removedCount={removedSkills.length}
            onRestoreSkills={handleRestoreSkills}
          />

          <RecruiterTipsPanel report={recruiterTipsReport} />

          <XyzSuggestionList
            suggestions={xyzSuggestions}
            onApplySuggestion={handleApplySuggestion}
          />

          <EmailGeneratorPanel
            applicationId={applicationId}
            initialEmails={generatedEmails}
          />

          <CoverLetterPanel
            applicationId={applicationId}
            initialCoverLetters={generatedCoverLetters}
          />
        </div>
      </div>
    </div>
  );
}
