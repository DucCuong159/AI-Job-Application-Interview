"use client";

import * as React from "react";
import {
  INTERVIEW_ROUND_TYPES,
  QUESTION_DIFFICULTIES,
  QUESTION_DIFFICULTY_LABELS,
  QUESTION_LEVEL_LABELS,
  QUESTION_LEVELS,
  QUESTION_MAX_TAGS,
  QUESTION_ROUND_SHORT_LABELS,
  QUESTION_TAXONOMY,
  type InterviewRoundType,
  type QuestionBankItemDto,
  type QuestionDifficulty,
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
  const [difficulty, setDifficulty] = React.useState<QuestionDifficulty>(
    editingQuestion?.difficulty ?? "MEDIUM",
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
  const [companyName, setCompanyName] = React.useState(
    editingQuestion?.companyName ?? "",
  );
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
        setError("Khi chỉnh sửa, vui lòng nhập cả bản Tiếng Việt và Tiếng Anh (tối thiểu 10 ký tự).");
        return;
      }
    } else {
      if (!trimmedVi && !trimmedEn) {
        setError("Vui lòng nhập nội dung câu hỏi bằng Tiếng Việt hoặc Tiếng Anh.");
        return;
      }
      if (trimmedVi && trimmedVi.length < 10) {
        setError("Nội dung Tiếng Việt tối thiểu 10 ký tự.");
        return;
      }
      if (trimmedEn && trimmedEn.length < 10) {
        setError("Nội dung Tiếng Anh tối thiểu 10 ký tự.");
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
      difficulty,
      isGeneral,
      industryGroup: isGeneral ? null : industryGroup || null,
      discipline: isGeneral ? null : discipline || null,
      role: isGeneral ? null : role || null,
      companyName: companyName.trim() || null,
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
        setError(body?.error?.message ?? `Không thể lưu câu hỏi (HTTP ${response.status}).`);
        return;
      }

      toast.success(isEdit ? "Đã cập nhật câu hỏi" : "Đã thêm câu hỏi vào ngân hàng");
      onSaved(body.question, isEdit);
      onClose();
    } catch {
      setError("Lỗi kết nối tới máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={isEdit ? "Chỉnh sửa câu hỏi" : "Thêm câu hỏi mới"}
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-base font-bold text-slate-900">
            {isEdit ? "Chỉnh sửa câu hỏi" : "Thêm câu hỏi mới"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-5">
          {error ? <Alert variant="destructive">{error}</Alert> : null}

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="qb-question-text-vi">
                Nội dung Tiếng Việt {isEdit ? "*" : ""}
              </Label>
              <Textarea
                id="qb-question-text-vi"
                maxLength={1000}
                rows={3}
                value={questionTextVi}
                onChange={(event) => setQuestionTextVi(event.target.value)}
                placeholder="Ví dụ: Bạn xử lý bài toán race condition khi gọi API trong React như thế nào?"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="qb-question-text-en">
                Nội dung Tiếng Anh {isEdit ? "*" : ""}
              </Label>
              <Textarea
                id="qb-question-text-en"
                maxLength={1000}
                rows={3}
                value={questionTextEn}
                onChange={(event) => setQuestionTextEn(event.target.value)}
                placeholder="Example: How do you prevent race conditions when handling async API requests in React?"
              />
            </div>

            {!isEdit ? (
              <p className="text-xs text-slate-500">
                Nhập ít nhất 1 ngôn ngữ (tối thiểu 10 ký tự). Ô để trống sẽ được hệ thống tự động điền bản dịch song ngữ.
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="qb-round">Vòng phỏng vấn</Label>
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
              <Label htmlFor="qb-level">Kinh nghiệm</Label>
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

            <div className="space-y-1.5">
              <Label htmlFor="qb-difficulty">Độ khó</Label>
              <select
                id="qb-difficulty"
                value={difficulty}
                onChange={(event) =>
                  setDifficulty(event.target.value as QuestionDifficulty)
                }
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm"
              >
                {QUESTION_DIFFICULTIES.map((diff) => (
                  <option key={diff} value={diff}>
                    {QUESTION_DIFFICULTY_LABELS[diff]}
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
            Đây là câu hỏi chung (Behavioral / HR Screening áp dụng cho mọi ngành)
          </label>

          {!isGeneral ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="qb-group">Nhóm ngành *</Label>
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
                <Label htmlFor="qb-discipline">Ngành nghề</Label>
                <select
                  id="qb-discipline"
                  value={discipline}
                  onChange={(event) => handleDisciplineChange(event.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                >
                  <option value="">-- Tất cả --</option>
                  {activeGroupObj?.disciplines.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="qb-role">Vị trí chuyên môn</Label>
                <select
                  id="qb-role"
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                  className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                >
                  <option value="">-- Tất cả --</option>
                  {activeDisciplineObj?.roles.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="qb-company">Công ty (tùy chọn)</Label>
              <Input
                id="qb-company"
                maxLength={100}
                value={companyName}
                onChange={(event) => setCompanyName(event.target.value)}
                placeholder="Ví dụ: Viettel IDC"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qb-tags">Thẻ chủ đề (tối đa 5, cách bằng dấu phẩy)</Label>
              <Input
                id="qb-tags"
                value={tagsRaw}
                onChange={(event) => setTagsRaw(event.target.value)}
                placeholder="React, Performance, System Design"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Hủy
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
            >
              {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {isEdit ? "Lưu thay đổi" : "Đăng câu hỏi"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
