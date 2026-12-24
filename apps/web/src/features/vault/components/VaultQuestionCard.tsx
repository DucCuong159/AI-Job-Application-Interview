"use client";

import * as React from "react";
import {
  VAULT_LABELS,
  type InterviewLanguage,
  type VaultAssessment,
  type VaultQuestionItemDto,
} from "@career-os/shared";
import { Check, ChevronDown, ChevronUp, Copy } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { VAULT_ROUND_LABELS, VAULT_SOURCE_LABELS } from "../lib/vault-filters";

const ASSESSMENT_BADGE_STYLES: Record<VaultAssessment, string> = {
  CRITICAL: "border-rose-200 bg-rose-50 text-rose-700",
  WEAK: "border-amber-200 bg-amber-50 text-amber-800",
  ADEQUATE: "border-orange-200 bg-orange-50 text-orange-700",
  STRONG: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

interface VaultQuestionCardProps {
  item: VaultQuestionItemDto;
  labelLanguage: InterviewLanguage;
  selected: boolean;
  expanded: boolean;
  onToggleSelect: (id: string) => void;
  onToggleExpand: (id: string) => void;
}

export function VaultQuestionCard({
  item,
  selected,
  expanded,
  onToggleSelect,
  onToggleExpand,
}: VaultQuestionCardProps) {
  const [copied, setCopied] = React.useState(false);
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const labels = VAULT_LABELS.EN;

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyGolden = async () => {
    if (!item.goldenAnswer) return;
    try {
      await navigator.clipboard.writeText(item.goldenAnswer);
      setCopied(true);
      toast.success("Copied golden answer");
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Copy failed");
    }
  };

  return (
    <Card
      className={`transition ${
        selected ? "border-slate-300 bg-white" : "border-slate-200 bg-slate-50/70 opacity-75"
      }`}
    >
      <CardHeader className="py-3.5">
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect(item.id)}
            aria-label={`${labels.questionLabel}: ${item.question}`}
            className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-slate-900 focus:ring-slate-400"
          />
          <button
            type="button"
            onClick={() => onToggleExpand(item.id)}
            aria-expanded={expanded}
            className="min-w-0 flex-1 space-y-2 text-left"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className={ASSESSMENT_BADGE_STYLES[item.assessment]}>
                {item.assessment}
                {item.score !== null ? ` · ${item.score}/100` : ""}
              </Badge>
              <Badge variant="secondary" className="text-[11px]">
                {VAULT_SOURCE_LABELS[item.source]}
              </Badge>
              <Badge variant="outline" className="border-slate-200 text-[11px] text-slate-600">
                {VAULT_ROUND_LABELS[item.roundType]}
                {item.stageOrder ? ` · S${item.stageOrder}` : ""}
              </Badge>
              <span className="text-[11px] font-medium text-slate-500">
                {item.jobTitle} — {item.companyName}
              </span>
            </div>
            <h3 className="text-sm font-semibold leading-snug text-slate-900">
              {item.question}
            </h3>
          </button>
          <button
            type="button"
            onClick={() => onToggleExpand(item.id)}
            aria-label={expanded ? "Collapse question" : "Expand question"}
            aria-expanded={expanded}
            className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            {expanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>
      </CardHeader>

      {expanded ? (
        <CardContent className="space-y-3 pl-10 text-xs">
        {item.candidateAnswer.trim().length > 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5">
            <p className="mb-0.5 font-semibold text-slate-700">
              {labels.candidateAnswerLabel}
            </p>
            <p className="whitespace-pre-line leading-relaxed text-slate-700">
              {item.candidateAnswer}
            </p>
          </div>
        ) : null}

        {item.strengths && item.strengths.length > 0 ? (
          <div className="rounded-lg border border-emerald-100 bg-emerald-50/50 p-2.5">
            <p className="mb-1 font-semibold text-emerald-800">{labels.strengthsLabel}</p>
            <ul className="list-disc space-y-0.5 pl-4 text-emerald-900/90">
              {item.strengths.map((s, idx) => (
                <li key={`${item.id}-str-${idx}`}>{s}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {item.redFlags.length > 0 ? (
          <div className="rounded-lg border border-rose-100 bg-rose-50/60 p-2.5">
            <p className="mb-1 font-semibold text-rose-800">{labels.redFlagsLabel}</p>
            <ul className="list-disc space-y-0.5 pl-4 text-rose-900/90">
              {item.redFlags.map((flag, idx) => (
                <li key={`${item.id}-rf-${idx}`}>{flag}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {item.critique && item.critique.trim() !== item.redFlags.join(" ").trim() ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <p className="mb-0.5 font-semibold text-slate-700">{labels.critiqueLabel}</p>
            <p className="leading-relaxed text-slate-600">{item.critique}</p>
          </div>
        ) : null}

        {item.missingPoints.length > 0 ? (
          <div className="rounded-lg border border-amber-100 bg-amber-50/60 p-2.5">
            <p className="mb-1 font-semibold text-amber-800">{labels.missingPointsLabel}</p>
            <ul className="list-disc space-y-0.5 pl-4 text-amber-900/90">
              {item.missingPoints.map((pt, idx) => (
                <li key={`${item.id}-mp-${idx}`}>{pt}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {item.goldenAnswer ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="font-semibold text-emerald-900">{labels.goldenAnswerLabel}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 border-emerald-200 bg-white px-2 text-[11px] text-emerald-800 hover:bg-emerald-50"
                onClick={handleCopyGolden}
              >
                {copied ? (
                  <>
                    <Check className="mr-1 h-3 w-3" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="mr-1 h-3 w-3" />
                    Copy
                  </>
                )}
              </Button>
            </div>
            <p className="whitespace-pre-line leading-relaxed text-slate-800">
              {item.goldenAnswer}
            </p>
          </div>
        ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}
