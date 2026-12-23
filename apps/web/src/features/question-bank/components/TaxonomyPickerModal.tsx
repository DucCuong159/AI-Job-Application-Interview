"use client";

import * as React from "react";
import {
  getTaxonomyLabels,
  searchTaxonomy,
  type TaxonomyIndustryGroup,
} from "@career-os/shared";
import { ArrowLeft, Check, ChevronRight, RotateCcw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface TaxonomySelection {
  industryGroups: string[];
  disciplines: string[];
  roles: string[];
}

export interface SingleTaxonomyPick {
  label: string;
  industryGroup: string | null;
  discipline: string | null;
  role: string | null;
}

interface TaxonomyPickerModalProps {
  open: boolean;
  initialSelection: TaxonomySelection;
  onClose: () => void;
  onApply: (selection: TaxonomySelection) => void;
  mode?: "multi" | "single";
  onSelectSingle?: (picked: SingleTaxonomyPick) => void;
}

function toggleCode(list: readonly string[], code: string): string[] {
  return list.includes(code)
    ? list.filter((item) => item !== code)
    : [...list, code];
}

export function TaxonomyPickerModal({
  open,
  initialSelection,
  onClose,
  onApply,
  mode = "multi",
  onSelectSingle,
}: TaxonomyPickerModalProps) {
  const isSingle = mode === "single";
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selection, setSelection] = React.useState<TaxonomySelection>(() => ({
    industryGroups: [...initialSelection.industryGroups],
    disciplines: [...initialSelection.disciplines],
    roles: [...initialSelection.roles],
  }));
  const [singlePick, setSinglePick] = React.useState<SingleTaxonomyPick | null>(null);
  const [activeGroupCode, setActiveGroupCode] = React.useState<string | null>(
    () => initialSelection.industryGroups[0] ?? null,
  );
  const [activeDisciplineCode, setActiveDisciplineCode] = React.useState<string | null>(
    () => initialSelection.disciplines[0] ?? null,
  );

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const filteredGroups: TaxonomyIndustryGroup[] = React.useMemo(
    () => searchTaxonomy(searchQuery),
    [searchQuery],
  );

  const activeGroup = React.useMemo(
    () => filteredGroups.find((g) => g.code === activeGroupCode) ?? null,
    [filteredGroups, activeGroupCode],
  );

  const activeDiscipline = React.useMemo(
    () =>
      activeGroup?.disciplines.find((d) => d.code === activeDisciplineCode) ??
      null,
    [activeGroup, activeDisciplineCode],
  );

  if (!open) return null;

  const totalSelected = isSingle
    ? singlePick
      ? 1
      : 0
    : selection.industryGroups.length +
      selection.disciplines.length +
      selection.roles.length;

  const handleClearAll = () => {
    setSelection({ industryGroups: [], disciplines: [], roles: [] });
    setSinglePick(null);
  };

  const handleConfirm = () => {
    if (isSingle && onSelectSingle) {
      if (singlePick) {
        onSelectSingle(singlePick);
      } else if (searchQuery.trim()) {
        onSelectSingle({
          label: searchQuery.trim(),
          industryGroup: null,
          discipline: null,
          role: null,
        });
      }
      onClose();
      return;
    }
    onApply(selection);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Select industry and role"
      onClick={onClose}
    >
      <div
        className="flex h-[min(86vh,680px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-base font-bold text-slate-900">Select Industry &amp; Role</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-200 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search industries or roles..."
              aria-label="Search industries or roles"
              className="h-10 rounded-xl border-slate-300 bg-slate-50 pl-9 text-sm focus:bg-white"
            />
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-slate-200 overflow-hidden md:grid-cols-3 md:divide-x md:divide-y-0">
          {/* Column 1: INDUSTRY GROUPS */}
          <div className="flex min-h-0 flex-col">
            <div className="bg-slate-50 px-4 py-2 text-[11px] font-bold tracking-wide text-slate-500">
              INDUSTRY GROUP
            </div>
            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
              {filteredGroups.length === 0 ? (
                <p className="p-4 text-center text-xs text-slate-400">
                  No matching industry groups
                </p>
              ) : (
                filteredGroups.map((group) => {
                  const isActive = group.code === activeGroupCode;
                  const isChecked = isSingle
                    ? singlePick?.industryGroup === group.code &&
                      singlePick.discipline === null &&
                      singlePick.role === null
                    : selection.industryGroups.includes(group.code);
                  return (
                    <div
                      key={group.code}
                      onClick={() => {
                        setActiveGroupCode(group.code);
                        setActiveDisciplineCode(null);
                      }}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 transition ${
                        isActive
                          ? "bg-slate-100 text-slate-900"
                          : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isChecked}
                        aria-label={`Select industry group ${group.label}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (isSingle) {
                            setSinglePick(
                              isChecked
                                ? null
                                : {
                                    label: group.label,
                                    industryGroup: group.code,
                                    discipline: null,
                                    role: null,
                                  },
                            );
                            return;
                          }
                          setSelection((prev) => ({
                            ...prev,
                            industryGroups: toggleCode(prev.industryGroups, group.code),
                          }));
                        }}
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          isChecked
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {isChecked ? <Check className="h-3 w-3" /> : null}
                      </button>
                      <span className="flex-1 text-xs font-semibold leading-snug">
                        {group.label}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Column 2: DISCIPLINES */}
          <div className="flex min-h-0 flex-col">
            <div className="bg-slate-50 px-4 py-2 text-[11px] font-bold tracking-wide text-slate-500">
              DISCIPLINE
            </div>
            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
              {!activeGroup ? (
                <div className="flex h-full flex-col items-center justify-center gap-1.5 p-6 text-center text-xs text-slate-400">
                  <ArrowLeft className="h-4 w-4" />
                  <span>Select an industry group</span>
                </div>
              ) : (
                activeGroup.disciplines.map((disc) => {
                  const isActive = disc.code === activeDisciplineCode;
                  const isChecked = isSingle
                    ? singlePick?.industryGroup === activeGroup.code &&
                      singlePick.discipline === disc.code &&
                      singlePick.role === null
                    : selection.disciplines.includes(disc.code);
                  return (
                    <div
                      key={disc.code}
                      onClick={() => setActiveDisciplineCode(disc.code)}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 transition ${
                        isActive
                          ? "bg-slate-100 text-slate-900"
                          : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={isChecked}
                        aria-label={`Select discipline ${disc.label}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          if (isSingle) {
                            setSinglePick(
                              isChecked
                                ? null
                                : {
                                    label: disc.label,
                                    industryGroup: activeGroup.code,
                                    discipline: disc.code,
                                    role: null,
                                  },
                            );
                            return;
                          }
                          setSelection((prev) => ({
                            ...prev,
                            disciplines: toggleCode(prev.disciplines, disc.code),
                          }));
                        }}
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          isChecked
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {isChecked ? <Check className="h-3 w-3" /> : null}
                      </button>
                      <span className="flex-1 text-xs font-medium leading-snug">
                        {disc.label}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Column 3: ROLES */}
          <div className="flex min-h-0 flex-col">
            <div className="bg-slate-50 px-4 py-2 text-[11px] font-bold tracking-wide text-slate-500">
              SPECIALIZATION / ROLE
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {!activeDiscipline ? (
                <div className="flex h-full flex-col items-center justify-center gap-1.5 p-6 text-center text-xs text-slate-400">
                  <ArrowLeft className="h-4 w-4" />
                  <span>Select a discipline</span>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {activeDiscipline.roles.map((role) => {
                    const isChecked = isSingle
                      ? singlePick?.role === role.code
                      : selection.roles.includes(role.code);
                    return (
                      <button
                        key={role.code}
                        type="button"
                        onClick={() => {
                          if (isSingle && activeGroup) {
                            const labels = getTaxonomyLabels(
                              activeGroup.code,
                              activeDiscipline.code,
                              role.code,
                            );
                            setSinglePick({
                              label: labels.roleLabel ?? role.label,
                              industryGroup: activeGroup.code,
                              discipline: activeDiscipline.code,
                              role: role.code,
                            });
                            return;
                          }
                          setSelection((prev) => ({
                            ...prev,
                            roles: toggleCode(prev.roles, role.code),
                          }));
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                          isChecked
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-slate-100 text-slate-700 hover:border-slate-300 hover:bg-slate-200"
                        }`}
                      >
                        {isChecked ? <Check className="h-3 w-3" /> : null}
                        {role.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClearAll}
            disabled={totalSelected === 0}
            className="gap-1.5 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear all
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {isSingle && searchQuery.trim().length > 0 && !singlePick ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onSelectSingle?.({
                    label: searchQuery.trim(),
                    industryGroup: null,
                    discipline: null,
                    role: null,
                  });
                  onClose();
                }}
                className="text-xs"
              >
                Use &ldquo;{searchQuery.trim()}&rdquo;
              </Button>
            ) : null}

            <Button
              type="button"
              size="sm"
              disabled={isSingle && !singlePick && !searchQuery.trim()}
              onClick={handleConfirm}
              className="gap-1.5 bg-slate-900 px-5 text-xs text-white hover:bg-slate-800"
            >
              Apply {totalSelected > 0 ? `(${totalSelected})` : ""}
              <Check className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
