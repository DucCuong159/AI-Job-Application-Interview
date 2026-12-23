"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  INTERVIEW_ROUND_TYPES,
  QUESTION_LEVEL_LABELS,
  QUESTION_LEVELS,
  QUESTION_ROUND_SHORT_LABELS,
  type InterviewLanguage,
  type InterviewRoundType,
  type QuestionBankItemDto,
  type QuestionBankListResponseDto,
  type QuestionLevel,
  type QuestionSortMode,
} from "@career-os/shared";
import {
  ArrowLeft,
  ArrowUpDown,
  Briefcase,
  ChevronDown,
  Languages,
  Plus,
  Search,
  TrendingUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api-client";
import {
  buildActiveFilterChips,
  buildQuestionBankHref,
  clearAllQuestionBankFilters,
  type QuestionBankFilterState,
} from "../lib/question-bank-url";
import { AddQuestionModal } from "./AddQuestionModal";
import { QuestionCard } from "./QuestionCard";
import {
  TaxonomyPickerModal,
  type TaxonomySelection,
} from "./TaxonomyPickerModal";

interface QuestionBankWorkspaceProps {
  initialData: QuestionBankListResponseDto;
  filters: QuestionBankFilterState;
  isAuthenticated: boolean;
}

export function QuestionBankWorkspace({
  initialData,
  filters,
  isAuthenticated,
}: QuestionBankWorkspaceProps) {
  const router = useRouter();
  const [taxonomyOpen, setTaxonomyOpen] = React.useState(false);
  const [addModalOpen, setAddModalOpen] = React.useState(false);
  const [editingQuestion, setEditingQuestion] =
    React.useState<QuestionBankItemDto | null>(null);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  const selectedPositionCount =
    filters.industryGroups.length +
    filters.disciplines.length +
    filters.roles.length;

  const activeChips = React.useMemo(
    () => buildActiveFilterChips(filters),
    [filters],
  );

  const navigateWithFilters = (patch: Partial<QuestionBankFilterState>) => {
    const next: QuestionBankFilterState = {
      ...filters,
      ...patch,
      page: patch.page ?? 1,
    };
    router.replace(buildQuestionBankHref(next));
  };

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const q = String(formData.get("q") ?? "").trim().slice(0, 120);
    navigateWithFilters({ q });
  };

  const handleApplyTaxonomy = (selection: TaxonomySelection) => {
    setTaxonomyOpen(false);
    navigateWithFilters({
      industryGroups: selection.industryGroups,
      disciplines: selection.disciplines,
      roles: selection.roles,
    });
  };

  const handleAddClick = () => {
    if (!isAuthenticated) {
      router.push(`/login?next=${encodeURIComponent(buildQuestionBankHref(filters))}`);
      return;
    }
    setEditingQuestion(null);
    setAddModalOpen(true);
  };

  const handleEdit = (question: QuestionBankItemDto) => {
    setEditingQuestion(question);
    setAddModalOpen(true);
  };

  const handleDelete = async (question: QuestionBankItemDto) => {
    if (deletingId) return;
    const confirmed = window.confirm(
      "Are you sure you want to delete this question from the bank?",
    );
    if (!confirmed) return;

    setDeletingId(question.id);
    try {
      const response = await apiFetch(
        `/api/questions/${encodeURIComponent(question.id)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        toast.error(body?.error?.message ?? "Failed to delete question.");
        return;
      }
      toast.success("Question deleted");
      if (initialData.items.length === 1 && filters.page > 1) {
        navigateWithFilters({ page: filters.page - 1 });
      } else {
        router.refresh();
      }
    } catch {
      toast.error("Network error while connecting to the server.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaved = () => {
    router.refresh();
  };

  const taxonomyKey = [
    filters.industryGroups.join(","),
    filters.disciplines.join(","),
    filters.roles.join(","),
  ].join("|");

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header matching Dashboard & Interview Vault */}
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Link
              href={isAuthenticated ? "/dashboard" : "/"}
              className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition-colors hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
              {isAuthenticated ? "Dashboard" : "Home"}
            </Link>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Question Bank
          </h1>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={handleAddClick}
          className="h-9 gap-1.5 bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Question
        </Button>
      </header>

      <div className="space-y-5">
        {/* Search & Filter Panel */}
        <Card className="border-slate-200 bg-white shadow-xs">
          <CardContent className="space-y-4 p-4 sm:p-5">
            <form key={filters.q} onSubmit={handleSearchSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type="search"
                  name="q"
                  maxLength={120}
                  defaultValue={filters.q}
                  placeholder="Search questions..."
                  aria-label="Search questions"
                  className="h-10 rounded-lg border-slate-300 pl-9 text-sm"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                className="h-10 bg-slate-900 px-4 text-xs text-white hover:bg-slate-800"
              >
                Search
              </Button>
            </form>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={filters.round}
                onChange={(event) =>
                  navigateWithFilters({
                    round: event.target.value as "ALL" | InterviewRoundType,
                  })
                }
                aria-label="Filter by interview round"
                className="h-9 rounded-lg border border-slate-300 bg-white px-3 pr-7 text-xs font-medium text-slate-700 focus:border-slate-500 focus:outline-none"
              >
                <option value="ALL">All rounds</option>
                {INTERVIEW_ROUND_TYPES.map((rt) => (
                  <option key={rt} value={rt}>
                    {QUESTION_ROUND_SHORT_LABELS[rt]}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setTaxonomyOpen(true)}
                className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition ${
                  selectedPositionCount > 0
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Briefcase className="h-3.5 w-3.5" />
                {selectedPositionCount > 0
                  ? `Selected (${selectedPositionCount}) positions`
                  : "All positions"}
                <ChevronDown className="h-3.5 w-3.5 opacity-70" />
              </button>

              <div className="relative inline-flex items-center">
                <TrendingUp className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-500" />
                <select
                  value={filters.level}
                  onChange={(event) =>
                    navigateWithFilters({
                      level: event.target.value as "ALL" | QuestionLevel,
                    })
                  }
                  aria-label="Filter by experience level"
                  className="h-9 rounded-lg border border-slate-300 bg-white pl-8 pr-7 text-xs font-medium text-slate-700 focus:border-slate-500 focus:outline-none"
                >
                  <option value="ALL">All experience levels</option>
                  {QUESTION_LEVELS.map((lv) => (
                    <option key={lv} value={lv}>
                      {QUESTION_LEVEL_LABELS[lv]}
                    </option>
                  ))}
                </select>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={filters.includeGeneral}
                  onChange={(event) =>
                    navigateWithFilters({ includeGeneral: event.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                />
                Show general questions
              </label>
            </div>

            {activeChips.length > 0 ? (
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  {activeChips.map((chip) => (
                    <span
                      key={chip.key}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs text-slate-700"
                    >
                      <span>
                        {chip.prefix}:{" "}
                        <strong className="font-semibold text-slate-900">
                          {chip.value}
                        </strong>
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove filter ${chip.prefix}: ${chip.value}`}
                        onClick={() =>
                          router.replace(buildQuestionBankHref(chip.nextState))
                        }
                        className="rounded-full p-0.5 text-slate-500 transition hover:bg-slate-200 hover:text-slate-900"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    router.replace(
                      buildQuestionBankHref(
                        clearAllQuestionBankFilters(filters),
                      ),
                    )
                  }
                  className="text-xs font-medium text-slate-600 underline underline-offset-4 transition hover:text-slate-900"
                >
                  Clear all
                </button>
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            Showing <strong className="text-slate-900">{initialData.total}</strong> results
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <span className="hidden sm:inline">Display language:</span>
              <div className="relative inline-flex items-center">
                <Languages className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-500" />
                <select
                  value={filters.language}
                  onChange={(event) =>
                    navigateWithFilters({
                      language: event.target.value as InterviewLanguage,
                      page: filters.page,
                    })
                  }
                  aria-label="Question display language"
                  className="h-8 rounded-lg border border-slate-300 bg-white pl-8 pr-6 text-xs font-medium text-slate-700 focus:border-slate-500 focus:outline-none"
                >
                  <option value="VI">Vietnamese</option>
                  <option value="EN">English</option>
                </select>
              </div>
            </div>

            <div className="relative inline-flex items-center">
              <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-500" />
              <select
                value={filters.sort}
                onChange={(event) =>
                  navigateWithFilters({
                    sort: event.target.value as QuestionSortMode,
                  })
                }
                aria-label="Sort questions"
                className="h-8 rounded-lg border border-slate-300 bg-white pl-8 pr-6 text-xs font-medium text-slate-700 focus:border-slate-500 focus:outline-none"
              >
                <option value="popular">Most popular</option>
                <option value="newest">Newest</option>
              </select>
            </div>
          </div>
        </div>

        {/* Question Cards */}
        {initialData.items.length === 0 ? (
          <Card className="border-dashed border-slate-300 bg-white">
            <CardContent className="space-y-3 py-12 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No matching questions found
              </p>
              <p className="text-xs text-slate-500">
                Try clearing some position filters, switching languages, or enabling &ldquo;Show general questions&rdquo;.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  router.replace("/question-bank");
                }}
              >
                Reset filters
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {initialData.items.map((question) => (
              <QuestionCard
                key={question.id}
                question={question}
                displayLanguage={filters.language}
                onEdit={handleEdit}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}

        {/* Pagination */}
        <PaginationBar
          page={initialData.page}
          totalPages={initialData.totalPages}
          onPageChange={(nextPage) => navigateWithFilters({ page: nextPage })}
          ariaLabel="Question bank pagination"
        />
      </div>

      {taxonomyOpen ? (
        <TaxonomyPickerModal
          key={taxonomyKey}
          open={taxonomyOpen}
          initialSelection={{
            industryGroups: filters.industryGroups,
            disciplines: filters.disciplines,
            roles: filters.roles,
          }}
          onClose={() => setTaxonomyOpen(false)}
          onApply={handleApplyTaxonomy}
        />
      ) : null}

      {addModalOpen ? (
        <AddQuestionModal
          key={editingQuestion?.id ?? "new"}
          open={addModalOpen}
          editingQuestion={editingQuestion}
          onClose={() => setAddModalOpen(false)}
          onSaved={handleSaved}
        />
      ) : null}
    </main>
  );
}
