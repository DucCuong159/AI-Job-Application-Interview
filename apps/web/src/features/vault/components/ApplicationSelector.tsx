"use client";

import * as React from "react";
import {
  getTaxonomyLabels,
  VAULT_MAX_APPLICATIONS,
  type InterviewLanguage,
  type VaultApplicationOptionDto,
} from "@career-os/shared";
import { Check, Filter, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  pickSameTaxonomy,
  toggleSelection,
  type VaultTaxonomyLevel,
} from "../lib/vault-filters";

interface ApplicationSelectorProps {
  applications: readonly VaultApplicationOptionDto[];
  selectedIds: readonly string[];
  labelLanguage: InterviewLanguage;
  onApply: (ids: string[]) => void;
}

export function ApplicationSelector({
  applications,
  selectedIds,
  onApply,
}: ApplicationSelectorProps) {
  const [draftIds, setDraftIds] = React.useState<string[]>(() => [...selectedIds]);

  const anchorApp = React.useMemo(() => {
    const firstSelected = applications.find((app) => draftIds.includes(app.id));
    return firstSelected ?? applications[0] ?? null;
  }, [applications, draftIds]);

  const anchorLabels = React.useMemo(
    () =>
      anchorApp
        ? getTaxonomyLabels(
            anchorApp.industryGroup,
            anchorApp.discipline,
            anchorApp.role,
          )
        : null,
    [anchorApp],
  );
  const anchorRole = anchorApp?.role ?? null;
  const anchorDiscipline = anchorApp?.discipline ?? null;
  const anchorGroup = anchorApp?.industryGroup ?? null;

  const isDirty = React.useMemo(() => {
    if (draftIds.length !== selectedIds.length) return true;
    const selectedSet = new Set(selectedIds);
    return draftIds.some((id) => !selectedSet.has(id));
  }, [draftIds, selectedIds]);

  const handleToggle = (id: string) => {
    setDraftIds((prev) => {
      if (!prev.includes(id) && prev.length >= VAULT_MAX_APPLICATIONS) {
        return prev;
      }
      return toggleSelection(prev, id);
    });
  };

  const handleSelectAll = () => {
    setDraftIds(applications.slice(0, VAULT_MAX_APPLICATIONS).map((app) => app.id));
  };

  const handleSameTaxonomy = (level: VaultTaxonomyLevel, code: string) => {
    setDraftIds(
      pickSameTaxonomy(applications, level, code).slice(0, VAULT_MAX_APPLICATIONS),
    );
  };

  return (
    <Card className="border-slate-200 bg-white">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Layers className="h-4 w-4 text-slate-600" />
            Target Applications
            <Badge variant="secondary" className="text-[11px]">
              {draftIds.length}/{applications.length}
            </Badge>
          </CardTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={handleSelectAll}
              disabled={applications.length === 0}
            >
              All
            </Button>
            {anchorRole ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs"
                title={anchorLabels?.roleLabel ?? anchorRole}
                onClick={() => handleSameTaxonomy("role", anchorRole)}
              >
                Same Role
              </Button>
            ) : null}
            {anchorDiscipline ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs"
                title={anchorLabels?.disciplineLabel ?? anchorDiscipline}
                onClick={() => handleSameTaxonomy("discipline", anchorDiscipline)}
              >
                Same Discipline
              </Button>
            ) : null}
            {anchorGroup ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs"
                title={anchorLabels?.groupLabel ?? anchorGroup}
                onClick={() => handleSameTaxonomy("group", anchorGroup)}
              >
                Same Group
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              className="h-7 px-3 text-xs"
              disabled={!isDirty || draftIds.length === 0}
              onClick={() => onApply(draftIds)}
            >
              <Filter className="mr-1 h-3 w-3" />
              Apply
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {applications.length === 0 ? (
          <p className="text-xs text-slate-500">
            No CV–JD applications found yet. Create a scan from the Dashboard.
          </p>
        ) : (
          <div className="grid max-h-64 gap-2 overflow-x-hidden overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
            {applications.map((app) => {
              const checked = draftIds.includes(app.id);
              const atCap = !checked && draftIds.length >= VAULT_MAX_APPLICATIONS;
              return (
                <button
                  key={app.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  disabled={atCap}
                  onClick={() => handleToggle(app.id)}
                  className={`flex w-full min-w-0 items-start gap-2.5 rounded-lg border p-2.5 text-left transition ${
                    checked
                      ? "border-slate-900 bg-slate-50"
                      : atCap
                        ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-50"
                        : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white"
                    }`}
                  >
                    {checked ? <Check className="h-3 w-3" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-slate-900">
                      {app.jobTitle}
                    </span>
                    <span className="block truncate text-[11px] text-slate-500">
                      {app.companyName} · {app.language}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-slate-500">
                      <span>Debrief: {app.debriefCount}</span>
                      <span>·</span>
                      <span>Mock: {app.mockCount}</span>
                      {app.matchScore !== null ? (
                        <>
                          <span>·</span>
                          <span>ATS {app.matchScore}%</span>
                        </>
                      ) : null}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
