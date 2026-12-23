"use client";

import * as React from "react";
import Link from "next/link";
import {
  getTaxonomyLabels,
  QUESTION_DIFFICULTY_LABELS,
  QUESTION_LEVEL_LABELS,
  QUESTION_ROUND_SHORT_LABELS,
  type InterviewLanguage,
  type QuestionBankItemDto,
  type QuestionDifficulty,
} from "@career-os/shared";
import { BarChart2, Building2, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const DIFFICULTY_STYLES: Record<QuestionDifficulty, string> = {
  EASY: "border-emerald-200 bg-emerald-50 text-emerald-700",
  MEDIUM: "border-amber-200 bg-amber-50 text-amber-700",
  HARD: "border-rose-200 bg-rose-50 text-rose-700",
};

interface QuestionCardProps {
  question: QuestionBankItemDto;
  displayLanguage: InterviewLanguage;
  onEdit: (question: QuestionBankItemDto) => void;
  onDelete: (question: QuestionBankItemDto) => void;
}

export function QuestionCard({
  question,
  displayLanguage,
  onEdit,
  onDelete,
}: QuestionCardProps) {
  const taxonomy = getTaxonomyLabels(
    question.industryGroup,
    question.discipline,
    question.role,
  );
  const roleBadge = taxonomy.roleLabel ?? taxonomy.disciplineLabel ?? taxonomy.groupLabel;
  const displayText =
    displayLanguage === "EN" ? question.questionTextEn : question.questionTextVi;

  return (
    <Card className="border-slate-200 bg-white px-5 py-4 transition hover:border-slate-300 hover:shadow-xs">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className={`rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide ${DIFFICULTY_STYLES[question.difficulty]}`}
            >
              {QUESTION_DIFFICULTY_LABELS[question.difficulty]}
            </Badge>
            <Badge variant="secondary" className="rounded-md px-2 py-0.5 text-[10px]">
              {QUESTION_LEVEL_LABELS[question.level]}
            </Badge>
            <Badge
              variant="outline"
              className="rounded-md border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700"
            >
              {QUESTION_ROUND_SHORT_LABELS[question.roundType]}
            </Badge>
            {question.isGeneral ? (
              <Badge
                variant="outline"
                className="rounded-md border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700"
              >
                General
              </Badge>
            ) : roleBadge ? (
              <Badge
                variant="outline"
                className="rounded-md border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-600"
              >
                {roleBadge}
              </Badge>
            ) : null}
            {question.tags.map((tag) => (
              <Badge
                key={`${question.id}-${tag}`}
                variant="secondary"
                className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-normal text-slate-600"
              >
                {tag}
              </Badge>
            ))}
          </div>

          <h3 className="text-[15px] font-semibold leading-snug text-slate-900">
            {displayText}
          </h3>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
            {question.companyName ? (
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-slate-400" />
                {question.companyName}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1">
              <BarChart2 className="h-3.5 w-3.5 text-slate-400" />
              {question.practiceCount} {question.practiceCount === 1 ? "practice" : "practices"}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {question.isOwner ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Edit question"
                onClick={() => onEdit(question)}
                className="h-8 w-8 p-0 text-slate-500 hover:text-slate-900"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Delete question"
                onClick={() => onDelete(question)}
                className="h-8 w-8 p-0 text-slate-500 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : null}

          <Link
            href={`/question-bank/${encodeURIComponent(question.id)}/practice?lang=${displayLanguage}`}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition hover:border-slate-900 hover:bg-slate-900 hover:text-white"
          >
            Practice with AI
          </Link>
        </div>
      </div>
    </Card>
  );
}
