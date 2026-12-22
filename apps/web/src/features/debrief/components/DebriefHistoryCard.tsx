"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Plus,
} from "lucide-react";
import type {
  DebriefStatus,
  DebriefSummaryDto,
  InterviewRoundType,
} from "@career-os/shared";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface DebriefHistoryCardProps {
  jobApplicationId: string;
  debriefs: readonly DebriefSummaryDto[];
  defaultOpen?: boolean;
}

const ROUND_LABELS: Record<InterviewRoundType, string> = {
  HR_SCREENING: "R1 · HR Screening",
  SPECIALIST_TECHNICAL: "R2 · Specialist Panel",
  CEO_EXECUTIVE: "R3 · CEO / Executive",
  OFFER_NEGOTIATION: "R4 · Deal Offer",
};

const STATUS_META: Record<
  DebriefStatus,
  { label: string; className: string }
> = {
  PENDING: {
    label: "Pending",
    className: "border-slate-300 bg-slate-50 text-slate-700",
  },
  PROCESSING: {
    label: "Processing",
    className: "border-sky-300 bg-sky-50 text-sky-700",
  },
  COMPLETED: {
    label: "Completed",
    className: "border-emerald-300 bg-emerald-50 text-emerald-700",
  },
  FAILED: {
    label: "Failed",
    className: "border-red-300 bg-red-50 text-red-700",
  },
};

function getScoreBadgeClass(score: number): string {
  if (score >= 70) {
    return "border-emerald-300 bg-emerald-50 text-emerald-700";
  }
  if (score >= 50) {
    return "border-amber-300 bg-amber-50 text-amber-700";
  }
  return "border-red-300 bg-red-50 text-red-700";
}

function formatDisplayDate(item: DebriefSummaryDto): string {
  if (item.interviewDate) {
    return item.interviewDate;
  }
  return item.createdAt.slice(0, 10);
}

export function DebriefHistoryCard({
  jobApplicationId,
  debriefs,
  defaultOpen = true,
}: DebriefHistoryCardProps) {
  const [isOpen, setIsOpen] = React.useState(defaultOpen);

  return (
    <Card>
      <CardHeader className={isOpen ? "pb-3" : "py-3.5"}>
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-slate-700" />
              <CardTitle className="text-base">Post-Interview Debrief</CardTitle>
              <Badge variant="outline" className="text-[11px]">
                {debriefs.length}
              </Badge>
            </div>
            {isOpen ? (
              <CardDescription className="text-xs">
                Log real interview Q&amp;A to get AI scoring, red flags, and CV-grounded golden answers.
              </CardDescription>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              href={`/scanner/${encodeURIComponent(jobApplicationId)}/debrief/new`}
              className={buttonVariants({ variant: "default", size: "sm" })}
            >
              <Plus className="h-3.5 w-3.5" />
              New Debrief
            </Link>
            <button
              type="button"
              aria-expanded={isOpen}
              aria-label="Toggle Post-Interview Debrief"
              onClick={() => setIsOpen((prev) => !prev)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              {isOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </CardHeader>

      {isOpen ? (
        <CardContent className="space-y-2.5 pt-0">
          {debriefs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-4 text-center">
              <p className="text-xs text-slate-600">
                No post-interview debriefs yet. Record your real questions after an interview to review gaps.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {debriefs.map((item) => {
                const statusMeta = STATUS_META[item.status];
                return (
                  <Link
                    key={item.id}
                    href={`/debrief/${encodeURIComponent(item.id)}`}
                    className="block rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 transition-colors hover:border-slate-300 hover:bg-slate-50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {ROUND_LABELS[item.roundType]}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDisplayDate(item)}
                          </span>
                          <span>{item.language}</span>
                          <span>{item.itemCount} Q&amp;A</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className={statusMeta.className}>
                          {statusMeta.label}
                        </Badge>
                        {item.assessedLevel ? (
                          <Badge variant="secondary" className="text-[11px]">
                            {item.assessedLevel}
                          </Badge>
                        ) : null}
                        {typeof item.overallScore === "number" ? (
                          <Badge
                            variant="outline"
                            className={getScoreBadgeClass(item.overallScore)}
                          >
                            {item.overallScore}/100
                          </Badge>
                        ) : null}
                        {item.weakItemCount > 0 ? (
                          <Badge
                            variant="outline"
                            className="border-amber-300 bg-amber-50 text-amber-800"
                          >
                            <AlertTriangle className="mr-1 h-3 w-3" />
                            {item.weakItemCount} &lt; 70
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
