import type { AtsAnalysis } from "@career-os/shared";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface ScoreSummaryProps {
  scannedScore: number;
  provider: string;
  liveAts: AtsAnalysis;
}

function getScoreStyle(score: number): { card: string; text: string } {
  if (score >= 75) {
    return {
      card: "border-emerald-200 bg-emerald-50/60",
      text: "text-emerald-700"
    };
  }
  if (score >= 50) {
    return {
      card: "border-amber-200 bg-amber-50/60",
      text: "text-amber-700"
    };
  }
  return {
    card: "border-red-200 bg-red-50/60",
    text: "text-red-700"
  };
}

export function ScoreSummary({ scannedScore, provider, liveAts }: ScoreSummaryProps) {
  const scannedStyle = getScoreStyle(scannedScore);
  const liveStyle = getScoreStyle(liveAts.score);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Score Summary</CardTitle>
          <Badge variant="outline">Provider: {provider}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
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
      </CardContent>
    </Card>
  );
}
