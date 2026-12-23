"use client";

import type { AtsAnalysis } from "@career-os/shared";
import { CollapsibleSectionCard } from "@/components/shared/CollapsibleSectionCard";
import { Badge } from "@/components/ui/badge";

interface ScoreSummaryProps {
  scannedScore: number;
  provider: string;
  liveAts: AtsAnalysis;
}

function getScoreStyle(score: number): { card: string; text: string; badge: string } {
  if (score >= 75) {
    return {
      card: "border-emerald-200 bg-emerald-50/60",
      text: "text-emerald-700",
      badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
    };
  }
  if (score >= 50) {
    return {
      card: "border-amber-200 bg-amber-50/60",
      text: "text-amber-700",
      badge: "border-amber-200 bg-amber-50 text-amber-700",
    };
  }
  return {
    card: "border-red-200 bg-red-50/60",
    text: "text-red-700",
    badge: "border-red-200 bg-red-50 text-red-700",
  };
}

export function ScoreSummary({ scannedScore, provider, liveAts }: ScoreSummaryProps) {
  const scannedStyle = getScoreStyle(scannedScore);
  const liveStyle = getScoreStyle(liveAts.score);

  return (
    <CollapsibleSectionCard
      title="Score Summary"
      titleSuffix={
        <Badge variant="outline" className={`text-[11px] ${liveStyle.badge}`}>
          {liveAts.score}%
        </Badge>
      }
      headerActions={<Badge variant="outline">Provider: {provider}</Badge>}
      toggleAriaLabel="Toggle Score Summary"
      contentClassName="space-y-4"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className={`rounded-lg border p-3 ${scannedStyle.card}`}>
          <p className="text-xs font-medium text-slate-600">Scanned Score</p>
          <p className={`mt-1 text-2xl font-bold ${scannedStyle.text}`}>{scannedScore}%</p>
        </div>

        <div
          aria-live="polite"
          className={`rounded-lg border p-3 ${liveStyle.card}`}
        >
          <p className="text-xs font-medium text-slate-600">Live ATS Score</p>
          <p className={`mt-1 text-2xl font-bold ${liveStyle.text}`}>{liveAts.score}%</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 sm:grid-cols-4">
        <div className="rounded-md bg-slate-50 px-2.5 py-1.5">
          Keywords:{" "}
          <span className="font-semibold text-slate-900">{liveAts.breakdown.keywordScore}/60</span>
        </div>
        <div className="rounded-md bg-slate-50 px-2.5 py-1.5">
          Metrics:{" "}
          <span className="font-semibold text-slate-900">
            {liveAts.breakdown.quantifiedScore}/25
          </span>
        </div>
        <div className="rounded-md bg-slate-50 px-2.5 py-1.5">
          Action Verbs:{" "}
          <span className="font-semibold text-slate-900">
            {liveAts.breakdown.actionVerbScore}/10
          </span>
        </div>
        <div className="rounded-md bg-slate-50 px-2.5 py-1.5">
          Length:{" "}
          <span className="font-semibold text-slate-900">{liveAts.breakdown.lengthScore}/5</span>
        </div>
      </div>
    </CollapsibleSectionCard>
  );
}
