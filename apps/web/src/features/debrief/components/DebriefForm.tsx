"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mic,
  Plus,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import {
  createDebriefSchema,
  DEBRIEF_MAX_ITEMS,
  INTERVIEW_ROUND_TYPES,
  type DebriefDetailDto,
  type InterviewLanguage,
  type InterviewRoundType,
} from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { VoiceWaveformBar } from "@/features/interview/components/VoiceWaveformBar";
import { apiFetch } from "@/lib/api-client";
import {
  useDebriefVoice,
  type DebriefVoiceField,
} from "../hooks/use-debrief-voice";
import {
  clearDebriefDraft,
  loadDebriefDraft,
  saveDebriefDraft,
  type DebriefDraftItem,
} from "../lib/debrief-draft-storage";

interface DebriefFormProps {
  jobApplicationId: string;
  companyName: string;
  jobTitle: string;
  defaultLanguage: InterviewLanguage;
}

const ROUND_OPTIONS: Record<InterviewRoundType, string> = {
  HR_SCREENING: "R1 — HR Screening",
  SPECIALIST_TECHNICAL: "R2 — Specialist / Technical Panel",
  CEO_EXECUTIVE: "R3 — CEO / Executive",
  OFFER_NEGOTIATION: "R4 — Offer Negotiation",
};

function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function createEmptyItem(): DebriefDraftItem {
  const randomId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id: randomId,
    question: "",
    candidateAnswer: "",
  };
}

function subscribeNoop(): () => void {
  return () => undefined;
}

export function DebriefForm(props: DebriefFormProps) {
  const isHydrated = React.useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  if (!isHydrated) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 animate-pulse rounded-md bg-slate-200" />
        <div className="h-32 animate-pulse rounded-lg bg-slate-100" />
        <div className="h-56 animate-pulse rounded-lg bg-slate-100" />
      </div>
    );
  }

  return <DebriefFormInner {...props} />;
}

function DebriefFormInner({
  jobApplicationId,
  companyName,
  jobTitle,
}: DebriefFormProps) {
  const router = useRouter();
  const [defaultToday] = React.useState(() => getTodayDateString());
  const [initialDraft] = React.useState(() => loadDebriefDraft(jobApplicationId));
  const [roundType, setRoundType] = React.useState<InterviewRoundType>(
    initialDraft?.roundType ?? "SPECIALIST_TECHNICAL",
  );
  const [language, setLanguage] = React.useState<InterviewLanguage>(
    initialDraft?.language ?? "VI",
  );
  const [interviewDate, setInterviewDate] = React.useState(
    initialDraft?.interviewDate || defaultToday,
  );
  const [items, setItems] = React.useState<DebriefDraftItem[]>(
    () => initialDraft?.items ?? [createEmptyItem()],
  );
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(true);
  const [collapsedItemIds, setCollapsedItemIds] = React.useState<Record<string, boolean>>({});
  const [draftRestored, setDraftRestored] = React.useState(initialDraft !== null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (isSubmitting) {
      return;
    }
    const hasContent =
      draftRestored ||
      roundType !== "SPECIALIST_TECHNICAL" ||
      language !== "VI" ||
      interviewDate !== defaultToday ||
      items.length > 1 ||
      items.some(
        (item) =>
          item.question.trim().length > 0 ||
          item.candidateAnswer.trim().length > 0,
      );
    if (!hasContent) {
      return;
    }
    const timer = setTimeout(() => {
      saveDebriefDraft(jobApplicationId, {
        roundType,
        language,
        interviewDate,
        items,
        updatedAt: new Date().toISOString(),
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [defaultToday, draftRestored, isSubmitting, jobApplicationId, roundType, language, interviewDate, items]);

  const updateItemField = React.useCallback(
    (
      itemId: string,
      field: keyof Omit<DebriefDraftItem, "id">,
      value: string,
    ) => {
      setItems((prev) =>
        prev.map((item) =>
          item.id === itemId ? { ...item, [field]: value } : item,
        ),
      );
    },
    [],
  );

  const voice = useDebriefVoice(language, (target, nextText) => {
    updateItemField(target.itemId, target.field, nextText);
  });

  const handleAddItem = () => {
    if (items.length >= DEBRIEF_MAX_ITEMS) return;
    setItems((prev) => [...prev, createEmptyItem()]);
  };

  const handleRemoveItem = (itemId: string) => {
    if (items.length <= 1) return;
    if (voice.activeTarget?.itemId === itemId) {
      voice.cancel();
    }
    setItems((prev) => prev.filter((item) => item.id !== itemId));
  };

  const handleMoveItem = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const current = copy[index];
      const target = copy[nextIndex];
      if (!current || !target) return prev;
      copy[index] = target;
      copy[nextIndex] = current;
      return copy;
    });
  };

  const handleClearDraft = () => {
    voice.cancel();
    clearDebriefDraft(jobApplicationId);
    setRoundType("SPECIALIST_TECHNICAL");
    setLanguage("VI");
    setInterviewDate(defaultToday);
    setItems([createEmptyItem()]);
    setCollapsedItemIds({});
    setDraftRestored(false);
    setErrorMessage(null);
  };

  const toggleItemCollapsed = (itemId: string) => {
    setCollapsedItemIds((prev) => ({
      ...prev,
      [itemId]: !prev[itemId],
    }));
  };

  const isTargetRecording = (itemId: string, field: DebriefVoiceField) =>
    voice.isListening &&
    voice.activeTarget?.itemId === itemId &&
    voice.activeTarget?.field === field;

  const isTargetTranscribing = (itemId: string, field: DebriefVoiceField) =>
    voice.isTranscribing &&
    voice.activeTarget?.itemId === itemId &&
    voice.activeTarget?.field === field;

  const isTargetError = (itemId: string, field: DebriefVoiceField) =>
    voice.error !== null &&
    voice.activeTarget?.itemId === itemId &&
    voice.activeTarget?.field === field;

  const isVoiceBusyElsewhere = (itemId: string, field: DebriefVoiceField) =>
    (voice.isStarting || voice.isListening || voice.isTranscribing) &&
    !(
      voice.activeTarget?.itemId === itemId &&
      voice.activeTarget?.field === field
    );

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    if (voice.isListening || voice.isTranscribing) {
      setErrorMessage("Please finish or stop your active voice recording before submitting.");
      return;
    }

    setErrorMessage(null);

    const candidatePayload = {
      jobApplicationId,
      roundType,
      language,
      interviewDate: interviewDate.trim() || undefined,
      items: items.map((item) => ({
        question: item.question,
        candidateAnswer: item.candidateAnswer,
      })),
    };

    const parsed = createDebriefSchema.safeParse(candidatePayload);
    if (!parsed.success) {
      setErrorMessage(
        parsed.error.issues[0]?.message ?? "Please complete all required fields.",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await apiFetch("/api/debriefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await response.json().catch(() => null)) as {
        debrief?: DebriefDetailDto;
        error?: { message?: string };
      } | null;

      if (response.status === 401) {
        router.push("/login");
        return;
      }

      if (!response.ok || !payload?.debrief?.id) {
        setErrorMessage(
          payload?.error?.message ??
            `Failed to submit debrief (${response.status}).`,
        );
        setIsSubmitting(false);
        return;
      }

      clearDebriefDraft(jobApplicationId);
      router.push(`/debrief/${encodeURIComponent(payload.debrief.id)}`);
    } catch {
      setErrorMessage("Network error while submitting debrief. Please try again.");
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href={`/scanner/${encodeURIComponent(jobApplicationId)}`}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Scan
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              New Post-Interview Debrief
            </h1>
            {draftRestored ? (
              <Badge
                variant="outline"
                className="border-amber-300 bg-amber-50 text-amber-800"
              >
                Draft restored
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-slate-600">
            {jobTitle} — {companyName}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleClearDraft}
          disabled={isSubmitting}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Clear Draft
        </Button>
      </div>

      {errorMessage ? (
        <Alert variant="destructive">{errorMessage}</Alert>
      ) : null}

      <Card>
        <CardHeader className={isDetailsOpen ? "pb-4" : "py-3.5"}>
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <CardTitle className="text-base">Interview Details</CardTitle>
              {isDetailsOpen ? (
                <CardDescription>
                  Auto-saved locally as you type until you submit.
                </CardDescription>
              ) : null}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={isDetailsOpen}
              aria-label="Toggle Interview Details"
              onClick={() => setIsDetailsOpen((prev) => !prev)}
              className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
            >
              {isDetailsOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </Button>
          </div>
        </CardHeader>
        {isDetailsOpen ? (
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="debrief-round">Round</Label>
              <select
                id="debrief-round"
                value={roundType}
                onChange={(event) =>
                  setRoundType(event.target.value as InterviewRoundType)
                }
                disabled={isSubmitting}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200 disabled:opacity-50"
              >
                {INTERVIEW_ROUND_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {ROUND_OPTIONS[value]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="debrief-language">Language</Label>
              <select
                id="debrief-language"
                value={language}
                onChange={(event) =>
                  setLanguage(event.target.value as InterviewLanguage)
                }
                disabled={isSubmitting || voice.isListening || voice.isTranscribing}
                className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200 disabled:opacity-50"
              >
                <option value="VI">Vietnamese (VI)</option>
                <option value="EN">English (EN)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="debrief-date">Interview Date</Label>
              <Input
                id="debrief-date"
                type="date"
                className="block"
                value={interviewDate}
                onChange={(event) => setInterviewDate(event.target.value)}
                disabled={isSubmitting}
              />
            </div>
          </CardContent>
        ) : null}
      </Card>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Questions &amp; Answers ({items.length}/{DEBRIEF_MAX_ITEMS})
          </h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddItem}
            disabled={isSubmitting || items.length >= DEBRIEF_MAX_ITEMS}
          >
            <Plus className="h-4 w-4" />
            Add Question
          </Button>
        </div>

        {items.map((item, index) => {
          const isCollapsed = Boolean(collapsedItemIds[item.id]);
          return (
            <Card key={item.id}>
              <CardHeader className={isCollapsed ? "py-3.5" : "pb-3"}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <CardTitle className="text-sm font-semibold text-slate-800">
                      Question #{index + 1}
                    </CardTitle>
                    {isCollapsed && item.question.trim().length > 0 ? (
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {item.question}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleMoveItem(index, -1)}
                      disabled={isSubmitting || index === 0}
                      aria-label={`Move question ${index + 1} up`}
                      className="h-7 w-7 p-0"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleMoveItem(index, 1)}
                      disabled={isSubmitting || index === items.length - 1}
                      aria-label={`Move question ${index + 1} down`}
                      className="h-7 w-7 p-0"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveItem(item.id)}
                      disabled={isSubmitting || items.length <= 1}
                      aria-label={`Remove question ${index + 1}`}
                      className="h-7 w-7 p-0 text-red-600 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-expanded={!isCollapsed}
                      aria-label={`Toggle Question #${index + 1}`}
                      onClick={() => toggleItemCollapsed(item.id)}
                      className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
                    >
                      {isCollapsed ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronUp className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                </div>
              </CardHeader>

              {!isCollapsed ? (
                <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={`question-${item.id}`}>Interviewer Question *</Label>
                  {voice.isSupported ? (
                    <Button
                      type="button"
                      variant={
                        isTargetRecording(item.id, "question")
                          ? "destructive"
                          : "outline"
                      }
                      size="sm"
                      disabled={
                        isSubmitting ||
                        isVoiceBusyElsewhere(item.id, "question")
                      }
                      onClick={() =>
                        voice.toggleForTarget(
                          { itemId: item.id, field: "question" },
                          item.question,
                        )
                      }
                      className="h-7 px-2 text-xs"
                    >
                      {isTargetRecording(item.id, "question") ? (
                        <>
                          <Square className="h-3 w-3" />
                          Stop
                        </>
                      ) : isTargetTranscribing(item.id, "question") ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Transcribing...
                        </>
                      ) : (
                        <>
                          <Mic className="h-3 w-3" />
                          Voice
                        </>
                      )}
                    </Button>
                  ) : null}
                </div>
                {isTargetRecording(item.id, "question") ? (
                  <VoiceWaveformBar
                    analyserNode={voice.analyserNode}
                    elapsedMs={voice.elapsedMs}
                    language={language}
                  />
                ) : null}
                {isTargetError(item.id, "question") && voice.error ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
                    <span>{voice.error}</span>
                    {voice.canRetry ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-6 px-2 text-xs"
                        onClick={() => voice.retry(item.question)}
                      >
                        Retry
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                <Textarea
                  id={`question-${item.id}`}
                  rows={2}
                  required
                  maxLength={3000}
                  disabled={
                    isSubmitting ||
                    isTargetRecording(item.id, "question") ||
                    isTargetTranscribing(item.id, "question")
                  }
                  value={item.question}
                  onChange={(event) =>
                    updateItemField(item.id, "question", event.target.value)
                  }
                  placeholder="Enter the exact question asked during the interview..."
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={`answer-${item.id}`}>Your Actual Answer *</Label>
                  {voice.isSupported ? (
                    <Button
                      type="button"
                      variant={
                        isTargetRecording(item.id, "candidateAnswer")
                          ? "destructive"
                          : "outline"
                      }
                      size="sm"
                      disabled={
                        isSubmitting ||
                        isVoiceBusyElsewhere(item.id, "candidateAnswer")
                      }
                      onClick={() =>
                        voice.toggleForTarget(
                          { itemId: item.id, field: "candidateAnswer" },
                          item.candidateAnswer,
                        )
                      }
                      className="h-7 px-2 text-xs"
                    >
                      {isTargetRecording(item.id, "candidateAnswer") ? (
                        <>
                          <Square className="h-3 w-3" />
                          Stop
                        </>
                      ) : isTargetTranscribing(item.id, "candidateAnswer") ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Transcribing...
                        </>
                      ) : (
                        <>
                          <Mic className="h-3 w-3" />
                          Voice
                        </>
                      )}
                    </Button>
                  ) : null}
                </div>
                {isTargetRecording(item.id, "candidateAnswer") ? (
                  <VoiceWaveformBar
                    analyserNode={voice.analyserNode}
                    elapsedMs={voice.elapsedMs}
                    language={language}
                  />
                ) : null}
                {isTargetError(item.id, "candidateAnswer") && voice.error ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
                    <span>{voice.error}</span>
                    {voice.canRetry ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-6 px-2 text-xs"
                        onClick={() => voice.retry(item.candidateAnswer)}
                      >
                        Retry
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                <Textarea
                  id={`answer-${item.id}`}
                  rows={4}
                  required
                  maxLength={8000}
                  disabled={
                    isSubmitting ||
                    isTargetRecording(item.id, "candidateAnswer") ||
                    isTargetTranscribing(item.id, "candidateAnswer")
                  }
                  value={item.candidateAnswer}
                  onChange={(event) =>
                    updateItemField(item.id, "candidateAnswer", event.target.value)
                  }
                  placeholder="Write or dictate what you actually answered..."
                />
              </div>
            </CardContent>
              ) : null}
          </Card>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-4">
        <Link
          href={`/scanner/${encodeURIComponent(jobApplicationId)}`}
          className="inline-flex h-10 items-center justify-center rounded-md px-4 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          Cancel
        </Link>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Submitting...
            </>
          ) : (
            "Analyze Debrief with AI"
          )}
        </Button>
      </div>
    </form>
  );
}
