"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, Search, Trash2, X } from "lucide-react";
import {
  getTaxonomyLabels,
  type ApplicationListItem,
  type InterviewLanguage,
  type InterviewSessionSummaryDto
} from "@career-os/shared";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InterviewPipelineBar } from "@/features/interview";
import { apiFetch } from "@/lib/api-client";
import {
  filterAndSortApplications,
  paginateApplications,
  type ApplicationSortMode,
} from "../lib/application-history-filters";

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
  const [searchQuery, setSearchQuery] = React.useState("");
  const [sortMode, setSortMode] = React.useState<ApplicationSortMode>("newest");
  const [page, setPage] = React.useState(1);

  const filteredApplications = React.useMemo(
    () =>
      filterAndSortApplications(applications, {
        query: searchQuery,
        sort: sortMode,
      }),
    [applications, searchQuery, sortMode],
  );

  const paginated = React.useMemo(
    () => paginateApplications(filteredApplications, page, 10),
    [filteredApplications, page],
  );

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
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">
            CV–JD Match History ({filteredApplications.length}
            {searchQuery.trim() ? `/${applications.length}` : ""})
          </CardTitle>

          {applications.length > 0 ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1 sm:w-64 sm:flex-initial">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search company, role, skill, or JD..."
                  aria-label="Search CV-JD match history"
                  className="h-8 pl-8 pr-7 text-xs"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchQuery("");
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>

              <select
                value={sortMode}
                onChange={(e) => {
                  setSortMode(e.target.value as ApplicationSortMode);
                  setPage(1);
                }}
                aria-label="Sort CV-JD match history"
                className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-slate-500 focus:outline-none"
              >
                <option value="newest">Newest</option>
                <option value="score_desc">Highest Score</option>
                <option value="company_asc">Company (A–Z)</option>
              </select>
            </div>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Alert variant="destructive">{error}</Alert> : null}

        {applications.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            No scans yet. Click &ldquo;New CV-JD Scan&rdquo; to analyze your first role.
          </p>
        ) : filteredApplications.length === 0 ? (
          <div className="space-y-2 rounded-lg border border-dashed border-slate-200 p-6 text-center">
            <p className="text-sm text-slate-600">
              No matching applications found for &ldquo;{searchQuery.trim()}&rdquo;.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setPage(1);
              }}
            >
              Clear search
            </Button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
            {paginated.items.map((app) => {
              const score = app.scanResult?.matchScore ?? 0;
              const taxLabels = getTaxonomyLabels(
                app.industryGroup,
                app.discipline,
                app.role,
              );
              const categoryLabel =
                taxLabels.roleLabel ??
                taxLabels.disciplineLabel ??
                taxLabels.groupLabel ??
                "General";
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
                          <span>{categoryLabel}</span>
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

        <PaginationBar
          page={paginated.page}
          totalPages={paginated.totalPages}
          onPageChange={setPage}
          ariaLabel="Match history pagination"
        />
      </CardContent>
    </Card>
  );
}
