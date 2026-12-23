"use client";

import * as React from "react";
import { VAULT_LABELS, type InterviewLanguage } from "@career-os/shared";
import { BarChart3, ChevronDown, ChevronUp, KeyRound, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface VaultSummaryPanelProps {
  labelLanguage: InterviewLanguage;
  jdKeywords: readonly string[];
  missingKeywords: readonly string[];
  cvMetricHighlights: readonly string[];
  includeSummaryInPdf: boolean;
  onToggleIncludeSummary: (checked: boolean) => void;
}

export function VaultSummaryPanel({
  labelLanguage,
  jdKeywords,
  missingKeywords,
  cvMetricHighlights,
  includeSummaryInPdf,
  onToggleIncludeSummary,
}: VaultSummaryPanelProps) {
  const [open, setOpen] = React.useState(true);
  const labels = VAULT_LABELS[labelLanguage];
  const isVi = labelLanguage === "VI";

  if (
    jdKeywords.length === 0 &&
    missingKeywords.length === 0 &&
    cvMetricHighlights.length === 0
  ) {
    return null;
  }

  return (
    <Card className="border-slate-200 bg-white">
      <CardHeader className={open ? "pb-3" : "py-3.5"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            className="flex items-center gap-2 text-left text-sm font-semibold text-slate-900"
          >
            <KeyRound className="h-4 w-4 text-slate-600" />
            <CardTitle className="text-sm font-semibold text-slate-900">
              {isVi
                ? "Tóm tắt ôn gấp: Từ khóa & Số liệu CV"
                : "Quick Review: Keywords & CV Metrics"}
            </CardTitle>
            {open ? (
              <ChevronUp className="h-4 w-4 text-slate-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-500" />
            )}
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={includeSummaryInPdf}
              onChange={(event) => onToggleIncludeSummary(event.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-400"
            />
            {isVi ? "Đưa vào PDF" : "Include in PDF"}
          </label>
        </div>
      </CardHeader>

      {open ? (
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            {missingKeywords.length > 0 ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                  <TriangleAlert className="h-3.5 w-3.5" />
                  {labels.missingKeywordsTitle} ({missingKeywords.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {missingKeywords.map((kw) => (
                    <Badge
                      key={`missing-${kw}`}
                      variant="outline"
                      className="border-rose-200 bg-rose-50 text-rose-700"
                    >
                      {kw}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}

            {jdKeywords.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700">
                  {labels.jdKeywordsTitle} ({jdKeywords.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {jdKeywords.map((kw) => (
                    <Badge key={`jd-${kw}`} variant="secondary" className="text-slate-700">
                      {kw}
                    </Badge>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {cvMetricHighlights.length > 0 ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <BarChart3 className="h-3.5 w-3.5" />
                {labels.cvMetricsTitle} ({cvMetricHighlights.length})
              </div>
              <ul className="space-y-1 text-xs leading-relaxed text-slate-700">
                {cvMetricHighlights.map((metric) => (
                  <li key={metric} className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <span>{metric}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}
