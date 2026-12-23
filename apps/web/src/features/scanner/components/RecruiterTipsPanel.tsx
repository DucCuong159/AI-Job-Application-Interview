"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import type { RecruiterTipsReport } from "@career-os/shared";
import { CollapsibleSectionCard } from "@/components/shared/CollapsibleSectionCard";
import { Badge } from "@/components/ui/badge";

interface RecruiterTipsPanelProps {
  report: RecruiterTipsReport;
}

export function RecruiterTipsPanel({ report }: RecruiterTipsPanelProps) {
  const [isOpen, setIsOpen] = React.useState(true);

  return (
    <CollapsibleSectionCard
      title="Recruiter Tips"
      titleSuffix={
        <Badge className="bg-slate-800 text-[10px] font-semibold uppercase tracking-wide text-white">
          IMPORTANT
        </Badge>
      }
      headerActions={
        <span className="text-xs font-medium text-slate-500">
          {report.passedCount}/{report.totalCount} checks optimal
        </span>
      }
      description="Real-time checks hiring managers look for during a 10-second resume review."
      open={isOpen}
      onOpenChange={setIsOpen}
      toggleAriaLabel="Toggle Recruiter Tips"
    >
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {report.items.map((item) => (
              <div
                key={item.id}
                className="grid gap-2 px-3 py-3 text-sm sm:grid-cols-[150px_24px_1fr] sm:items-start sm:gap-3"
              >
                <span className="font-semibold text-slate-800">{item.category}</span>

                <span className="mt-0.5 flex items-center">
                  {item.status === "pass" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Passed" />
                  ) : item.status === "warn" ? (
                    <AlertTriangle className="h-4 w-4 text-amber-500" aria-label="Warning" />
                  ) : (
                    <XCircle className="h-4 w-4 text-red-600" aria-label="Needs attention" />
                  )}
                </span>

                <p className="text-xs leading-relaxed text-slate-600">{item.message}</p>
              </div>
            ))}
          </div>
    </CollapsibleSectionCard>
  );
}
