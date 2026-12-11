"use client";

import * as React from "react";
import { CheckCircle2, ChevronDown, ChevronUp, XCircle } from "lucide-react";
import type { SearchabilityReport } from "@career-os/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface SearchabilityPanelProps {
  report: SearchabilityReport;
}

export function SearchabilityPanel({ report }: SearchabilityPanelProps) {
  const [isOpen, setIsOpen] = React.useState(true);

  return (
    <Card>
      <CardHeader className={isOpen ? "pb-3" : "py-3.5"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base">Searchability</CardTitle>
            <Badge className="bg-slate-800 text-[10px] font-semibold uppercase tracking-wide text-white">
              IMPORTANT
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500">
              {report.passedCount}/{report.totalCount} checks passed
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={isOpen}
              aria-label="Toggle Searchability"
              onClick={() => setIsOpen((prev) => !prev)}
              className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
            >
              {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </Button>
          </div>
        </div>
        {isOpen ? (
          <CardDescription>
            How cleanly your resume structure parses in Applicant Tracking Systems and recruiter
            keyword filters. Fix any red X items in your CV on the left.
          </CardDescription>
        ) : null}
      </CardHeader>

      {isOpen ? (
        <CardContent>
          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
            {report.checks.map((check) => (
              <div
                key={check.id}
                className="grid gap-2 px-3 py-3 text-sm sm:grid-cols-[150px_24px_1fr] sm:items-start sm:gap-3"
              >
                <span className="font-semibold text-slate-800">{check.category}</span>

                <span className="mt-0.5 flex items-center">
                  {check.status === "pass" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Passed" />
                  ) : (
                    <XCircle className="h-4 w-4 text-red-600" aria-label="Needs attention" />
                  )}
                </span>

                <div className="space-y-1.5 text-xs leading-relaxed text-slate-600">
                  {check.details.length > 0 ? (
                    <ul className="space-y-1">
                      {check.details.map((item) => (
                        <li key={item.label} className="flex items-start gap-1.5">
                          {item.status === "pass" ? (
                            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          ) : (
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-500" />
                          )}
                          <span>{item.label}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{check.summary}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      ) : null}
    </Card>
  );
}
