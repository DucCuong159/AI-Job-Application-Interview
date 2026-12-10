"use client";

import * as React from "react";
import { ArrowRight, Check, ChevronDown, ChevronUp, Copy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { XyzSuggestion } from "@/features/scanner/server/scanner-analyzer";

interface XyzSuggestionListProps {
  suggestions: XyzSuggestion[];
  onApplySuggestion?: (original: string, rewritten: string) => void;
}

function renderHighlightedRewrite(text: string): React.ReactNode {
  const parts = text.split(/(\[metric\]|\[số liệu\])/gi);
  return parts.map((part, idx) => {
    const lower = part.toLowerCase();
    if (lower === "[metric]" || lower === "[số liệu]") {
      return (
        <span
          key={`${idx}-${part}`}
          className="mx-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-amber-900"
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={`${idx}-${part}`}>{part}</React.Fragment>;
  });
}

export function XyzSuggestionList({
  suggestions,
  onApplySuggestion
}: XyzSuggestionListProps) {
  const [isOpen, setIsOpen] = React.useState(true);
  const [copiedIndex, setCopiedIndex] = React.useState<number | null>(null);

  async function handleCopy(text: string, index: number) {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedIndex(index);
      window.setTimeout(() => setCopiedIndex(null), 1600);
    } catch {
      // Clipboard API may be blocked in restricted browser contexts
    }
  }

  return (
    <Card>
      <CardHeader className={isOpen ? "pb-3" : "py-3.5"}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base">Google XYZ Rewrite Suggestions</CardTitle>
            <span className="text-xs font-medium text-slate-500">({suggestions.length})</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={isOpen}
            aria-label="Toggle Google XYZ Rewrite Suggestions"
            onClick={() => setIsOpen((prev) => !prev)}
            className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
          >
            {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </Button>
        </div>
        {isOpen ? (
          <CardDescription>
            Targeted experience &amp; project bullets rewritten with &ldquo;Accomplished X as
            measured by Y by doing Z&rdquo;. Fill in the highlighted placeholders with your real
            data.
          </CardDescription>
        ) : null}
      </CardHeader>
      {isOpen ? (
        <CardContent>
        {suggestions.length === 0 ? (
          <p className="text-sm text-slate-500">
            No additional rewrite suggestions for this scan.
          </p>
        ) : (
          <ul className="space-y-3">
            {suggestions.map((item, index) => (
              <li
                key={`${index}-${item.original.slice(0, 24)}`}
                className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm"
              >
                {item.sectionContext ? (
                  <Badge variant="outline" className="bg-white text-[11px] font-medium text-slate-700">
                    {item.sectionContext}
                  </Badge>
                ) : null}

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Original Bullet
                  </p>
                  <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-slate-700">
                    {item.original}
                  </p>
                </div>

                <div className="rounded-md border border-slate-200 bg-white p-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                    Google XYZ Rewrite
                  </p>
                  <p className="mt-1 whitespace-pre-line font-medium leading-relaxed text-slate-900">
                    {renderHighlightedRewrite(item.rewritten)}
                  </p>
                </div>

                {item.reason ? (
                  <p className="text-xs leading-relaxed text-slate-600">
                    <span className="font-semibold text-slate-700">Why this works:</span>{" "}
                    {item.reason}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleCopy(item.rewritten, index)}
                  >
                    {copiedIndex === index ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedIndex === index ? "Copied" : "Copy"}
                  </Button>

                  {onApplySuggestion ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="default"
                      onClick={() => onApplySuggestion(item.original, item.rewritten)}
                    >
                      Apply to CV
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        </CardContent>
      ) : null}
    </Card>
  );
}
