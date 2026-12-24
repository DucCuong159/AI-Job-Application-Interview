"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Coins, MessageSquare, RotateCcw, Sparkles } from "lucide-react";
import {
  getStageTurnLimits,
  INTERVIEW_CUSTOM_FOLLOW_UP_MAX,
  INTERVIEW_CUSTOM_FOLLOW_UP_MIN,
  INTERVIEW_CUSTOM_MAIN_MAX,
  INTERVIEW_CUSTOM_MAIN_MIN,
  INTERVIEW_ROUND_LABELS,
  ROUND_STAGE_BLUEPRINTS,
  type InterviewFeedbackMode,
  type InterviewLanguage,
  type InterviewRoundType,
  type InterviewSessionDetailDto,
  type SalaryBasis,
  type SalaryCurrency,
  type StageTurnLimitsMap
} from "@career-os/shared";
import { AppModal } from "@/components/shared/AppModal";
import { Alert } from "@/components/ui/alert";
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
  roundType,
  defaultLanguage = "EN"
}: StartInterviewModalProps) {
  const router = useRouter();
  const formId = React.useId();
  const [language, setLanguage] = React.useState<InterviewLanguage>(defaultLanguage);
  const [feedbackMode, setFeedbackMode] = React.useState<InterviewFeedbackMode>("END_OF_SESSION");
  const [currency, setCurrency] = React.useState<SalaryCurrency>("VND");
  const [basis, setBasis] = React.useState<SalaryBasis>("GROSS");
  const [currentSalary, setCurrentSalary] = React.useState("");
  const [expectedSalary, setExpectedSalary] = React.useState("");
  const [initialOffer, setInitialOffer] = React.useState("");
  const blueprints = ROUND_STAGE_BLUEPRINTS[roundType];
  const roundLabel = INTERVIEW_ROUND_LABELS[roundType].en;
  const defaultStageInputs = React.useMemo(() => {
    const initial: Record<number, { main: string; followUp: string }> = {};
    for (const stage of blueprints) {
      const limits = getStageTurnLimits(roundType, stage.stageOrder);
      initial[stage.stageOrder] = {
        main: String(limits.maxMainQuestions),
        followUp: String(limits.maxFollowUps)
      };
    }
    return initial;
  }, [blueprints, roundType]);
  const [stageInputs, setStageInputs] = React.useState<
    Record<number, { main: string; followUp: string }>
  >(defaultStageInputs);

  let totalMain = 0;
  let totalFollowUps = 0;
  let hasCustomStageLimits = false;
  for (const stage of blueprints) {
    const defaults = getStageTurnLimits(roundType, stage.stageOrder);
    const current = stageInputs[stage.stageOrder];
    const mainVal =
      current && current.main.trim() !== ""
        ? Number(current.main.trim())
        : defaults.maxMainQuestions;
    const followVal =
      current && current.followUp.trim() !== ""
        ? Number(current.followUp.trim())
        : defaults.maxFollowUps;
    const safeMain = Number.isInteger(mainVal) ? mainVal : defaults.maxMainQuestions;
    const safeFollow = Number.isInteger(followVal)
      ? followVal
      : defaults.maxFollowUps;
    totalMain += safeMain;
    totalFollowUps += safeFollow;
    if (
      safeMain !== defaults.maxMainQuestions ||
      safeFollow !== defaults.maxFollowUps
    ) {
      hasCustomStageLimits = true;
    }
  }

  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const showSalarySection =
    roundType === "HR_SCREENING" || roundType === "OFFER_NEGOTIATION";

  function handleStageInputChange(
    stageOrder: number,
    field: "main" | "followUp",
    raw: string
  ) {
    if (!/^\d{0,1}$/.test(raw)) return;
    const defaults = getStageTurnLimits(roundType, stageOrder);
    setStageInputs((prev) => ({
      ...prev,
      [stageOrder]: {
        main: prev[stageOrder]?.main ?? String(defaults.maxMainQuestions),
        followUp: prev[stageOrder]?.followUp ?? String(defaults.maxFollowUps),
        [field]: raw
      }
    }));
  }

  function handleStageInputBlur(
    stageOrder: number,
    field: "main" | "followUp"
  ) {
    const defaults = getStageTurnLimits(roundType, stageOrder);
    const min =
      field === "main" ? INTERVIEW_CUSTOM_MAIN_MIN : INTERVIEW_CUSTOM_FOLLOW_UP_MIN;
    const max =
      field === "main" ? INTERVIEW_CUSTOM_MAIN_MAX : INTERVIEW_CUSTOM_FOLLOW_UP_MAX;
    const fallback =
      field === "main" ? defaults.maxMainQuestions : defaults.maxFollowUps;

    setStageInputs((prev) => {
      const current = prev[stageOrder] ?? {
        main: String(defaults.maxMainQuestions),
        followUp: String(defaults.maxFollowUps)
      };
      const raw = current[field].trim();
      const parsed = raw === "" ? fallback : Number(raw);
      const clamped = Number.isInteger(parsed)
        ? Math.min(max, Math.max(min, parsed))
        : fallback;
      return {
        ...prev,
        [stageOrder]: {
          ...current,
          [field]: String(clamped)
        }
      };
    });
  }

  function handleResetStageLimits() {
    setStageInputs(defaultStageInputs);
  }

  async function handleStart(event: React.FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setError(null);

    const stageTurnLimits: StageTurnLimitsMap = {};
    for (const stage of blueprints) {
      const defaults = getStageTurnLimits(roundType, stage.stageOrder);
      const current = stageInputs[stage.stageOrder];
      const mainRaw = current?.main.trim() ?? "";
      const followRaw = current?.followUp.trim() ?? "";
      const parsedMain = mainRaw === "" ? defaults.maxMainQuestions : Number(mainRaw);
      const parsedFollow =
        followRaw === "" ? defaults.maxFollowUps : Number(followRaw);

      if (
        !Number.isInteger(parsedMain) ||
        parsedMain < INTERVIEW_CUSTOM_MAIN_MIN ||
        parsedMain > INTERVIEW_CUSTOM_MAIN_MAX
      ) {
        setError(
          `Stage ${stage.stageOrder} main questions must be between ${INTERVIEW_CUSTOM_MAIN_MIN} and ${INTERVIEW_CUSTOM_MAIN_MAX}.`
        );
        setIsSubmitting(false);
        return;
      }
      if (
        !Number.isInteger(parsedFollow) ||
        parsedFollow < INTERVIEW_CUSTOM_FOLLOW_UP_MIN ||
        parsedFollow > INTERVIEW_CUSTOM_FOLLOW_UP_MAX
      ) {
        setError(
          `Stage ${stage.stageOrder} follow-up questions must be between ${INTERVIEW_CUSTOM_FOLLOW_UP_MIN} and ${INTERVIEW_CUSTOM_FOLLOW_UP_MAX}.`
        );
        setIsSubmitting(false);
        return;
      }

      if (
        parsedMain !== defaults.maxMainQuestions ||
        parsedFollow !== defaults.maxFollowUps
      ) {
        stageTurnLimits[String(stage.stageOrder)] = {
          maxMainQuestions: parsedMain,
          maxFollowUps: parsedFollow
        };
      }
    }

    const hasStageOverrides = Object.keys(stageTurnLimits).length > 0;

    const hasSalaryInput =
      showSalaryInputHasValues({
        currentSalary,
        expectedSalary,
        initialOffer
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
          ...(hasStageOverrides ? { stageTurnLimits } : {}),
          ...(showSalarySection && hasSalaryInput
            ? {
                salaryContext: {
                  currency,
                  basis,
                  ...(currentSalary.trim() ? { currentSalary: currentSalary.trim() } : {}),
                  ...(expectedSalary.trim() ? { expectedSalary: expectedSalary.trim() } : {}),
                  ...(roundType === "OFFER_NEGOTIATION" && initialOffer.trim()
                    ? { initialOffer: initialOffer.trim() }
                    : {})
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
    <AppModal
      open
      onClose={onClose}
      size="xl"
      disableClose={isSubmitting}
      closeOnBackdropClick={false}
      title={
        <span className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 shrink-0 text-slate-800" />
          <span className="truncate">{roundLabel}</span>
        </span>
      }
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={isSubmitting}>
            {isSubmitting ? "Preparing Room..." : "Start Interview"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleStart} className="space-y-5">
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

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex h-9 items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/80 px-3.5">
              <div className="flex min-w-0 items-center gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <span>Session Stages ({blueprints.length})</span>
                </p>
                <span className="rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-medium tabular-nums text-slate-600">
                  {totalMain}M · {totalFollowUps}F
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {hasCustomStageLimits ? (
                  <button
                    type="button"
                    onClick={handleResetStageLimits}
                    disabled={isSubmitting}
                    className="inline-flex h-5 cursor-pointer items-center gap-1 rounded px-1.5 py-0 text-[11px] font-medium leading-none text-blue-600 transition-colors hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset
                  </button>
                ) : null}
                <div className="hidden items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500 sm:flex">
                  <span className="w-11 text-center">Main</span>
                  <span className="w-11 text-center">Follow</span>
                </div>
              </div>
            </div>
            <ol className="divide-y divide-slate-100">
              {blueprints.map((stage) => {
                const defaults = getStageTurnLimits(roundType, stage.stageOrder);
                const current = stageInputs[stage.stageOrder] ?? {
                  main: String(defaults.maxMainQuestions),
                  followUp: String(defaults.maxFollowUps)
                };
                const mainModified =
                  current.main.trim() !== "" &&
                  Number(current.main) !== defaults.maxMainQuestions;
                const followModified =
                  current.followUp.trim() !== "" &&
                  Number(current.followUp) !== defaults.maxFollowUps;
                return (
                  <li
                    key={stage.key}
                    className="flex flex-col gap-2 px-3.5 py-2.5 transition-colors hover:bg-slate-50/60 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600">
                        {stage.stageOrder}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium leading-snug text-slate-900">
                          {stage.titleEn}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {stage.targetDurationLabel}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 pl-7 sm:gap-2 sm:pl-0">
                      <label className="flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-500 sm:hidden">
                          Main
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={1}
                          aria-label={`Stage ${stage.stageOrder} main questions`}
                          value={current.main}
                          onChange={(event) =>
                            handleStageInputChange(
                              stage.stageOrder,
                              "main",
                              event.target.value
                            )
                          }
                          onBlur={() =>
                            handleStageInputBlur(stage.stageOrder, "main")
                          }
                          disabled={isSubmitting}
                          className={`h-7 w-11 rounded-md border text-center text-xs font-semibold tabular-nums text-slate-900 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:opacity-50 ${
                            mainModified
                              ? "border-slate-900/40 bg-slate-50"
                              : "border-slate-200 bg-white"
                          }`}
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span className="text-[11px] text-slate-500 sm:hidden">
                          Follow-up
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={1}
                          aria-label={`Stage ${stage.stageOrder} follow-up questions`}
                          value={current.followUp}
                          onChange={(event) =>
                            handleStageInputChange(
                              stage.stageOrder,
                              "followUp",
                              event.target.value
                            )
                          }
                          onBlur={() =>
                            handleStageInputBlur(stage.stageOrder, "followUp")
                          }
                          disabled={isSubmitting}
                          className={`h-7 w-11 rounded-md border text-center text-xs font-semibold tabular-nums text-slate-900 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:opacity-50 ${
                            followModified
                              ? "border-slate-900/40 bg-slate-50"
                              : "border-slate-200 bg-white"
                          }`}
                        />
                      </label>
                    </div>
                  </li>
                );
              })}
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
            </div>
          ) : null}
      </form>
    </AppModal>
  );
}

function showSalaryInputHasValues(values: {
  currentSalary: string;
  expectedSalary: string;
  initialOffer: string;
}): boolean {
  return Boolean(
    values.currentSalary.trim() ||
      values.expectedSalary.trim() ||
      values.initialOffer.trim()
  );
}
