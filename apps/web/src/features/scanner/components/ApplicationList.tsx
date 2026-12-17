"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Briefcase, Trash2 } from "lucide-react";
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
      <CardHeader>
        <CardTitle className="text-base">CV–JD Match History ({applications.length})</CardTitle>
        <CardDescription>
          Open Power Edit Split-Screen to review the target JD and optimize your ATS score live.
        </CardDescription>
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
                  className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <Link href={`/scanner/${app.id}`} className="flex items-start gap-3">
                      <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">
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

                    <div className="pl-7">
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

                  <div className="flex shrink-0 items-center gap-2">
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
                      >
                        <Trash2 className="h-4 w-4 text-red-600" />
                      </Button>
                    )}

                    <Link
                      href={`/scanner/${app.id}`}
                      aria-label={`Open scan ${app.jobTitle}`}
                      className="rounded p-1 text-slate-400 hover:text-slate-700"
                    >
                      <ArrowRight className="h-4 w-4" />
                    </Link>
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
