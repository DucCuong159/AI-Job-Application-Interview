"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  DEBRIEF_WEAK_SCORE_THRESHOLD,
  type DebriefDetailDto,
  type DebriefStreamEvent,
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
import { apiFetch } from "@/lib/api-client";
import { useDebriefSse } from "../hooks/use-debrief-sse";

interface DebriefReportViewProps {
  initialDebrief: DebriefDetailDto;
}

const ROUND_LABELS: Record<InterviewRoundType, string> = {
  HR_SCREENING: "R1 — HR Screening",
  SPECIALIST_TECHNICAL: "R2 — Specialist / Technical Panel",
  CEO_EXECUTIVE: "R3 — CEO / Executive",
  OFFER_NEGOTIATION: "R4 — Offer Negotiation",
};

function getScoreBadgeClass(score: number): string {
  if (score >= DEBRIEF_WEAK_SCORE_THRESHOLD) {
    return "border-emerald-300 bg-emerald-50 text-emerald-700";
  }
  if (score >= 50) {
    return "border-amber-300 bg-amber-50 text-amber-700";
  }
  return "border-red-300 bg-red-50 text-red-700";
}

export function DebriefReportView({ initialDebrief }: DebriefReportViewProps) {
  const router = useRouter();
  const [debrief, setDebrief] = React.useState<DebriefDetailDto>(initialDebrief);
  const [filterMode, setFilterMode] = React.useState<"all" | "weak">("all");
  const [copiedItemId, setCopiedItemId] = React.useState<string | null>(null);
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isRetrying, setIsRetrying] = React.useState(false);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const isWaiting =
    debrief.status === "PENDING" || debrief.status === "PROCESSING";

  const handleStreamEvent = React.useCallback((event: DebriefStreamEvent) => {
    if (event.type === "status") {
      setDebrief((prev) => ({
        ...prev,
        status: event.status,
      }));
    } else if (event.type === "completed") {
      setDebrief(event.debrief);
    } else if (event.type === "failed") {
      setDebrief((prev) => ({
        ...prev,
        status: "FAILED",
        errorMessage: event.errorMessage,
      }));
    }
  }, []);

  const sse = useDebriefSse({
    debriefId: debrief.id,
    enabled: isWaiting,
    onEvent: handleStreamEvent,
  });

  const handleRetry = async () => {
    if (isRetrying) return;
    setIsRetrying(true);
    setActionError(null);
    try {
      const response = await apiFetch(
        `/api/debriefs/${encodeURIComponent(debrief.id)}/retry`,
        { method: "POST" },
      );
      const payload = (await response.json().catch(() => null)) as {
        debrief?: DebriefDetailDto;
        error?: { message?: string };
      } | null;

      if (response.status === 401) {
        router.push("/login");
        return;
      }
      if (!response.ok || !payload?.debrief) {
        setActionError(
          payload?.error?.message ??
            `Failed to retry debrief (${response.status}).`,
        );
        return;
      }
      setDebrief(payload.debrief);
    } catch {
      setActionError("Network error while retrying evaluation.");
    } finally {
      setIsRetrying(false);
    }
  };

  const handleDelete = async () => {
    if (isDeleting) return;
    setIsDeleting(true);
    setActionError(null);
    try {
      const response = await apiFetch(
        `/api/debriefs/${encodeURIComponent(debrief.id)}`,
        { method: "DELETE" },
      );
      if (response.status === 401) {
        router.push("/login");
        return;
      }
      if (!response.ok && response.status !== 204) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setActionError(
          payload?.error?.message ??
            `Failed to delete debrief (${response.status}).`,
        );
        setIsDeleting(false);
        return;
      }
      router.push(`/scanner/${encodeURIComponent(debrief.jobApplicationId)}`);
    } catch {
      setActionError("Network error while deleting debrief.");
      setIsDeleting(false);
    }
  };

  const handleCopyGoldenAnswer = async (itemId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedItemId(itemId);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedItemId((current) => (current === itemId ? null : current));
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setActionError("Clipboard copy failed. Please select and copy manually.");
    }
  };

  const weakCount = debrief.items.filter(
    (item) => typeof item.score === "number" && item.score < DEBRIEF_WEAK_SCORE_THRESHOLD,
  ).length;

  const visibleItems =
    filterMode === "weak"
      ? debrief.items.filter(
          (item) =>
            typeof item.score === "number" &&
            item.score < DEBRIEF_WEAK_SCORE_THRESHOLD,
        )
      : debrief.items;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Link
              href={`/scanner/${encodeURIComponent(debrief.jobApplicationId)}`}
              className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition-colors hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Scan
            </Link>
            <Link
              href="/dashboard"
              className="text-slate-500 transition-colors hover:text-slate-900"
            >
              Dashboard
            </Link>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Post-Interview Debrief Report
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span>{ROUND_LABELS[debrief.roundType]}</span>
            <span>•</span>
            <span>{debrief.language}</span>
            <span>•</span>
            <span>{debrief.interviewDate ?? debrief.createdAt.slice(0, 10)}</span>
            {debrief.provider ? (
              <>
                <span>•</span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                  {debrief.provider}
                </span>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {confirmDelete ? (
            <>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => void handleDelete()}
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                Confirm Delete
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmDelete(false)}
                disabled={isDeleting}
              >
                Cancel
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmDelete(true)}
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          )}
        </div>
      </div>

      {actionError ? (
        <Alert variant="destructive">{actionError}</Alert>
      ) : null}

      {isWaiting ? (
        <Card className="border-sky-200 bg-sky-50/50">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-sky-600" />
            <div className="space-y-1">
              <p className="text-base font-semibold text-slate-900">
                {debrief.status === "PROCESSING"
                  ? "Evaluating your interview answers..."
                  : "Queued for AI debrief evaluation..."}
              </p>
              <p className="text-sm text-slate-600">
                Comparing {debrief.items.length} Q&amp;A items against your CV and JD. This page updates automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500">
              <span>{sse.isConnected ? "Live stream connected" : "Connecting..."}</span>
              {sse.lastHeartbeatAt ? (
                <span>• Last ping {sse.lastHeartbeatAt.slice(11, 19)} UTC</span>
              ) : null}
            </div>
            {sse.error ? (
              <div className="flex items-center gap-2 pt-2">
                <span className="text-xs text-red-600">{sse.error}</span>
                <Button type="button" variant="outline" size="sm" onClick={sse.reconnect}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reconnect
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {debrief.status === "FAILED" ? (
        <Alert variant="destructive">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold">Evaluation failed</p>
                <p>
                  {debrief.errorMessage ??
                    "An unexpected error occurred while evaluating this debrief."}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleRetry()}
              disabled={isRetrying}
              className="bg-white text-slate-900"
            >
              {isRetrying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Retry Evaluation
            </Button>
          </div>
        </Alert>
      ) : null}

      {debrief.status === "COMPLETED" ? (
        <>
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <CardTitle className="text-lg">Overall Assessment</CardTitle>
                  <CardDescription>
                    Deterministic average across {debrief.items.length} evaluated answers.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  {debrief.assessedLevel ? (
                    <Badge variant="secondary" className="px-3 py-1 text-sm">
                      {debrief.assessedLevel}
                    </Badge>
                  ) : null}
                  {typeof debrief.overallScore === "number" ? (
                    <Badge
                      variant="outline"
                      className={`px-3 py-1 text-sm font-semibold ${getScoreBadgeClass(
                        debrief.overallScore,
                      )}`}
                    >
                      {debrief.overallScore}/100
                    </Badge>
                  ) : null}
                </div>
              </div>
            </CardHeader>
            {debrief.summary ? (
              <CardContent>
                <p className="text-sm leading-relaxed text-slate-700">
                  {debrief.summary}
                </p>
              </CardContent>
            ) : null}
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Question-by-Question Breakdown
            </h2>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  filterMode === "all"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                All ({debrief.items.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("weak")}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  filterMode === "weak"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Needs Review &lt; {DEBRIEF_WEAK_SCORE_THRESHOLD} ({weakCount})
              </button>
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-sm text-slate-600">
                No answers scored below {DEBRIEF_WEAK_SCORE_THRESHOLD}. Great work!
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {visibleItems.map((item) => (
                <Card key={item.id}>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <CardTitle className="text-base leading-snug text-slate-900">
                        Q{item.orderIndex + 1}: {item.question}
                      </CardTitle>
                      <div className="flex items-center gap-1.5">
                        {item.assessedLevel ? (
                          <Badge variant="secondary" className="text-xs">
                            {item.assessedLevel}
                          </Badge>
                        ) : null}
                        {typeof item.score === "number" ? (
                          <Badge
                            variant="outline"
                            className={getScoreBadgeClass(item.score)}
                          >
                            {item.score}/100
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4 text-sm">
                    <div className="rounded-md bg-slate-50 p-3">
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Your Answer
                      </p>
                      <p className="whitespace-pre-wrap leading-relaxed text-slate-800">
                        {item.candidateAnswer}
                      </p>
                      {item.interviewerReaction ? (
                        <p className="mt-2 border-t border-slate-200 pt-2 text-xs text-slate-600">
                          <span className="font-semibold">Interviewer reaction:</span>{" "}
                          {item.interviewerReaction}
                        </p>
                      ) : null}
                    </div>

                    {item.critique ? (
                      <div className="space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Critique
                        </p>
                        <p className="leading-relaxed text-slate-700">{item.critique}</p>
                      </div>
                    ) : null}

                    {item.redFlags.length > 0 || item.missingPoints.length > 0 ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        {item.redFlags.length > 0 ? (
                          <div className="rounded-md border border-red-200 bg-red-50/60 p-3">
                            <p className="mb-1.5 text-xs font-semibold text-red-800">
                              Red Flags
                            </p>
                            <ul className="list-disc space-y-1 pl-4 text-xs text-red-900">
                              {item.redFlags.map((flag, idx) => (
                                <li key={`${item.id}-flag-${idx}`}>{flag}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}

                        {item.missingPoints.length > 0 ? (
                          <div className="rounded-md border border-amber-200 bg-amber-50/60 p-3">
                            <p className="mb-1.5 text-xs font-semibold text-amber-800">
                              Missing Points
                            </p>
                            <ul className="list-disc space-y-1 pl-4 text-xs text-amber-900">
                              {item.missingPoints.map((point, idx) => (
                                <li key={`${item.id}-missing-${idx}`}>{point}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {item.goldenAnswer ? (
                      <div className="rounded-md border border-emerald-200 bg-emerald-50/60 p-3.5">
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                            <Sparkles className="h-3.5 w-3.5" />
                            Golden Answer (CV-Grounded)
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              void handleCopyGoldenAnswer(
                                item.id,
                                item.goldenAnswer ?? "",
                              )
                            }
                            className="h-7 bg-white px-2.5 text-xs"
                          >
                            {copiedItemId === item.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copy
                              </>
                            )}
                          </Button>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed text-emerald-950">
                          {item.goldenAnswer}
                        </p>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
