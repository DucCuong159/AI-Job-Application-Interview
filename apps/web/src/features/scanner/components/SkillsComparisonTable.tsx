"use client";

import * as React from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X
} from "lucide-react";
import type { SkillComparisonRow } from "@career-os/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type SkillFilter = "all" | "missing" | "matched" | "must_have" | "nice_to_have";

interface SkillsComparisonTableProps {
  rows: SkillComparisonRow[];
  onAddSkill: (skill: string) => void;
  onRemoveSkill?: (skill: string) => void;
  removedCount?: number;
  onRestoreSkills?: () => void;
}

export function SkillsComparisonTable({
  rows,
  onAddSkill,
  onRemoveSkill,
  removedCount = 0,
  onRestoreSkills
}: SkillsComparisonTableProps) {
  const [isOpen, setIsOpen] = React.useState(true);
  const [filter, setFilter] = React.useState<SkillFilter>("all");
  const [newSkill, setNewSkill] = React.useState("");
  const [highlightedSkill, setHighlightedSkill] = React.useState<string | null>(null);
  const [copiedMode, setCopiedMode] = React.useState<"missing" | "all" | null>(null);

  const missingCount = rows.filter((row) => !row.matched).length;
  const matchedCount = rows.length - missingCount;
  const mustHaveCount = rows.filter((row) => row.priority === "must_have").length;
  const niceToHaveCount = rows.length - mustHaveCount;

  const visibleRows = React.useMemo(() => {
    if (filter === "missing") return rows.filter((row) => !row.matched);
    if (filter === "matched") return rows.filter((row) => row.matched);
    if (filter === "must_have") return rows.filter((row) => row.priority === "must_have");
    if (filter === "nice_to_have") return rows.filter((row) => row.priority === "nice_to_have");
    return rows;
  }, [filter, rows]);

  async function copySkills(mode: "missing" | "all") {
    const list =
      mode === "missing"
        ? rows.filter((row) => !row.matched).map((row) => row.skill)
        : rows.map((row) => row.skill);
    if (list.length === 0) return;

    try {
      await navigator.clipboard?.writeText(list.join(", "));
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 1800);
    } catch {
      // Clipboard API may be blocked in restricted browser contexts
    }
  }

  function handleAddSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = newSkill.trim();
    if (!clean) return;
    onAddSkill(clean);
    setHighlightedSkill(clean.toLowerCase());
    setNewSkill("");
  }

  return (
    <Card>
      <CardHeader className={isOpen ? "pb-3" : "py-3.5"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base">Skills Comparison</CardTitle>
            <Badge className="bg-slate-800 text-[10px] font-semibold uppercase tracking-wide text-white">
              HIGH IMPACT
            </Badge>
            <span className="text-xs font-medium text-slate-500">
              ({matchedCount}/{rows.length} matched)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {isOpen ? (
              <>
                {removedCount > 0 && onRestoreSkills ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onRestoreSkills}
                    className="text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore ({removedCount})
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => copySkills("missing")}
                  disabled={missingCount === 0}
                >
                  {copiedMode === "missing" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copy Missing
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => copySkills("all")}
                  disabled={rows.length === 0}
                >
                  {copiedMode === "all" ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copy All
                </Button>
              </>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={isOpen}
              aria-label="Toggle Skills Comparison"
              onClick={() => setIsOpen((prev) => !prev)}
              className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
            >
              {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </Button>
          </div>
        </div>
        {isOpen ? (
          <>
            <CardDescription>
              Unified Hard &amp; Soft Skills extracted from the JD. Supports aliases like ReactJS and
              React.js.
            </CardDescription>

            <div className="flex flex-wrap gap-1.5 pt-2">
              <Button
                type="button"
                size="sm"
                variant={filter === "all" ? "default" : "outline"}
                onClick={() => setFilter("all")}
              >
                All ({rows.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={filter === "missing" ? "default" : "outline"}
                onClick={() => setFilter("missing")}
              >
                Missing ({missingCount})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={filter === "matched" ? "default" : "outline"}
                onClick={() => setFilter("matched")}
              >
                Matched ({matchedCount})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={filter === "must_have" ? "default" : "outline"}
                onClick={() => setFilter("must_have")}
              >
                Must-have ({mustHaveCount})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={filter === "nice_to_have" ? "default" : "outline"}
                onClick={() => setFilter("nice_to_have")}
              >
                Nice-to-have ({niceToHaveCount})
              </Button>
            </div>
          </>
        ) : null}
      </CardHeader>

      {isOpen ? (
        <CardContent className="space-y-4">
        {visibleRows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
            No skills match this filter yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="px-3 py-2">Skill</th>
                  <th className="px-3 py-2 text-center">Nice-to-have</th>
                  <th className="px-3 py-2 text-center">Resume</th>
                  <th className="px-3 py-2 text-center">Job Description</th>
                  {onRemoveSkill ? <th className="w-10 px-2 py-2 text-right"><span className="sr-only">Actions</span></th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {visibleRows.map((row) => {
                  const isHighlighted = row.skill.toLowerCase() === highlightedSkill;
                  return (
                  <tr
                    key={row.skill}
                    className={
                      isHighlighted
                        ? "bg-blue-100 transition-colors"
                        : "hover:bg-slate-50/80"
                    }
                  >
                    <td className="px-3 py-2 font-medium text-slate-800">{row.skill}</td>
                    <td className="px-3 py-2 text-center">
                      {row.priority === "nice_to_have" ? (
                        <span
                          className="inline-flex items-center justify-center text-sky-600"
                          aria-label="Nice-to-have"
                          title="Nice-to-have"
                        >
                          <Sparkles className="h-4 w-4" />
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {row.resumeCount === 0 ? (
                        <span
                          className="inline-flex items-center justify-center text-red-600"
                          aria-label={`Missing ${row.skill} in resume`}
                        >
                          <X className="h-4 w-4" />
                        </span>
                      ) : (
                        <span className="font-semibold text-slate-900">{row.resumeCount}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-center text-slate-700">
                      {row.jdCount > 0 ? row.jdCount : "—"}
                    </td>
                    {onRemoveSkill ? (
                      <td className="px-2 py-1.5 text-right">
                        <button
                          type="button"
                          aria-label={`Remove skill ${row.skill}`}
                          onClick={() => onRemoveSkill(row.skill)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                          title="Exclude noisy or irrelevant skill from ATS score"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <form onSubmit={handleAddSubmit} className="flex items-center gap-2">
          <Input
            aria-label="Add custom skill"
            placeholder="Add a skill or keyword from the JD..."
            value={newSkill}
            onChange={(e) => setNewSkill(e.target.value)}
            className="h-9 flex-1 text-xs"
          />
          <Button
            type="submit"
            size="sm"
            variant="outline"
            disabled={!newSkill.trim()}
            className="h-9 shrink-0 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Skill
          </Button>
        </form>
        </CardContent>
      ) : null}
    </Card>
  );
}
