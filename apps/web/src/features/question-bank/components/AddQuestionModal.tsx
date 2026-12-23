"use client";

import * as React from "react";
import {
  INTERVIEW_ROUND_TYPES,
  QUESTION_LEVEL_LABELS,
  QUESTION_LEVELS,
  QUESTION_MAX_TAGS,
  QUESTION_ROUND_SHORT_LABELS,
  QUESTION_TAXONOMY,
  type InterviewRoundType,
  type QuestionBankItemDto,
  type QuestionLevel,
} from "@career-os/shared";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api-client";

interface AddQuestionModalProps {
  open: boolean;
  editingQuestion?: QuestionBankItemDto | null;
  onClose: () => void;
  onSaved: (question: QuestionBankItemDto, isEdit: boolean) => void;
}

export function AddQuestionModal({
  open,
  editingQuestion,
  onClose,
  onSaved,
}: AddQuestionModalProps) {
  const isEdit = Boolean(editingQuestion);
  const [questionTextVi, setQuestionTextVi] = React.useState(
    editingQuestion?.questionTextVi ?? "",
  );
  const [questionTextEn, setQuestionTextEn] = React.useState(
    editingQuestion?.questionTextEn ?? "",
  );
  const [roundType, setRoundType] = React.useState<InterviewRoundType>(
    editingQuestion?.roundType ?? "SPECIALIST_TECHNICAL",
  );
  const [level, setLevel] = React.useState<QuestionLevel>(
    editingQuestion?.level ?? "MID",
  );
  const [isGeneral, setIsGeneral] = React.useState(
    editingQuestion?.isGeneral ?? false,
  );
  const [industryGroup, setIndustryGroup] = React.useState(
    editingQuestion?.industryGroup ?? "it",
  );
  const [discipline, setDiscipline] = React.useState(
    editingQuestion?.discipline ?? "software_engineering",
  );
  const [role, setRole] = React.useState(editingQuestion?.role ?? "");
  const [tagsRaw, setTagsRaw] = React.useState(
    editingQuestion?.tags.join(", ") ?? "",
  );
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const activeGroupObj = React.useMemo(
    () => QUESTION_TAXONOMY.find((g) => g.code === industryGroup) ?? null,
    [industryGroup],
  );
  const activeDisciplineObj = React.useMemo(
    () =>
      activeGroupObj?.disciplines.find((d) => d.code === discipline) ?? null,
    [activeGroupObj, discipline],
  );

  if (!open) return null;

  const handleGroupChange = (nextGroup: string) => {
    setIndustryGroup(nextGroup);
    const group = QUESTION_TAXONOMY.find((g) => g.code === nextGroup);
    const firstDisc = group?.disciplines[0];
    setDiscipline(firstDisc?.code ?? "");
    setRole("");
  };

  const handleDisciplineChange = (nextDisc: string) => {
    setDiscipline(nextDisc);
    setRole("");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedVi = questionTextVi.trim();
    const trimmedEn = questionTextEn.trim();

    if (isEdit) {
      if (trimmedVi.length < 10 || trimmedEn.length < 10) {
        setError("When editing, please enter both Vietnamese and English versions (at least 10 characters each).");
        return;
      }
    } else {
      if (!trimmedVi && !trimmedEn) {
        setError("Please enter question content in Vietnamese or English.");
        return;
      }
      if (trimmedVi && trimmedVi.length < 10) {
        setError("Vietnamese content must be at least 10 characters.");
        return;
      }
      if (trimmedEn && trimmedEn.length < 10) {
        setError("English content must be at least 10 characters.");
        return;
      }
    }

    setSubmitting(true);

    const tags = tagsRaw
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, QUESTION_MAX_TAGS);

    const payload = {
      ...(trimmedVi ? { questionTextVi: trimmedVi } : {}),
      ...(trimmedEn ? { questionTextEn: trimmedEn } : {}),
      roundType,
      level,
      isGeneral,
      industryGroup: isGeneral ? null : industryGroup || null,
      discipline: isGeneral ? null : discipline || null,
      role: isGeneral ? null : role || null,
      tags,
    };

    try {
      const url = editingQuestion
        ? `/api/questions/${encodeURIComponent(editingQuestion.id)}`
        : "/api/questions";
      const response = await apiFetch(url, {
        method: editingQuestion ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => null)) as {
        question?: QuestionBankItemDto;
        error?: { message?: string };
      } | null;

      if (!response.ok || !body?.question) {
        setError(body?.error?.message ?? `Failed to save question (HTTP ${response.status}).`);
        return;
      }

      toast.success(isEdit ? "Question updated" : "Question added to bank");
      onSaved(body.question, isEdit);
      onClose();
    } catch {
      setError("Network error while connecting to the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const disableEn = !isEdit && questionTextVi.trim().length > 0;
  const disableVi = !isEdit && questionTextEn.trim().length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? "Edit question" : "Add new question"}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-base font-bold text-slate-900">
            {isEdit ? "Edit Question" : "Add New Question"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          id="qb-add-question-form"
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto p-5"
        >
          {error ? <Alert variant="destructive">{error}</Alert> : null}

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="qb-question-text-vi">
                Vietnamese Content {isEdit ? "*" : ""}
              </Label>
              <Textarea
                id="qb-question-text-vi"
                maxLength={1000}
                rows={3}
                disabled={disableVi}
                value={questionTextVi}
                onChange={(event) => setQuestionTextVi(event.target.value)}
                placeholder={
                  disableVi
                    ? "Locked while entering English text — clear EN text to re-enable."
                    : "Example: How do you handle race conditions when calling APIs in React?"
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qb-question-text-en">
                English Content {isEdit ? "*" : ""}
              </Label>
              <Textarea
                id="qb-question-text-en"
                maxLength={1000}
                rows={3}
                disabled={disableEn}
                value={questionTextEn}
                onChange={(event) => setQuestionTextEn(event.target.value)}
                placeholder={
                  disableEn
                    ? "Locked while entering Vietnamese text — clear VI text to re-enable."
                    : "Example: How do you prevent race conditions when handling async API requests in React?"
                }
              />
            </div>

            {!isEdit ? (
              <p className="text-xs text-slate-500">
                Enter 1 language (at least 10 characters); the other field will be auto-translated bilingually.
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="qb-round">Interview Round</Label>
              <select
                id="qb-round"
                value={roundType}
                onChange={(event) => {
                  const nextRound = event.target.value as InterviewRoundType;
                  setRoundType(nextRound);
                  if (!isEdit) {
                    setIsGeneral(nextRound !== "SPECIALIST_TECHNICAL");
                  }
                }}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs"
              >
                {INTERVIEW_ROUND_TYPES.map((rt) => (
                  <option key={rt} value={rt}>
                    {QUESTION_ROUND_SHORT_LABELS[rt]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qb-level">Experience Level</Label>
              <select
                id="qb-level"
                value={level}
                onChange={(event) => setLevel(event.target.value as QuestionLevel)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm"
              >
                {QUESTION_LEVELS.map((lv) => (
                  <option key={lv} value={lv}>
                    {QUESTION_LEVEL_LABELS[lv]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={isGeneral}
              onChange={(event) => setIsGeneral(event.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-slate-900"
            />
            General question (Behavioral / HR Screening applicable to all industries)
          </label>

          {!isGeneral ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="qb-group">Industry Group *</Label>
                <select
                  id="qb-group"
                  value={industryGroup}
                  onChange={(event) => handleGroupChange(event.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                >
                  {QUESTION_TAXONOMY.map((g) => (
                    <option key={g.code} value={g.code}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="qb-discipline">Discipline</Label>
                <select
                  id="qb-discipline"
                  value={discipline}
                  onChange={(event) => handleDisciplineChange(event.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                >
                  <option value="">-- All --</option>
                  {activeGroupObj?.disciplines.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="qb-role">Specialization / Role</Label>
                <select
                  id="qb-role"
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                >
                  <option value="">-- All --</option>
                  {activeDisciplineObj?.roles.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="qb-tags">Tags (max 5, comma-separated)</Label>
            <Input
              id="qb-tags"
              value={tagsRaw}
              onChange={(event) => setTagsRaw(event.target.value)}
              placeholder="React, Performance, System Design"
            />
          </div>
        </form>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3.5">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="qb-add-question-form"
            size="sm"
            disabled={submitting}
            className="gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
          >
            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {isEdit ? "Save Changes" : "Add Question"}
          </Button>
        </div>
      </div>
    </div>
  );
}
