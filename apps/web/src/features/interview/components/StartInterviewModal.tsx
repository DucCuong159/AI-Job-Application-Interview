"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Briefcase, Coins, MessageSquare, Sparkles, X } from "lucide-react";
import {
  INTERVIEW_ROUND_LABELS,
  ROUND_STAGE_BLUEPRINTS,
  type InterviewFeedbackMode,
  type InterviewLanguage,
  type InterviewRoundType,
  type InterviewSessionDetailDto,
  type SalaryBasis,
  type SalaryCurrency
} from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiFetch } from "@/lib/api-client";

interface StartInterviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  jobApplicationId: string;
  companyName: string;
  jobTitle: string;
  roundType: InterviewRoundType;
  defaultLanguage?: InterviewLanguage;
}

export function StartInterviewModal(props: StartInterviewModalProps) {
  if (!props.isOpen) {
    return null;
  }

  return (
    <StartInterviewModalContent
      key={`${props.jobApplicationId}-${props.roundType}-${props.defaultLanguage ?? "EN"}`}
      {...props}
    />
  );
}

function StartInterviewModalContent({
  onClose,
  jobApplicationId,
  companyName,
  jobTitle,
  roundType,
  defaultLanguage = "EN"
}: StartInterviewModalProps) {
  const router = useRouter();
  const [language, setLanguage] = React.useState<InterviewLanguage>(defaultLanguage);
  const [feedbackMode, setFeedbackMode] = React.useState<InterviewFeedbackMode>("END_OF_SESSION");
  const [currency, setCurrency] = React.useState<SalaryCurrency>("VND");
  const [basis, setBasis] = React.useState<SalaryBasis>("GROSS");
  const [currentSalary, setCurrentSalary] = React.useState("");
  const [expectedSalary, setExpectedSalary] = React.useState("");
  const [initialOffer, setInitialOffer] = React.useState("");
  const [noticePeriod, setNoticePeriod] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSubmitting, onClose]);

  const showSalarySection =
    roundType === "HR_SCREENING" || roundType === "OFFER_NEGOTIATION";
  const blueprints = ROUND_STAGE_BLUEPRINTS[roundType];
  const roundLabel =
    language === "VI"
      ? INTERVIEW_ROUND_LABELS[roundType].vi
      : INTERVIEW_ROUND_LABELS[roundType].en;

  async function handleStart(event: React.FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setError(null);

    const hasSalaryInput =
      showSalaryInputHasValues({
        currentSalary,
        expectedSalary,
        initialOffer,
        noticePeriod
      }) || roundType === "OFFER_NEGOTIATION";

    try {
      const response = await apiFetch("/api/interviews", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "Idempotency-Key": crypto.randomUUID()
        },
        body: JSON.stringify({
          jobApplicationId,
          roundType,
          language,
          feedbackMode,
          ...(showSalarySection && hasSalaryInput
            ? {
                salaryContext: {
                  currency,
                  basis,
                  ...(currentSalary.trim() ? { currentSalary: currentSalary.trim() } : {}),
                  ...(expectedSalary.trim() ? { expectedSalary: expectedSalary.trim() } : {}),
                  ...(roundType === "OFFER_NEGOTIATION" && initialOffer.trim()
                    ? { initialOffer: initialOffer.trim() }
                    : {}),
                  ...(noticePeriod.trim() ? { noticePeriod: noticePeriod.trim() } : {})
                }
              }
            : {})
        })
      });

      const payload = (await response.json().catch(() => null)) as {
        session?: InterviewSessionDetailDto;
        error?: { message?: string };
      } | null;

      if (!response.ok || !payload?.session) {
        setError(
          payload?.error?.message ?? `Failed to start interview (${response.status}).`
        );
        return;
      }

      onClose();
      router.push(`/interview/${payload.session.id}`);
    } catch {
      setError("Network error while starting mock interview session.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="start-interview-modal-title"
        className="my-8 w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <Badge variant="secondary" className="mb-1.5 gap-1">
              <Briefcase className="h-3 w-3" />
              {jobTitle} — {companyName}
            </Badge>
            <h2
              id="start-interview-modal-title"
              className="flex items-center gap-2 text-lg font-semibold text-slate-900"
            >
              <Sparkles className="h-5 w-5 text-slate-800" />
              {roundLabel}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg bg-slate-100 p-1.5 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleStart} className="space-y-5 p-6">
          {error ? <Alert variant="destructive">{error}</Alert> : null}

          <div className="space-y-2">
            <Label>Interview Language</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={language === "VI" ? "default" : "outline"}
                onClick={() => setLanguage("VI")}
                disabled={isSubmitting}
              >
                Vietnamese (VI)
              </Button>
              <Button
                type="button"
                variant={language === "EN" ? "default" : "outline"}
                onClick={() => setLanguage("EN")}
                disabled={isSubmitting}
              >
                English (EN)
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Feedback Mode</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={feedbackMode === "END_OF_SESSION" ? "default" : "outline"}
                onClick={() => setFeedbackMode("END_OF_SESSION")}
                disabled={isSubmitting}
                className="h-auto flex-col items-start px-3 py-2 text-left"
              >
                <span className="text-xs font-semibold">End of Session</span>
                <span
                  className={`text-[11px] font-normal ${
                    feedbackMode === "END_OF_SESSION" ? "text-slate-200" : "text-slate-500"
                  }`}
                >
                  Full Scorecard after finishing
                </span>
              </Button>
              <Button
                type="button"
                variant={feedbackMode === "AFTER_EACH_TURN" ? "default" : "outline"}
                onClick={() => setFeedbackMode("AFTER_EACH_TURN")}
                disabled={isSubmitting}
                className="h-auto flex-col items-start px-3 py-2 text-left"
              >
                <span className="text-xs font-semibold">After Each Answer</span>
                <span
                  className={`text-[11px] font-normal ${
                    feedbackMode === "AFTER_EACH_TURN" ? "text-slate-200" : "text-slate-500"
                  }`}
                >
                  Instant Step A Score/10 + Step B Sample
                </span>
              </Button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
              <MessageSquare className="h-3.5 w-3.5" />
              Session Stages ({blueprints.length})
            </p>
            <ol className="space-y-1.5 text-xs text-slate-700">
              {blueprints.map((stage) => (
                <li key={stage.key} className="flex items-start justify-between gap-2">
                  <span>
                    <strong className="font-semibold">{stage.stageOrder}.</strong>{" "}
                    {language === "VI" ? stage.titleVi : stage.titleEn}
                  </span>
                  <span className="shrink-0 text-slate-500">
                    {stage.targetDurationLabel}
                  </span>
                </li>
              ))}
            </ol>
          </div>

          {showSalarySection ? (
            <div className="space-y-3 rounded-lg border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Coins className="h-4 w-4 text-amber-600" />
                  Compensation &amp; Offer Context (Optional)
                </p>
                <span className="text-[11px] text-slate-500">
                  Leave blank to auto-estimate from JD
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="salary-currency">Currency</Label>
                  <select
                    id="salary-currency"
                    value={currency}
                    onChange={(event) => setCurrency(event.target.value as SalaryCurrency)}
                    disabled={isSubmitting}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                  >
                    <option value="VND">VND</option>
                    <option value="USD">USD</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="salary-basis">Tax Basis</Label>
                  <select
                    id="salary-basis"
                    value={basis}
                    onChange={(event) => setBasis(event.target.value as SalaryBasis)}
                    disabled={isSubmitting}
                    className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900"
                  >
                    <option value="GROSS">Gross</option>
                    <option value="NET">Net</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="current-salary">Current Salary</Label>
                  <Input
                    id="current-salary"
                    placeholder={currency === "VND" ? "e.g. 32M VND" : "e.g. $2,200"}
                    value={currentSalary}
                    onChange={(event) => setCurrentSalary(event.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="expected-salary">Expected Salary</Label>
                  <Input
                    id="expected-salary"
                    placeholder={currency === "VND" ? "e.g. 45M VND" : "e.g. $3,000"}
                    value={expectedSalary}
                    onChange={(event) => setExpectedSalary(event.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {roundType === "OFFER_NEGOTIATION" ? (
                  <div className="space-y-1">
                    <Label htmlFor="initial-offer">Company Initial Offer</Label>
                    <Input
                      id="initial-offer"
                      placeholder={currency === "VND" ? "e.g. 38M VND" : "e.g. $2,500"}
                      value={initialOffer}
                      onChange={(event) => setInitialOffer(event.target.value)}
                      disabled={isSubmitting}
                    />
                  </div>
                ) : null}

                <div className="space-y-1">
                  <Label htmlFor="notice-period">Notice Period</Label>
                  <Input
                    id="notice-period"
                    placeholder="e.g. 30 days / Immediate"
                    value={noticePeriod}
                    onChange={(event) => setNoticePeriod(event.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Preparing Room..." : "Start Interview"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

function showSalaryInputHasValues(values: {
  currentSalary: string;
  expectedSalary: string;
  initialOffer: string;
  noticePeriod: string;
}): boolean {
  return Boolean(
    values.currentSalary.trim() ||
      values.expectedSalary.trim() ||
      values.initialOffer.trim() ||
      values.noticePeriod.trim()
  );
}
