"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  VAULT_LABELS,
  type InterviewVaultDto,
  type VaultScope,
} from "@career-os/shared";
import {
  ArrowLeft,
  BookOpen,
  CheckSquare,
  ChevronsDownUp,
  ChevronsUpDown,
  Square,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  buildVaultHref,
  filterVaultItems,
  toggleSelection,
  VAULT_ROUND_LABELS,
  type VaultRoundFilter,
  type VaultSourceFilter,
} from "../lib/vault-filters";
import { ApplicationSelector } from "./ApplicationSelector";
import { VaultPdfExportButton } from "./VaultPdfExportButton";
import { VaultQuestionCard } from "./VaultQuestionCard";
import { VaultSummaryPanel } from "./VaultSummaryPanel";

interface VaultWorkspaceProps {
  vault: InterviewVaultDto;
}

export function VaultWorkspace({ vault }: VaultWorkspaceProps) {
  const router = useRouter();
  const labels = VAULT_LABELS[vault.labelLanguage];
  const isVi = vault.labelLanguage === "VI";

  const [sourceFilter, setSourceFilter] = React.useState<VaultSourceFilter>("ALL");
  const [roundFilter, setRoundFilter] = React.useState<VaultRoundFilter>("ALL");
  const [includeSummaryInPdf, setIncludeSummaryInPdf] = React.useState(true);

  const visibleItems = React.useMemo(
    () =>
      filterVaultItems(vault.items, {
        source: sourceFilter,
        round: roundFilter,
      }),
    [vault.items, sourceFilter, roundFilter],
  );

  // Default: select all visible questions; deselected and collapsed IDs are tracked without effect setState.
  const [deselectedIds, setDeselectedIds] = React.useState<string[]>([]);
  const deselectedSet = React.useMemo(() => new Set(deselectedIds), [deselectedIds]);
  const [collapsedIds, setCollapsedIds] = React.useState<string[]>([]);
  const collapsedSet = React.useMemo(() => new Set(collapsedIds), [collapsedIds]);

  const selectedVisibleItems = React.useMemo(
    () => visibleItems.filter((item) => !deselectedSet.has(item.id)),
    [visibleItems, deselectedSet],
  );

  const selectedApplications = React.useMemo(() => {
    const idSet = new Set(vault.selectedApplicationIds);
    return vault.availableApplications.filter((app) => idSet.has(app.id));
  }, [vault.availableApplications, vault.selectedApplicationIds]);

  const allVisibleSelected =
    visibleItems.length > 0 && selectedVisibleItems.length === visibleItems.length;

  const allVisibleCollapsed =
    visibleItems.length > 0 && visibleItems.every((item) => collapsedSet.has(item.id));

  const handleToggleItem = (id: string) => {
    setDeselectedIds((prev) => toggleSelection(prev, id));
  };

  const handleToggleExpandItem = (id: string) => {
    setCollapsedIds((prev) => toggleSelection(prev, id));
  };

  const handleToggleExpandAllVisible = () => {
    if (allVisibleCollapsed) {
      const visibleIdSet = new Set(visibleItems.map((item) => item.id));
      setCollapsedIds((prev) => prev.filter((id) => !visibleIdSet.has(id)));
    } else {
      setCollapsedIds((prev) => {
        const merged = new Set(prev);
        for (const item of visibleItems) merged.add(item.id);
        return Array.from(merged);
      });
    }
  };

  const handleToggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setDeselectedIds((prev) => {
        const merged = new Set(prev);
        for (const item of visibleItems) merged.add(item.id);
        return Array.from(merged);
      });
    } else {
      const visibleIdSet = new Set(visibleItems.map((item) => item.id));
      setDeselectedIds((prev) => prev.filter((id) => !visibleIdSet.has(id)));
    }
  };

  const handleApplyApplications = (ids: string[]) => {
    router.replace(buildVaultHref(ids, vault.scope));
  };

  const handleScopeChange = (nextScope: VaultScope) => {
    if (nextScope === vault.scope) return;
    router.replace(buildVaultHref(vault.selectedApplicationIds, nextScope));
  };

  const selectorKey = vault.selectedApplicationIds.join(",");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition-colors hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Dashboard
            </Link>
            <Link
              href="/interview-guides"
              className="inline-flex items-center gap-1 text-slate-500 transition-colors hover:text-slate-900"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Interview Guides
            </Link>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {labels.title}
          </h1>
          <p className="text-sm text-slate-600">{labels.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <VaultPdfExportButton
            payload={{
              labelLanguage: vault.labelLanguage,
              selectedApplications,
              includeSummary: includeSummaryInPdf,
              jdKeywords: vault.jdKeywords,
              missingKeywords: vault.missingKeywords,
              cvMetricHighlights: vault.cvMetricHighlights,
              items: selectedVisibleItems,
            }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant="secondary">
          {isVi ? "Tổng" : "Total"}: {vault.stats.totalItems}
        </Badge>
        <Badge variant="outline" className="border-rose-200 bg-rose-50 text-rose-700">
          Critical: {vault.stats.criticalCount}
        </Badge>
        <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800">
          Weak: {vault.stats.weakCount}
        </Badge>
        <Badge variant="outline" className="border-slate-200 text-slate-600">
          Debrief: {vault.stats.debriefItems}
        </Badge>
        <Badge variant="outline" className="border-slate-200 text-slate-600">
          Mock Coach: {vault.stats.mockCoachItems}
        </Badge>
        <Badge variant="outline" className="border-slate-200 text-slate-600">
          Mock Scorecard: {vault.stats.mockScorecardItems}
        </Badge>
      </div>

      {/* a. Target Applications */}
      <ApplicationSelector
        key={selectorKey}
        applications={vault.availableApplications}
        selectedIds={vault.selectedApplicationIds}
        labelLanguage={vault.labelLanguage}
        onApply={handleApplyApplications}
      />

      {/* b. Weak/All  →  c. Source  →  d. Round  + Expand/Collapse & Select All */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => handleScopeChange("weak")}
              className={`rounded px-2.5 py-1 font-medium transition ${
                vault.scope === "weak"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {isVi ? "Câu yếu (<70)" : "Weak (<70)"}
            </button>
            <button
              type="button"
              onClick={() => handleScopeChange("all")}
              className={`rounded px-2.5 py-1 font-medium transition ${
                vault.scope === "all"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {isVi ? "Tất cả câu" : "All questions"}
            </button>
          </div>

          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs">
            {(["ALL", "DEBRIEF", "MOCK"] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`rounded px-2.5 py-1 font-medium transition ${
                  sourceFilter === src
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {src === "ALL"
                  ? isVi
                    ? "Mọi nguồn"
                    : "All sources"
                  : src === "DEBRIEF"
                    ? "Debrief"
                    : "Mock"}
              </button>
            ))}
          </div>

          <select
            value={roundFilter}
            onChange={(event) => setRoundFilter(event.target.value as VaultRoundFilter)}
            aria-label={isVi ? "Lọc theo vòng phỏng vấn" : "Filter by interview round"}
            className="h-7 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-slate-400 focus:outline-none"
          >
            <option value="ALL">{isVi ? "Mọi vòng (R1–R4)" : "All rounds (R1–R4)"}</option>
            {Object.entries(VAULT_ROUND_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleToggleExpandAllVisible}
            disabled={visibleItems.length === 0}
            className="h-7 gap-1.5 px-2.5 text-xs text-slate-700"
          >
            {allVisibleCollapsed ? (
              <ChevronsUpDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronsDownUp className="h-3.5 w-3.5" />
            )}
            {allVisibleCollapsed
              ? isVi
                ? "Mở tất cả"
                : "Expand all"
              : isVi
                ? "Thu gọn tất cả"
                : "Collapse all"}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleToggleSelectAllVisible}
            disabled={visibleItems.length === 0}
            className="h-7 gap-1.5 px-2.5 text-xs text-slate-700"
          >
            {allVisibleSelected ? (
              <CheckSquare className="h-3.5 w-3.5" />
            ) : (
              <Square className="h-3.5 w-3.5" />
            )}
            {allVisibleSelected
              ? isVi
                ? "Bỏ chọn tất cả"
                : "Deselect all"
              : isVi
                ? "Chọn tất cả"
                : "Select all"}{" "}
            ({selectedVisibleItems.length}/{visibleItems.length})
          </Button>
        </div>
      </div>

      <VaultSummaryPanel
        labelLanguage={vault.labelLanguage}
        jdKeywords={vault.jdKeywords}
        missingKeywords={vault.missingKeywords}
        cvMetricHighlights={vault.cvMetricHighlights}
        includeSummaryInPdf={includeSummaryInPdf}
        onToggleIncludeSummary={setIncludeSummaryInPdf}
      />

      {visibleItems.length === 0 ? (
        <Card className="border-dashed border-slate-300 bg-slate-50/60">
          <CardContent className="space-y-3 py-12 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              {labels.emptyTitle}
            </h2>
            <p className="mx-auto max-w-md text-xs text-slate-600">
              {labels.emptyDescription}
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <Link
                href="/dashboard"
                className="inline-flex h-8 items-center rounded-md bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800"
              >
                {isVi ? "Về Dashboard" : "Go to Dashboard"}
              </Link>
              <Link
                href="/interview-guides"
                className="inline-flex h-8 items-center rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 hover:bg-slate-100"
              >
                {isVi ? "Đọc Interview Guides" : "Browse Interview Guides"}
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => (
            <VaultQuestionCard
              key={item.id}
              item={item}
              labelLanguage={vault.labelLanguage}
              selected={!deselectedSet.has(item.id)}
              expanded={!collapsedSet.has(item.id)}
              onToggleSelect={handleToggleItem}
              onToggleExpand={handleToggleExpandItem}
            />
          ))}
        </div>
      )}
    </div>
  );
}
