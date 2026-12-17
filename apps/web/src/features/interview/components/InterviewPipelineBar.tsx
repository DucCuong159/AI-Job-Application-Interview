"use client";

import * as React from "react";
import Link from "next/link";
import {
  Award,
  ChevronDown,
  ChevronUp,
  Clock,
  Play,
  RotateCcw,
} from "lucide-react";
import {
  INTERVIEW_ROUND_TYPES,
  type InterviewLanguage,
  type InterviewRoundType,
  type InterviewSessionSummaryDto,
} from "@career-os/shared";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { StartInterviewModal } from "./StartInterviewModal";

interface InterviewPipelineBarProps {
  jobApplicationId: string;
  companyName: string;
  jobTitle: string;
  defaultLanguage?: InterviewLanguage;
  sessions: readonly InterviewSessionSummaryDto[];
  compact?: boolean;
  collapsible?: boolean;
  defaultOpen?: boolean;
}

const SHORT_ROUND_META: Record<
  InterviewRoundType,
  { step: string; label: string; subtitle: string }
> = {
  HR_SCREENING: {
    step: "R1",
    label: "HR Screening",
    subtitle: "Motivation, JD fit & Gross/Net",
  },
  SPECIALIST_TECHNICAL: {
    step: "R2",
    label: "Specialist Panel",
    subtitle: "CV deep-dive & live case/system",
  },
  CEO_EXECUTIVE: {
    step: "R3",
    label: "CEO / Executive",
    subtitle: "ROI, ownership & ambiguity",
  },
  OFFER_NEGOTIATION: {
    step: "R4",
    label: "Deal Offer",
    subtitle: "Negotiate salary & win HR ally",
  },
};

function getScoreBadgeClass(score: number): string {
  if (score >= 75) {
    return "border-emerald-300 bg-emerald-50 text-emerald-700";
  }
  if (score >= 50) {
    return "border-amber-300 bg-amber-50 text-amber-700";
  }
  return "border-red-300 bg-red-50 text-red-700";
}

function summarizeRound(
  sessions: readonly InterviewSessionSummaryDto[],
  roundType: InterviewRoundType,
) {
  const matching = sessions.filter((item) => item.roundType === roundType);
  const activeSession =
    matching.find(
      (item) => item.status === "IN_PROGRESS" || item.status === "SCORING",
    ) ?? null;

  const completed = matching.filter(
    (item) =>
      item.status === "COMPLETED" && typeof item.overallScore === "number",
  );
  let bestScore: number | null = null;
  let bestSessionId: string | null = null;

  for (const item of completed) {
    const score = item.overallScore ?? 0;
    if (bestScore === null || score > bestScore) {
      bestScore = score;
      bestSessionId = item.id;
    }
  }

  const failedSession =
    matching.find((item) => item.status === "FAILED") ?? null;

  return {
    attempts: matching.length,
    activeSession,
    failedSession,
    bestScore,
    bestSessionId: bestSessionId ?? completed[0]?.id ?? null,
  };
}

export function InterviewPipelineBar({
  jobApplicationId,
  companyName,
  jobTitle,
  defaultLanguage = "EN",
  sessions,
  compact = false,
  collapsible = false,
  defaultOpen = true,
}: InterviewPipelineBarProps) {
  const [selectedRound, setSelectedRound] =
    React.useState<InterviewRoundType | null>(null);
  const [isOpen, setIsOpen] = React.useState(defaultOpen);

  if (compact) {
    return (
      <>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {INTERVIEW_ROUND_TYPES.map((roundType) => {
            const meta = SHORT_ROUND_META[roundType];
            const summary = summarizeRound(sessions, roundType);

            if (summary.activeSession) {
              return (
                <Link
                  key={roundType}
                  href={`/interview/${summary.activeSession.id}`}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-50 px-2 py-1 text-[11px] font-medium text-blue-700 transition-colors hover:bg-blue-100"
                >
                  <Clock className="h-3 w-3" />
                  <span>
                    {meta.step}: {meta.label}
                  </span>
                  <span className="rounded bg-blue-100 px-1 text-[10px]">
                    {summary.activeSession.status === "SCORING"
                      ? "Scoring"
                      : `Stage ${summary.activeSession.currentStage}/${summary.activeSession.totalStages} · Resume`}
                  </span>
                </Link>
              );
            }

            if (summary.bestScore !== null && summary.bestSessionId) {
              return (
                <div key={roundType} className="inline-flex items-center gap-1">
                  <Link
                    href={`/interview/${summary.bestSessionId}`}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-opacity hover:opacity-85 ${getScoreBadgeClass(summary.bestScore)}`}
                  >
                    <Award className="h-3 w-3" />
                    <span>
                      {meta.step}: {summary.bestScore}%
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSelectedRound(roundType)}
                    title={`Practice ${meta.label} again`}
                    aria-label={`Practice ${meta.label} again for ${jobTitle}`}
                    className="rounded border border-slate-200 bg-white p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              );
            }

            if (summary.failedSession) {
              return (
                <div key={roundType} className="inline-flex items-center gap-1">
                  <Link
                    href={`/interview/${summary.failedSession.id}`}
                    className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-700 transition-colors hover:bg-red-100"
                  >
                    <span>{meta.step}: Retry Score</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setSelectedRound(roundType)}
                    title={`Start new ${meta.label}`}
                    aria-label={`Start new ${meta.label} for ${jobTitle}`}
                    className="rounded border border-slate-200 bg-white p-1 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              );
            }

            return (
              <button
                key={roundType}
                type="button"
                onClick={() => setSelectedRound(roundType)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100"
              >
                <Play className="h-3 w-3 text-slate-500" />
                <span>
                  {meta.step}: {meta.label}
                </span>
              </button>
            );
          })}
        </div>

        <StartInterviewModal
          isOpen={selectedRound !== null}
          onClose={() => setSelectedRound(null)}
          jobApplicationId={jobApplicationId}
          companyName={companyName}
          jobTitle={jobTitle}
          roundType={selectedRound ?? "HR_SCREENING"}
          defaultLanguage={defaultLanguage}
        />
      </>
    );
  }

  const expanded = collapsible ? isOpen : true;

  return (
    <>
      <Card>
        <CardHeader className={expanded ? "pb-2.5" : "py-3.5"}>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base">
                  Mock Interview Pipeline (4 Rounds)
                </CardTitle>
                <Badge variant="outline" className="text-[11px]">
                  {sessions.length} session{sessions.length === 1 ? "" : "s"}
                </Badge>
              </div>
              {expanded ? (
                <CardDescription className="mt-0.5 text-xs">
                  Practice any round with live SSE questioning, hints, and
                  BullMQ scoring.
                </CardDescription>
              ) : null}
            </div>

            {collapsible ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                aria-label="Toggle Mock Interview Pipeline"
                onClick={() => setIsOpen((prev) => !prev)}
                className="h-7 w-7 shrink-0 p-0 text-slate-500 hover:text-slate-900"
              >
                {expanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            ) : null}
          </div>
        </CardHeader>

        {expanded ? (
          <CardContent className="pt-0">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {INTERVIEW_ROUND_TYPES.map((roundType) => {
                const meta = SHORT_ROUND_META[roundType];
                const summary = summarizeRound(sessions, roundType);

                return (
                  <div
                    key={roundType}
                    className="flex flex-col justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <Badge
                            variant="secondary"
                            className="px-1.5 py-0 text-[10px]"
                          >
                            {meta.step}
                          </Badge>
                          <h3 className="truncate text-xs font-semibold text-slate-900">
                            {meta.label}
                          </h3>
                        </div>
                        {summary.activeSession ? (
                          <Badge
                            variant="outline"
                            className="shrink-0 border-blue-200 bg-blue-50 px-1.5 py-0 text-[10px] text-blue-700"
                          >
                            {summary.activeSession.status === "SCORING"
                              ? "Scoring..."
                              : `Stage ${summary.activeSession.currentStage}/${summary.activeSession.totalStages}`}
                          </Badge>
                        ) : summary.bestScore !== null ? (
                          <Badge
                            variant="outline"
                            className={`shrink-0 px-1.5 py-0 text-[10px] ${getScoreBadgeClass(summary.bestScore)}`}
                          >
                            {summary.bestScore}%
                          </Badge>
                        ) : summary.failedSession ? (
                          <Badge
                            variant="outline"
                            className="shrink-0 border-red-200 bg-red-50 px-1.5 py-0 text-[10px] text-red-700"
                          >
                            Score failed
                          </Badge>
                        ) : summary.attempts > 0 ? (
                          <span className="shrink-0 text-[10px] text-slate-500">
                            Ended
                          </span>
                        ) : (
                          <span className="shrink-0 text-[10px] text-slate-500">
                            Not started
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {meta.subtitle}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {summary.activeSession ? (
                        <Link
                          href={`/interview/${summary.activeSession.id}`}
                          className={buttonVariants({
                            size: "sm",
                            className: "h-7 w-full px-2.5 text-xs",
                          })}
                        >
                          <Clock className="h-3 w-3" />
                          {summary.activeSession.status === "SCORING"
                            ? "Scoring"
                            : "Resume"}
                        </Link>
                      ) : (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant={
                              summary.bestScore !== null ? "outline" : "default"
                            }
                            className="h-7 flex-1 px-2.5 text-xs"
                            onClick={() => setSelectedRound(roundType)}
                          >
                            <Play className="h-3 w-3" />
                            {summary.bestScore !== null ? "Retry" : "Start"}
                          </Button>
                          {summary.bestSessionId ? (
                            <Link
                              href={`/interview/${summary.bestSessionId}`}
                              className={buttonVariants({
                                size: "sm",
                                variant: "ghost",
                                className: "h-7 px-2 text-xs",
                              })}
                            >
                              Score
                            </Link>
                          ) : summary.failedSession ? (
                            <Link
                              href={`/interview/${summary.failedSession.id}`}
                              className={buttonVariants({
                                size: "sm",
                                variant: "outline",
                                className: "h-7 px-2 text-xs",
                              })}
                            >
                              Retry Score
                            </Link>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        ) : null}
      </Card>

      <StartInterviewModal
        isOpen={selectedRound !== null}
        onClose={() => setSelectedRound(null)}
        jobApplicationId={jobApplicationId}
        companyName={companyName}
        jobTitle={jobTitle}
        roundType={selectedRound ?? "HR_SCREENING"}
        defaultLanguage={defaultLanguage}
      />
    </>
  );
}
