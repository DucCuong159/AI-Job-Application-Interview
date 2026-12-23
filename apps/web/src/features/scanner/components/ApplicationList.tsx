"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, Trash2 } from "lucide-react";
import {
  INDUSTRY_LABELS,
  type ApplicationListItem,
  type IndustryType,
  type InterviewLanguage,
  type InterviewSessionSummaryDto
} from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InterviewPipelineBar } from "@/features/interview";
import { apiFetch } from "@/lib/api-client";

interface ApplicationListProps {
  applications: ApplicationListItem[];
  interviewSessionsByApp?: Record<string, InterviewSessionSummaryDto[]>;
}

function getHistoryScoreBadgeClass(score: number): string {
  if (score >= 75) {
    return "border-emerald-300 bg-emerald-50 text-emerald-700";
  }
  if (score >= 50) {
    return "border-amber-300 bg-amber-50 text-amber-700";
  }
  return "border-red-300 bg-red-50 text-red-700";
}

export function ApplicationList({
  applications,
  interviewSessionsByApp = {}
}: ApplicationListProps) {
  const router = useRouter();
  const [confirmingId, setConfirmingId] = React.useState<string | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function handleConfirmDelete(id: string) {
    if (deletingId) return;
    setError(null);
    setDeletingId(id);

    try {
      const response = await apiFetch(`/api/scans/${id}`, {
        method: "DELETE"
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(payload?.error?.message ?? "Failed to delete scan history.");
        return;
      }

      setConfirmingId(null);
      router.refresh();
    } catch {
      setError("Network error while deleting scan history.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Card>
      <CardHeader className="py-4">
        <CardTitle className="text-base">CV–JD Match History ({applications.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Alert variant="destructive">{error}</Alert> : null}

        {applications.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No scans yet. Click &ldquo;New CV-JD Scan&rdquo; to analyze your first role.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
            {applications.map((app) => {
              const score = app.scanResult?.matchScore ?? 0;
              const industryLabel =
                INDUSTRY_LABELS[app.industry as IndustryType] ?? app.industry;
              const isConfirming = confirmingId === app.id;
              const isDeleting = deletingId === app.id;

              return (
                <li
                  key={app.id}
                  className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-slate-50/80 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/scanner/${app.id}`}
                      className="group flex cursor-pointer items-start gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                    >
                      <Briefcase className="mt-0.5 hidden h-4 w-4 shrink-0 text-slate-500 transition-colors group-hover:text-slate-900 sm:block" />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold text-slate-900 transition-colors group-hover:text-slate-700 sm:truncate">
                          {app.jobTitle} — {app.companyName}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{industryLabel}</span>
                          <span>•</span>
                          <span>{app.language}</span>
                          {app.scanResult ? (
                            <Badge variant="outline" className="text-[11px]">
                              {app.scanResult.provider}
                            </Badge>
                          ) : null}
                          {app.isEdited ? (
                            <Badge
                              variant="secondary"
                              className="border-amber-200 bg-amber-50 text-[11px] text-amber-800"
                            >
                              Edited
                            </Badge>
                          ) : null}
                        </div>
                        {app.jdPreview ? (
                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                            {app.jdPreview}
                          </p>
                        ) : null}
                      </div>
                    </Link>

                    <div className="sm:pl-7">
                      <InterviewPipelineBar
                        compact
                        jobApplicationId={app.id}
                        companyName={app.companyName}
                        jobTitle={app.jobTitle}
                        defaultLanguage={app.language as InterviewLanguage}
                        sessions={interviewSessionsByApp[app.id] ?? []}
                      />
                    </div>
                  </div>

                  <div className="flex w-full shrink-0 items-center justify-between gap-2 sm:w-auto sm:justify-end">
                    <Badge variant="outline" className={getHistoryScoreBadgeClass(score)}>
                      AI Score: {score}%
                    </Badge>

                    {isConfirming ? (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={() => handleConfirmDelete(app.id)}
                          disabled={isDeleting}
                        >
                          {isDeleting ? "Deleting..." : "Confirm"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setConfirmingId(null)}
                          disabled={isDeleting}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setError(null);
                          setConfirmingId(app.id);
                        }}
                        aria-label={`Delete scan ${app.jobTitle} — ${app.companyName}`}
                        className="h-8 w-8 p-0"
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
