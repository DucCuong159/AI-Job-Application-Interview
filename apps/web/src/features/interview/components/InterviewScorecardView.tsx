"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Handshake,
  Loader2,
  RotateCcw,
  Sparkles,
  Target,
  TrendingUp
} from "lucide-react";
import {
  INTERVIEW_ROUND_LABELS,
  INTERVIEW_ROUND_TYPES,
  type HireVerdict,
  type InterviewRoundType,
  type InterviewScoreStreamEvent,
  type InterviewSessionDetailDto
} from "@career-os/shared";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";
import { useScoreStream } from "../hooks/use-interview-sse";

interface InterviewScorecardViewProps {
  session: InterviewSessionDetailDto;
  onSessionUpdated: (next: InterviewSessionDetailDto) => void;
  onPracticeRound: (roundType: InterviewRoundType) => void;
}

const VERDICT_META: Record<HireVerdict, { label: string; className: string }> = {
  STRONG_HIRE: {
    label: "Strong Hire",
    className: "border-emerald-300 bg-emerald-50 text-emerald-800"
  },
  HIRE: {
    label: "Hire",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700"
  },
  LEAN_HIRE: {
    label: "Lean Hire",
    className: "border-amber-300 bg-amber-50 text-amber-800"
  },
  NO_HIRE: {
    label: "No Hire",
    className: "border-red-300 bg-red-50 text-red-800"
  }
};

function getScoreTextColor(score: number): string {
  if (score >= 75) return "text-emerald-600";
  if (score >= 50) return "text-amber-600";
  return "text-red-600";
}

function getScoreBarColor(score: number): string {
  if (score >= 75) return "bg-emerald-500";
  if (score >= 50) return "bg-amber-500";
  return "bg-red-500";
}

function getNextRound(current: InterviewRoundType): InterviewRoundType | null {
  const idx = INTERVIEW_ROUND_TYPES.indexOf(current);
  if (idx === -1 || idx + 1 >= INTERVIEW_ROUND_TYPES.length) {
    return null;
  }
  return INTERVIEW_ROUND_TYPES[idx + 1] ?? null;
}

export function InterviewScorecardView({
  session,
  onSessionUpdated,
  onPracticeRound
}: InterviewScorecardViewProps) {
  const [liveStatus, setLiveStatus] = React.useState(
    session.scorecard?.status ?? (session.status === "SCORING" ? "PENDING" : "FAILED")
  );
  const [isRetrying, setIsRetrying] = React.useState(false);
  const [retryError, setRetryError] = React.useState<string | null>(null);
  const [isExpanded, setIsExpanded] = React.useState(true);

  const fetchLatestSession = React.useCallback(async () => {
    try {
      const response = await apiFetch(
        `/api/interviews/${encodeURIComponent(session.id)}`,
        { method: "GET" }
      );
      if (!response.ok) return;
      const json = (await response.json().catch(() => null)) as {
        session?: InterviewSessionDetailDto;
      } | null;
      if (json?.session) {
        onSessionUpdated(json.session);
      }
    } catch {
      // Ignore transient refresh error.
    }
  }, [session.id, onSessionUpdated]);

  const handleScoreUpdate = React.useCallback(
    (event: InterviewScoreStreamEvent) => {
      if (event.scorecardStatus) {
        setLiveStatus(event.scorecardStatus);
      }
      if (event.type === "completed") {
        if (event.scorecard) {
          onSessionUpdated({
            ...session,
            status: "COMPLETED",
            scorecardStatus: "COMPLETED",
            overallScore: event.scorecard.overallScore,
            hireVerdict: event.scorecard.hireVerdict,
            scorecard: event.scorecard
          });
        } else {
          void fetchLatestSession();
        }
      } else if (event.type === "failed") {
        onSessionUpdated({
          ...session,
          status: "FAILED",
          scorecardStatus: "FAILED",
          scorecard: session.scorecard
            ? {
                ...session.scorecard,
                status: "FAILED",
                errorMessage: event.errorMessage ?? "Scoring job failed."
              }
            : {
                id: `pending_${session.id}`,
                sessionId: session.id,
                status: "FAILED",
                overallScore: null,
                hireVerdict: null,
                payload: null,
                errorMessage: event.errorMessage ?? "Scoring job failed.",
                createdAt: session.updatedAt,
                updatedAt: new Date().toISOString()
              }
        });
      }
    },
    [session, onSessionUpdated, fetchLatestSession]
  );

  const { isConnected: isScoreStreamConnected } = useScoreStream({
    sessionId: session.id,
    enabled: session.status === "SCORING",
    onScoreUpdate: handleScoreUpdate
  });

  // Resilience fallback poll only when SSE disconnects or fails while worker is still running.
  React.useEffect(() => {
    if (session.status !== "SCORING" || isScoreStreamConnected) return;
    const timer = setInterval(() => {
      void fetchLatestSession();
    }, 6000);
    return () => clearInterval(timer);
  }, [session.status, isScoreStreamConnected, fetchLatestSession]);

  async function handleRetryScoring(rescore = false) {
    if (isRetrying) return;
    setIsRetrying(true);
    setRetryError(null);
    try {
      const response = await apiFetch(
        `/api/interviews/${encodeURIComponent(session.id)}/finish`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "Idempotency-Key": crypto.randomUUID()
          },
          body: JSON.stringify({ rescore })
        }
      );
      const json = (await response.json().catch(() => null)) as {
        session?: InterviewSessionDetailDto;
        error?: { message?: string };
      } | null;
      if (!response.ok || !json?.session) {
        const msg =
          json?.error?.message ?? `Failed to requeue scoring (${response.status}).`;
        toast.error(msg);
        return;
      }
      setLiveStatus(json.session.scorecard?.status ?? "PENDING");
      onSessionUpdated(json.session);
    } catch {
      toast.error("Network error while retrying scoring.");
    } finally {
      setIsRetrying(false);
    }
  }

  const hasPreviousPayload = Boolean(session.scorecard?.payload);

  if (session.status === "SCORING" && !hasPreviousPayload) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
            Evaluating Your Interview Performance...
          </CardTitle>
          <CardDescription>
            BullMQ background scoring worker is calibrating your transcript against the JD &amp; CV ({liveStatus}).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-2/3 animate-pulse rounded-full bg-blue-600" />
          </div>
          <p className="text-xs text-slate-500">
            You can safely refresh this page—your scorecard will appear automatically as soon as calibration finishes.
          </p>
        </CardContent>
      </Card>
    );
  }

  if ((session.status === "FAILED" || !session.scorecard?.payload) && !hasPreviousPayload) {
    const errorMsg =
      session.scorecard?.errorMessage ?? "Scorecard generation failed or returned empty data.";
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-red-700">
            <AlertTriangle className="h-5 w-5" />
            Scoring Encountered an Issue
          </CardTitle>
          <CardDescription>{errorMsg}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {retryError ? <Alert variant="destructive">{retryError}</Alert> : null}
          <Button type="button" onClick={() => void handleRetryScoring(false)} disabled={isRetrying}>
            <RotateCcw className="h-4 w-4" />
            {isRetrying ? "Re-queueing..." : "Retry Scoring"}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const payload = session.scorecard!.payload!;
  const verdictMeta = VERDICT_META[payload.hireVerdict];
  const nextRound = getNextRound(session.roundType);

  return (
    <div className="space-y-5">
      {session.status === "SCORING" ? (
        <Alert>
          <div className="flex items-center gap-2 text-xs text-slate-700">
            <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            <span>
              Re-scoring in progress ({liveStatus}). Showing your previous scorecard until calibration finishes.
            </span>
          </div>
        </Alert>
      ) : null}

      {session.status === "FAILED" ? (
        <Alert variant="destructive">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>
              Re-score failed: {session.scorecard?.errorMessage ?? "Unknown error"}. Showing your previous scorecard below.
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleRetryScoring(true)}
              disabled={isRetrying}
              className="h-7 px-2.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {isRetrying ? "Re-queueing..." : "Retry Re-score"}
            </Button>
          </div>
        </Alert>
      ) : null}

      {retryError ? <Alert variant="destructive">{retryError}</Alert> : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Final Evaluation Scorecard
              </p>
              <CardTitle className="mt-1 text-xl">
                {session.jobTitle} — {session.companyName}
              </CardTitle>
              <CardDescription className="mt-1">
                {session.language === "VI"
                  ? INTERVIEW_ROUND_LABELS[session.roundType].vi
                  : INTERVIEW_ROUND_LABELS[session.roundType].en}
              </CardDescription>
            </div>

            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className={`text-4xl font-bold ${getScoreTextColor(payload.overallScore)}`}>
                  {payload.overallScore}
                  <span className="text-lg font-normal text-slate-400">/100</span>
                </p>
              </div>
              <Badge variant="outline" className={`px-3 py-1 text-xs ${verdictMeta.className}`}>
                {verdictMeta.label}
              </Badge>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleRetryScoring(true)}
                disabled={isRetrying}
                className="h-8 px-2.5 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isRetrying ? "Re-scoring..." : "Re-score"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setIsExpanded((prev) => !prev)}
                aria-expanded={isExpanded}
                aria-label="Toggle Final Evaluation Scorecard"
                className="h-8 w-8 p-0 text-slate-500 hover:text-slate-900"
              >
                {isExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
        </CardHeader>
        {isExpanded ? (
        <CardContent className="space-y-4">
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-800">
            {payload.summary}
          </p>

          {payload.negotiationInsights && payload.negotiationInsights.length > 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-amber-900">
                <Handshake className="h-4 w-4" />
                HR Advocacy &amp; Offer Negotiation Insights
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-amber-900">
                {payload.negotiationInsights.map((tip, idx) => (
                  <li key={idx}>{tip}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {payload.dimensions.map((dim) => (
              <div key={dim.key} className="rounded-lg border border-slate-200 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">{dim.label}</span>
                  <span className={`text-sm font-bold ${getScoreTextColor(dim.score)}`}>
                    {dim.score}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${getScoreBarColor(dim.score)}`}
                    style={{ width: `${Math.min(100, Math.max(0, dim.score))}%` }}
                  />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{dim.summary}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4" />
                Key Strengths
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-emerald-900">
                {payload.strengths.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-lg border border-red-200 bg-red-50/50 p-4">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-red-900">
                <AlertTriangle className="h-4 w-4" />
                Gaps &amp; Risks Identified
              </p>
              {payload.gaps.length === 0 ? (
                <p className="text-xs text-slate-600">No major gaps flagged.</p>
              ) : (
                <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-red-900">
                  {payload.gaps.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {payload.evidence.length > 0 ? (
            <div className="space-y-2.5">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Target className="h-4 w-4 text-slate-700" />
                Evidence from Transcript
              </p>
              <div className="space-y-2.5">
                {payload.evidence.map((ev, idx) => (
                  <div
                    key={idx}
                    className={`rounded-lg border p-3.5 text-xs ${
                      ev.assessment === "WEAK"
                        ? "border-red-200 bg-red-50/20"
                        : ev.assessment === "ADEQUATE"
                          ? "border-amber-200 bg-amber-50/20"
                          : "border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        Q: {ev.questionExcerpt}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {typeof ev.scoreOutOf10 === "number" ? (
                          <Badge variant="outline" className="border-slate-300 bg-white text-slate-700">
                            {ev.scoreOutOf10}/10
                          </Badge>
                        ) : null}
                        <Badge
                          variant="outline"
                          className={
                            ev.assessment === "STRONG"
                              ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                              : ev.assessment === "ADEQUATE"
                                ? "border-amber-300 bg-amber-50 text-amber-700"
                                : "border-red-300 bg-red-50 text-red-700"
                          }
                        >
                          {ev.assessment}
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-1.5 italic text-slate-600">
                      &ldquo;{ev.candidateExcerpt}&rdquo;
                    </p>
                    <p className="mt-1.5 text-slate-800">{ev.feedback}</p>
                    {(ev.strengths && ev.strengths.length > 0) ||
                    (ev.blindSpots && ev.blindSpots.length > 0) ? (
                      <div className="mt-2.5 grid grid-cols-1 gap-2 md:grid-cols-2">
                        {ev.strengths && ev.strengths.length > 0 ? (
                          <div className="rounded-md border border-emerald-200 bg-emerald-50/50 p-2">
                            <p className="mb-1 font-semibold text-emerald-900">Strengths</p>
                            <ul className="list-disc space-y-0.5 pl-4 text-emerald-900/90">
                              {ev.strengths.map((s, sIdx) => (
                                <li key={sIdx}>{s}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {ev.blindSpots && ev.blindSpots.length > 0 ? (
                          <div className="rounded-md border border-amber-200 bg-amber-50/50 p-2">
                            <p className="mb-1 font-semibold text-amber-900">
                              Blind Spots / Pushback Risks
                            </p>
                            <ul className="list-disc space-y-0.5 pl-4 text-amber-900/90">
                              {ev.blindSpots.map((b, bIdx) => (
                                <li key={bIdx}>{b}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    {ev.suggestedAnswer ? (
                      <div className="mt-2.5 rounded-md border border-indigo-200 border-l-4 border-l-indigo-500 bg-indigo-50/70 p-2.5">
                        <p className="mb-1 flex items-center gap-1.5 font-semibold text-indigo-950">
                          <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                          Suggested Better Answer (Study &amp; Practice)
                        </p>
                        <p className="whitespace-pre-wrap leading-relaxed text-slate-800">
                          {ev.suggestedAnswer}
                        </p>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <TrendingUp className="h-4 w-4 text-slate-700" />
              Recommended Action Plan
            </p>
            <ul className="space-y-2">
              {payload.actionPlan.map((plan, idx) => (
                <li
                  key={idx}
                  className="flex flex-wrap items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs"
                >
                  <Badge variant="outline" className="shrink-0">
                    {plan.priority}
                  </Badge>
                  <div>
                    <span className="font-semibold text-slate-900">{plan.topic}: </span>
                    <span className="text-slate-700">{plan.action}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onPracticeRound(session.roundType)}
            >
              <RotateCcw className="h-4 w-4" />
              Retry This Round
            </Button>
            {nextRound ? (
              <Button type="button" onClick={() => onPracticeRound(nextRound)}>
                Practice Next Round
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        </CardContent>
        ) : null}
      </Card>
    </div>
  );
}
