"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  FastForward,
  Flag,
  Lightbulb,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  SlidersHorizontal,
  Square,
  XCircle
} from "lucide-react";
import {
  INTERVIEW_CUSTOM_FOLLOW_UP_MAX,
  INTERVIEW_CUSTOM_FOLLOW_UP_MIN,
  INTERVIEW_CUSTOM_MAIN_MAX,
  INTERVIEW_CUSTOM_MAIN_MIN,
  INTERVIEW_ROUND_LABELS,
  INTERVIEW_ROUND_TYPES,
  ROUND_STAGE_BLUEPRINTS,
  type InterviewMessageDto,
  type InterviewRoundType,
  type InterviewSessionDetailDto,
  type InterviewSessionStatus,
  type InterviewTurnFeedback,
  type SalaryContext
} from "@career-os/shared";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api-client";
import { useInterviewStream } from "../hooks/use-interview-sse";
import { useVoiceInput } from "../hooks/use-voice-input";
import { InterviewScorecardView } from "./InterviewScorecardView";
import { StartInterviewModal } from "./StartInterviewModal";
import { VoiceComposerStatus } from "./VoiceComposerStatus";
import { VoiceWaveformBar } from "./VoiceWaveformBar";

interface InterviewRoomWorkspaceProps {
  initialSession: InterviewSessionDetailDto;
}

type HintViewMode = "outline" | "sample";

const COMPOSER_MIN_HEIGHT = 40;
const COMPOSER_AUTO_MAX_HEIGHT = 180;

export function formatInterviewStatusLabel(status: InterviewSessionStatus): string {
  switch (status) {
    case "IN_PROGRESS":
      return "In Progress";
    case "SCORING":
      return "Scoring";
    case "COMPLETED":
      return "Completed";
    case "FAILED":
      return "Failed";
    case "ABORTED":
      return "Ended";
  }
}

export function formatSalaryContextBadge(salaryContext: SalaryContext): string {
  const basisLabel = salaryContext.basis === "GROSS" ? "Gross" : "Net";
  const suffix = `${salaryContext.currency} ${basisLabel}`;
  const current = salaryContext.currentSalary?.trim();
  const expected = salaryContext.expectedSalary?.trim();
  const offer = salaryContext.initialOffer?.trim();

  if (offer && expected) {
    return `Offer ${offer} → ${expected} (${suffix})`;
  }
  if (current && expected) {
    return `${current} → ${expected} (${suffix})`;
  }
  if (expected) {
    return `Target ${expected} (${suffix})`;
  }
  if (offer) {
    return `Offer ${offer} (${suffix})`;
  }
  if (current) {
    return `Current ${current} (${suffix})`;
  }
  return `${salaryContext.currency} · ${basisLabel}`;
}

export function InterviewRoomWorkspace({ initialSession }: InterviewRoomWorkspaceProps) {
  const [session, setSession] = React.useState<InterviewSessionDetailDto>(initialSession);
  const [answerDraft, setAnswerDraft] = React.useState("");
  const [preferredNextTurnKind, setPreferredNextTurnKind] = React.useState<
    "AUTO" | "MAIN" | "FOLLOW_UP"
  >("AUTO");
  const [pendingCandidateText, setPendingCandidateText] = React.useState<string | null>(null);
  const [pendingTurnFeedback, setPendingTurnFeedback] =
    React.useState<InterviewTurnFeedback | null>(null);
  const [readyToFinish, setReadyToFinish] = React.useState(false);
  const [isFinishing, setIsFinishing] = React.useState(false);
  const [isAborting, setIsAborting] = React.useState(false);
  const [hintLoadingId, setHintLoadingId] = React.useState<string | null>(null);
  const [activeHintTab, setActiveHintTab] = React.useState<Record<string, HintViewMode | null>>(
    {}
  );
  const [showTranscriptInScorecard, setShowTranscriptInScorecard] = React.useState(
    initialSession.status === "SCORING"
  );
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [isEditingStageLimits, setIsEditingStageLimits] = React.useState(false);
  const [isUpdatingStageLimits, setIsUpdatingStageLimits] = React.useState(false);
  const [stageMainDraft, setStageMainDraft] = React.useState(
    String(initialSession.stageInfo.maxMainQuestions)
  );
  const [stageFollowDraft, setStageFollowDraft] = React.useState(
    String(initialSession.stageInfo.maxFollowUps)
  );
  const [nextRoundModal, setNextRoundModal] = React.useState<InterviewRoundType | null>(null);
  const [modelPopoverOpen, setModelPopoverOpen] = React.useState(false);
  const [modelStatuses, setModelStatuses] = React.useState<
    Array<{
      id: string;
      label: string;
      status: "available" | "rate_limited" | "overloaded" | "error";
      lastLatencyMs: number | null;
    }>
  >([]);
  const [loadingModels, setLoadingModels] = React.useState(false);

  async function handleSaveCurrentStageLimits() {
    if (isStreaming || isUpdatingStageLimits || session.status !== "IN_PROGRESS") {
      return;
    }

    const currentMain = session.stageInfo.maxMainQuestions;
    const currentFollowUp = session.stageInfo.maxFollowUps;
    const minMain = Math.max(
      INTERVIEW_CUSTOM_MAIN_MIN,
      session.stageInfo.mainQuestionsAsked
    );
    const minFollowUp = Math.max(
      INTERVIEW_CUSTOM_FOLLOW_UP_MIN,
      session.stageInfo.followUpsAsked
    );

    const parsedMain =
      stageMainDraft.trim() === "" ? currentMain : Number(stageMainDraft.trim());
    const parsedFollowUp =
      stageFollowDraft.trim() === ""
        ? currentFollowUp
        : Number(stageFollowDraft.trim());

    const nextMain = Number.isInteger(parsedMain)
      ? Math.min(INTERVIEW_CUSTOM_MAIN_MAX, Math.max(minMain, parsedMain))
      : currentMain;
    const nextFollowUp = Number.isInteger(parsedFollowUp)
      ? Math.min(
          INTERVIEW_CUSTOM_FOLLOW_UP_MAX,
          Math.max(minFollowUp, parsedFollowUp)
        )
      : currentFollowUp;

    setStageMainDraft(String(nextMain));
    setStageFollowDraft(String(nextFollowUp));

    if (nextMain === currentMain && nextFollowUp === currentFollowUp) {
      return;
    }

    setIsUpdatingStageLimits(true);
    try {
      const response = await apiFetch(`/api/interviews/${session.id}/stage-limits`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          stageOrder: session.currentStage,
          maxMainQuestions: nextMain,
          maxFollowUps: nextFollowUp
        })
      });
      const payload = (await response.json().catch(() => null)) as {
        session?: InterviewSessionDetailDto;
        error?: { message?: string };
      } | null;

      if (!response.ok || !payload?.session) {
        setStageMainDraft(String(currentMain));
        setStageFollowDraft(String(currentFollowUp));
        toast.error(
          payload?.error?.message ??
            `Failed to update stage limits (${response.status}).`
        );
        return;
      }

      setSession(payload.session);
    } catch {
      setStageMainDraft(String(currentMain));
      setStageFollowDraft(String(currentFollowUp));
      toast.error("Network error while updating stage question limits.");
    } finally {
      setIsUpdatingStageLimits(false);
    }
  }

  async function refreshModelStatuses() {
    setLoadingModels(true);
    try {
      const res = await apiFetch("/api/interviews/model-status");
      const json = (await res.json().catch(() => null)) as {
        models?: typeof modelStatuses;
      } | null;
      if (res.ok && Array.isArray(json?.models)) {
        setModelStatuses(json.models);
      } else if (!res.ok) {
        toast.error(`Failed to load AI model status (${res.status}).`);
      }
    } catch {
      toast.error("Network error while loading AI model status.");
    } finally {
      setLoadingModels(false);
    }
  }

  const chatScrollRef = React.useRef<HTMLDivElement | null>(null);
  const chatEndRef = React.useRef<HTMLDivElement | null>(null);
  const composerTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const nextKindMenuRef = React.useRef<HTMLDivElement | null>(null);
  const [isComposerExpanded, setIsComposerExpanded] = React.useState(false);
  const [nextKindMenuOpen, setNextKindMenuOpen] = React.useState(false);
  const { isStreaming, streamingText, sendTurn, stopStreaming } =
    useInterviewStream(session.id);
  const handleVoiceError = React.useCallback((msg: string) => {
    toast.error(msg);
  }, []);
  const voice = useVoiceInput(session.id, session.language, setAnswerDraft, handleVoiceError);

  React.useLayoutEffect(() => {
    const el = composerTextareaRef.current;
    if (!el || isComposerExpanded) return;
    el.style.height = "auto";
    const nextHeight = Math.min(
      COMPOSER_AUTO_MAX_HEIGHT,
      Math.max(COMPOSER_MIN_HEIGHT, el.scrollHeight)
    );
    el.style.height = `${nextHeight}px`;
  }, [answerDraft, isComposerExpanded, voice.isListening]);

  React.useEffect(() => {
    if (!nextKindMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        nextKindMenuRef.current &&
        !nextKindMenuRef.current.contains(event.target as Node)
      ) {
        setNextKindMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNextKindMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [nextKindMenuOpen]);

  const messageCount = session.messages.length;
  React.useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      const container = chatScrollRef.current;
      if (!container) {
        chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
        return;
      }
      if (streamingText.length > 0) {
        container.scrollTop = container.scrollHeight;
      } else {
        container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [messageCount, pendingCandidateText, pendingTurnFeedback, isStreaming, streamingText]);

  const blueprints = ROUND_STAGE_BLUEPRINTS[session.roundType];
  const roundLabel =
    session.language === "VI"
      ? INTERVIEW_ROUND_LABELS[session.roundType].vi
      : INTERVIEW_ROUND_LABELS[session.roundType].en;
  const candidateTurnsCount = session.messages.filter(
    (msg) => msg.role === "CANDIDATE"
  ).length;
  const latestCandidateMessageId =
    [...session.messages]
      .reverse()
      .find((msg) => msg.role === "CANDIDATE" && msg.feedback !== null)?.id ?? null;
  const currentRoundIdx = INTERVIEW_ROUND_TYPES.indexOf(session.roundType);
  const nextRound =
    currentRoundIdx !== -1 && currentRoundIdx + 1 < INTERVIEW_ROUND_TYPES.length
      ? (INTERVIEW_ROUND_TYPES[currentRoundIdx + 1] ?? null)
      : null;

  const scrollHintIntoView = React.useCallback((messageId: string) => {
    window.requestAnimationFrame(() => {
      const container = chatScrollRef.current;
      if (!container) return;
      const escaped =
        typeof CSS !== "undefined" && typeof CSS.escape === "function"
          ? CSS.escape(messageId)
          : messageId.replace(/"/g, '\\"');
      const target = container.querySelector(`[data-hint-panel-id="${escaped}"]`);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "end" });
      } else {
        container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
      }
    });
  }, []);
  const isFinalWrapUp = session.messages.some(
    (msg) =>
      msg.role === "INTERVIEWER" &&
      msg.stageOrder === session.totalStages &&
      msg.turnKind === "TRANSITION"
  );
  const effectiveReadyToFinish = readyToFinish || isFinalWrapUp;

  async function handleSubmitAnswer(event?: React.FormEvent) {
    event?.preventDefault();
    if (isStreaming || voice.isListening || voice.isTranscribing || session.status !== "IN_PROGRESS") {
      return;
    }

    const trimmed = answerDraft.trim();
    if (!trimmed) {
      toast.error(
        "Please write or speak your answer before sending, or click Skip Question."
      );
      return;
    }

    const savedDraft = trimmed;
    const requestedNextKind =
      preferredNextTurnKind === "AUTO" ? undefined : preferredNextTurnKind;
    setAnswerDraft("");
    setPreferredNextTurnKind("AUTO");
    setIsComposerExpanded(false);
    setNextKindMenuOpen(false);
    setPendingCandidateText(savedDraft);
    setPendingTurnFeedback(null);

    const ok = await sendTurn(
      {
        action: "answer",
        content: savedDraft,
        ...(requestedNextKind ? { preferredNextTurnKind: requestedNextKind } : {})
      },
      {
        onTurnFeedback: (feedback) => {
          setPendingTurnFeedback(feedback);
        },
        onDone: (updatedSession, shouldFinish) => {
          setPendingCandidateText(null);
          setPendingTurnFeedback(null);
          setSession(updatedSession);
          setReadyToFinish(shouldFinish);
        },
        onError: (message) => {
          setPendingCandidateText(null);
          setPendingTurnFeedback(null);
          toast.error(message);
          setAnswerDraft(savedDraft);
          setPreferredNextTurnKind(requestedNextKind ?? "AUTO");
        }
      }
    );

    setPendingCandidateText(null);
    setPendingTurnFeedback(null);
    if (!ok) {
      setAnswerDraft((current) => current || savedDraft);
    }
  }

  async function handleQuickAction(action: "skip" | "next_stage") {
    if (isStreaming || voice.isTranscribing || session.status !== "IN_PROGRESS") return;
    if (voice.isListening) {
      voice.cancel();
    }
    setPreferredNextTurnKind("AUTO");

    await sendTurn(
      { action },
      {
        onDone: (updatedSession, shouldFinish) => {
          setSession(updatedSession);
          setReadyToFinish(shouldFinish);
        },
        onError: (message) => {
          toast.error(message);
        }
      }
    );
  }

  async function handleToggleHint(message: InterviewMessageDto, mode: HintViewMode) {
    const currentlyOpen = activeHintTab[message.id] === mode;
    if (currentlyOpen) {
      setActiveHintTab((prev) => ({ ...prev, [message.id]: null }));
      return;
    }

    if (message.hint) {
      setActiveHintTab((prev) => ({ ...prev, [message.id]: mode }));
      scrollHintIntoView(message.id);
      return;
    }

    if (hintLoadingId) return;
    setHintLoadingId(message.id);

    try {
      const response = await apiFetch(
        `/api/interviews/${encodeURIComponent(session.id)}/messages/${encodeURIComponent(message.id)}/hint`,
        { method: "POST" }
      );
      const json = (await response.json().catch(() => null)) as {
        message?: InterviewMessageDto;
        error?: { message?: string };
      } | null;

      if (!response.ok || !json?.message) {
        toast.error(
          json?.error?.message ?? `Failed to load coaching hint (${response.status}).`
        );
        return;
      }

      const updatedMsg = json.message;
      setSession((prev) => ({
        ...prev,
        messages: prev.messages.map((item) =>
          item.id === updatedMsg.id ? updatedMsg : item
        )
      }));
      setActiveHintTab((prev) => ({ ...prev, [message.id]: mode }));
      scrollHintIntoView(message.id);
    } catch {
      toast.error("Network error while requesting interview hint.");
    } finally {
      setHintLoadingId(null);
    }
  }

  async function handleFinishInterview() {
    if (isFinishing || isStreaming || voice.isTranscribing) return;
    if (voice.isListening) {
      voice.cancel();
    }
    setIsFinishing(true);

    try {
      const response = await apiFetch(
        `/api/interviews/${encodeURIComponent(session.id)}/finish`,
        {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() }
        }
      );
      const json = (await response.json().catch(() => null)) as {
        session?: InterviewSessionDetailDto;
        error?: { message?: string };
      } | null;

      if (!response.ok || !json?.session) {
        toast.error(
          json?.error?.message ?? `Failed to finish interview (${response.status}).`
        );
        return;
      }

      setSession(json.session);
    } catch {
      toast.error("Network error while finishing interview.");
    } finally {
      setIsFinishing(false);
    }
  }

  async function handleAbortSession() {
    if (isAborting || isStreaming) return;
    if (voice.isListening) {
      voice.stop();
    }
    setIsAborting(true);

    try {
      const response = await apiFetch(
        `/api/interviews/${encodeURIComponent(session.id)}/abort`,
        { method: "POST" }
      );
      const json = (await response.json().catch(() => null)) as {
        session?: InterviewSessionDetailDto;
        error?: { message?: string };
      } | null;
      if (!response.ok || !json?.session) {
        toast.error(json?.error?.message ?? "Failed to abort session.");
        return;
      }
      setSession(json.session);
    } catch {
      toast.error("Network error while aborting session.");
    } finally {
      setIsAborting(false);
    }
  }

  const isScorecardPhase =
    session.status === "SCORING" ||
    session.status === "COMPLETED" ||
    session.status === "FAILED";

  return (
    <div className="flex min-h-full flex-col gap-3 lg:h-full lg:min-h-0">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            href={`/scanner/${session.jobApplicationId}`}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Scan
          </Link>
          <Link
            href="/dashboard"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Dashboard
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">{session.language}</Badge>
          {session.feedbackMode === "AFTER_EACH_TURN" ? (
            <Badge variant="secondary" className="border-indigo-200 bg-indigo-50 text-indigo-800">
              Coach Mode
            </Badge>
          ) : null}
          {session.salaryContext ? (
            <Badge variant="secondary">
              {formatSalaryContextBadge(session.salaryContext)}
            </Badge>
          ) : null}
          <Badge
            variant={session.status === "IN_PROGRESS" ? "default" : "secondary"}
          >
            {formatInterviewStatusLabel(session.status)}
          </Badge>
          <div className="relative">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const next = !modelPopoverOpen;
                setModelPopoverOpen(next);
                if (next && modelStatuses.length === 0) {
                  void refreshModelStatuses();
                }
              }}
              className="h-7 px-2.5 text-xs"
            >
              AI Models
            </Button>
            {modelPopoverOpen ? (
              <div className="absolute right-0 z-30 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">
                    Gemini Model Status
                  </span>
                  <button
                    type="button"
                    onClick={() => void refreshModelStatuses()}
                    disabled={loadingModels}
                    className="text-[11px] font-medium text-blue-600 hover:underline disabled:opacity-50"
                  >
                    {loadingModels ? "Loading..." : "Refresh"}
                  </button>
                </div>
                <div className="space-y-1.5">
                  {modelStatuses.map((m) => {
                    const dotClass =
                      m.status === "available"
                        ? "bg-emerald-500"
                        : m.status === "overloaded"
                          ? "bg-amber-500"
                          : "bg-red-500";
                    const statusText =
                      m.status === "available"
                        ? "Ready"
                        : m.status === "overloaded"
                          ? "503 High Demand"
                          : m.status === "rate_limited"
                            ? "429 Quota"
                            : "Error";
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                          <span className="font-medium text-slate-800">{m.label}</span>
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {m.lastLatencyMs !== null
                            ? `${(m.lastLatencyMs / 1000).toFixed(1)}s`
                            : statusText}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div
        className={`flex flex-col gap-4 lg:grid lg:min-h-0 lg:flex-1 ${
          sidebarCollapsed
            ? "lg:grid-cols-[64px_minmax(0,1fr)]"
            : "lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]"
        }`}
      >
        <aside className="shrink-0 lg:flex lg:min-h-0 lg:flex-col lg:overflow-y-auto">
          {sidebarCollapsed ? (
            <Card className="flex flex-row flex-wrap items-center justify-start gap-2 p-2 lg:flex-col lg:py-3">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setSidebarCollapsed(false)}
                title="Expand sidebar"
                aria-label="Expand sidebar"
                className="h-8 w-8 p-0"
              >
                <PanelLeftOpen className="h-4 w-4 text-slate-600" />
              </Button>

              {session.status === "IN_PROGRESS" ? (
                <div className="flex flex-row items-center gap-1.5 lg:flex-col lg:border-y lg:border-slate-200 lg:py-2">
                  {session.stageInfo.canAdvanceStage ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isStreaming || isFinishing}
                      onClick={() => handleQuickAction("next_stage")}
                      title="Next Stage"
                      aria-label="Next Stage"
                      className="h-8 w-8 p-0"
                    >
                      <FastForward className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    disabled={isStreaming || isFinishing || candidateTurnsCount < 1}
                    onClick={handleFinishInterview}
                    title={
                      candidateTurnsCount < 1
                        ? "Submit at least 1 answer before finishing"
                        : "Finish & Score"
                    }
                    aria-label="Finish & Score"
                    className="h-8 w-8 p-0"
                  >
                    <Flag className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={isStreaming || isAborting}
                    onClick={handleAbortSession}
                    title="End"
                    aria-label="End"
                    className="h-8 w-8 p-0"
                  >
                    <XCircle className="h-3.5 w-3.5 text-slate-500" />
                  </Button>
                </div>
              ) : isScorecardPhase ? (
                <div className="flex flex-row items-center gap-1.5 lg:flex-col lg:border-y lg:border-slate-200 lg:py-2">
                  {nextRound ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setNextRoundModal(nextRound)}
                      title="Next Round"
                      aria-label="Next Round"
                      className="h-8 w-8 p-0"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setNextRoundModal(session.roundType)}
                    title="Retry Round"
                    aria-label="Retry Round"
                    className="h-8 w-8 p-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : null}

              <div className="ml-auto flex flex-row items-center gap-1.5 lg:ml-0 lg:flex-col">
                {blueprints.map((stage) => {
                  const isCompletedStage =
                    session.status === "COMPLETED" ||
                    stage.stageOrder < session.currentStage;
                  const isCurrent =
                    session.status !== "COMPLETED" &&
                    stage.stageOrder === session.currentStage;
                  const stageTitle =
                    session.language === "VI" ? stage.titleVi : stage.titleEn;

                  return (
                    <div
                      key={stage.key}
                      title={`Stage ${stage.stageOrder}: ${stageTitle}`}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg border text-xs font-semibold transition-colors ${
                        isCompletedStage
                          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                          : isCurrent
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-slate-50 text-slate-500"
                      }`}
                    >
                      {stage.stageOrder}
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : (
            <Card className="flex flex-col">
              <CardHeader className="space-y-3 pb-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="text-lg leading-snug">
                      {session.jobTitle} — {session.companyName}
                    </CardTitle>
                    <p className="mt-1 text-xs text-slate-600">{roundLabel}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setSidebarCollapsed(true)}
                    title="Collapse sidebar"
                    aria-label="Collapse sidebar"
                    className="h-7 w-7 shrink-0 p-0 text-slate-500 hover:text-slate-900"
                  >
                    <PanelLeftClose className="h-4 w-4" />
                  </Button>
                </div>

              {session.status === "IN_PROGRESS" ? (
                <div className="flex flex-wrap items-center gap-2 border-y border-slate-200 py-3">
                  {session.stageInfo.canAdvanceStage ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isStreaming || isFinishing}
                      onClick={() => handleQuickAction("next_stage")}
                    >
                      <FastForward className="h-3.5 w-3.5" />
                      Next Stage
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    size="sm"
                    disabled={isStreaming || isFinishing || candidateTurnsCount < 1}
                    onClick={handleFinishInterview}
                    title={
                      candidateTurnsCount < 1
                        ? "Submit at least 1 answer before finishing"
                        : undefined
                    }
                  >
                    <Flag className="h-3.5 w-3.5" />
                    {isFinishing ? "Submitting..." : "Finish & Score"}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={isStreaming || isAborting}
                    onClick={handleAbortSession}
                  >
                    <XCircle className="h-3.5 w-3.5 text-slate-500" />
                    End
                  </Button>
                </div>
              ) : isScorecardPhase ? (
                <div className="flex flex-wrap items-center gap-2 border-y border-slate-200 py-3">
                  {nextRound ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setNextRoundModal(nextRound)}
                    >
                      Next Round
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setNextRoundModal(session.roundType)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Retry Round
                  </Button>
                </div>
              ) : null}
            </CardHeader>

            <CardContent className="pt-0">
              <div className="space-y-2">
                {blueprints.map((stage) => {
                  const isCompletedStage =
                    session.status === "COMPLETED" ||
                    stage.stageOrder < session.currentStage;
                  const isCurrent =
                    session.status !== "COMPLETED" &&
                    stage.stageOrder === session.currentStage;

                  return (
                    <div
                      key={stage.key}
                      className={`rounded-lg border px-3 py-2 text-xs transition-colors ${
                        isCompletedStage
                          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                          : isCurrent
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-slate-50 text-slate-500"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span>Stage {stage.stageOrder}</span>
                        {isCurrent && session.status === "IN_PROGRESS" ? (
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-normal tabular-nums opacity-80">
                              M {session.stageInfo.mainQuestionsAsked}/
                              {session.stageInfo.maxMainQuestions} · F{" "}
                              {session.stageInfo.followUpsAsked}/
                              {session.stageInfo.maxFollowUps}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setIsEditingStageLimits((prev) => {
                                  if (!prev) {
                                    setStageMainDraft(
                                      String(session.stageInfo.maxMainQuestions)
                                    );
                                    setStageFollowDraft(
                                      String(session.stageInfo.maxFollowUps)
                                    );
                                  }
                                  return !prev;
                                });
                              }}
                              aria-label="Adjust stage question limits"
                              aria-expanded={isEditingStageLimits}
                              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-white/75 transition-colors hover:bg-white/15 hover:text-white"
                            >
                              <SlidersHorizontal className="h-3 w-3" />
                            </button>
                          </div>
                        ) : null}
                      </div>
                      <p className="mt-0.5 leading-snug">
                        {session.language === "VI" ? stage.titleVi : stage.titleEn}
                      </p>
                      {isCurrent &&
                      session.status === "IN_PROGRESS" &&
                      isEditingStageLimits ? (
                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/15 pt-2">
                          <label className="flex items-center gap-1.5">
                            <span className="text-[10px] text-white/70">Main</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={1}
                              aria-label="Current stage main questions"
                              value={stageMainDraft}
                              onChange={(event) => {
                                if (/^\d{0,1}$/.test(event.target.value)) {
                                  setStageMainDraft(event.target.value);
                                }
                              }}
                              onBlur={() => void handleSaveCurrentStageLimits()}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                  event.preventDefault();
                                  void handleSaveCurrentStageLimits();
                                }
                              }}
                              disabled={isStreaming || isUpdatingStageLimits}
                              className="h-6 w-9 rounded border border-white/25 bg-white/10 text-center text-xs font-semibold tabular-nums text-white focus:border-white/60 focus:outline-none disabled:opacity-50"
                            />
                          </label>
                          <label className="flex items-center gap-1.5">
                            <span className="text-[10px] text-white/70">Follow</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={1}
                              aria-label="Current stage follow-up questions"
                              value={stageFollowDraft}
                              onChange={(event) => {
                                if (/^\d{0,1}$/.test(event.target.value)) {
                                  setStageFollowDraft(event.target.value);
                                }
                              }}
                              onBlur={() => void handleSaveCurrentStageLimits()}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                  event.preventDefault();
                                  void handleSaveCurrentStageLimits();
                                }
                              }}
                              disabled={isStreaming || isUpdatingStageLimits}
                              className="h-6 w-9 rounded border border-white/25 bg-white/10 text-center text-xs font-semibold tabular-nums text-white focus:border-white/60 focus:outline-none disabled:opacity-50"
                            />
                          </label>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
          )}
        </aside>

        <section className="flex flex-1 flex-col lg:min-h-0 lg:overflow-hidden">
          {isScorecardPhase ? (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
              <InterviewScorecardView
                session={session}
                onSessionUpdated={setSession}
                onPracticeRound={(roundType) => setNextRoundModal(roundType)}
              />

              <div className="rounded-xl border border-slate-200 bg-white">
                <button
                  type="button"
                  onClick={() => setShowTranscriptInScorecard((prev) => !prev)}
                  className="flex w-full items-center justify-between px-6 py-3.5 text-left text-sm font-semibold text-slate-900 hover:bg-slate-50"
                >
                  <span>Full Interview Transcript ({session.messages.length} turns)</span>
                  <span className="flex h-8 w-8 items-center justify-center text-slate-500">
                    {showTranscriptInScorecard ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </span>
                </button>
                {showTranscriptInScorecard ? (
                  <div className="space-y-3 border-t border-slate-200 p-5">
                    {session.messages.map((msg) => (
                      <TranscriptMessageCard
                        key={msg.id}
                        message={msg}
                        activeMode={activeHintTab[msg.id] ?? null}
                        hintLoading={hintLoadingId === msg.id}
                        allowFetchHint={false}
                        isLatestFeedback={msg.id === latestCandidateMessageId}
                        onToggleHint={handleToggleHint}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <Card className="flex min-h-[420px] flex-1 flex-col overflow-hidden lg:h-full lg:min-h-0">
              <div
                ref={chatScrollRef}
                className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5"
              >
                {session.messages.map((msg) => (
                  <TranscriptMessageCard
                    key={msg.id}
                    message={msg}
                    activeMode={activeHintTab[msg.id] ?? null}
                    hintLoading={hintLoadingId === msg.id}
                    allowFetchHint={session.status === "IN_PROGRESS"}
                    isLatestFeedback={msg.id === latestCandidateMessageId}
                    onToggleHint={handleToggleHint}
                  />
                ))}

                {pendingCandidateText ? (
                  <div className="ml-6 rounded-xl border border-slate-300 bg-white p-4">
                    <div className="mb-1.5 flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        Candidate
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        Stage {session.currentStage} · Sending
                      </Badge>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                      {pendingCandidateText}
                    </p>
                    {pendingTurnFeedback ? (
                      <TurnFeedbackCard feedback={pendingTurnFeedback} defaultExpanded />
                    ) : null}
                  </div>
                ) : null}

                {isStreaming ? (
                  <div className="mr-6 rounded-xl border border-blue-200 bg-blue-50/70 p-4">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-blue-900">
                        Interviewer (Streaming...)
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={stopStreaming}
                        className="h-7 px-2.5 text-xs"
                      >
                        <Square className="h-3 w-3" />
                        Stop Response
                      </Button>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-900">
                      {streamingText || "Preparing next question..."}
                    </p>
                  </div>
                ) : null}

                <div ref={chatEndRef} />
              </div>

              {effectiveReadyToFinish && session.status === "IN_PROGRESS" ? (
                <div className="shrink-0 border-t border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span>
                      All interview stages are complete. Submit to generate your detailed Scorecard.
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleFinishInterview}
                      disabled={isFinishing}
                    >
                      <Flag className="h-3.5 w-3.5" />
                      {isFinishing ? "Submitting..." : "Finish & Score Now"}
                    </Button>
                  </div>
                </div>
              ) : null}

              {session.status === "IN_PROGRESS" ? (
                <form
                  onSubmit={handleSubmitAnswer}
                  className="shrink-0 space-y-1.5 border-t border-slate-200 bg-white px-3 py-2.5"
                >
                  <VoiceComposerStatus
                    isTranscribing={voice.isTranscribing}
                    canRetry={voice.canRetry}
                    language={session.language}
                    onRetry={() => voice.retry(answerDraft)}
                    onDiscardRetry={voice.discardRetry}
                  />

                  <div
                    className={`rounded-2xl border px-3 pb-2 pt-2 transition-colors ${
                      voice.isListening
                        ? "border-blue-300 bg-white ring-2 ring-blue-100"
                        : "border-slate-200 bg-slate-50/70 focus-within:border-blue-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100"
                    }`}
                  >
                    {voice.isListening ? (
                      <div className="py-1">
                        <VoiceWaveformBar
                          analyserNode={voice.analyserNode}
                          elapsedMs={voice.elapsedMs}
                          language={session.language}
                        />
                      </div>
                    ) : (
                      <div className="relative flex items-start gap-1">
                        <Textarea
                          ref={composerTextareaRef}
                          rows={1}
                          value={answerDraft}
                          onChange={(event) => setAnswerDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (voice.isTranscribing) return;
                            if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                              event.preventDefault();
                              void handleSubmitAnswer();
                            }
                          }}
                          readOnly={voice.isTranscribing}
                          disabled={isStreaming || effectiveReadyToFinish}
                          placeholder="Type your answer or click Mic · Ctrl+Enter to send"
                          style={
                            isComposerExpanded
                              ? { height: "48vh", maxHeight: "55vh" }
                              : { minHeight: `${COMPOSER_MIN_HEIGHT}px` }
                          }
                          className="min-h-0 w-full resize-none overflow-y-auto border-0 bg-transparent py-1.5 pl-1 pr-9 text-sm leading-5 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                        />
                        <button
                          type="button"
                          onClick={() => setIsComposerExpanded((prev) => !prev)}
                          disabled={isStreaming || effectiveReadyToFinish}
                          aria-label={
                            isComposerExpanded
                              ? "Collapse answer editor"
                              : "Expand answer editor"
                          }
                          title={
                            isComposerExpanded
                              ? "Collapse editor"
                              : "Expand editor"
                          }
                          className="absolute right-0 top-0.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {isComposerExpanded ? (
                            <Minimize2 className="h-3.5 w-3.5" />
                          ) : (
                            <Maximize2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    )}

                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={
                          isStreaming ||
                          effectiveReadyToFinish ||
                          voice.isListening ||
                          voice.isTranscribing
                        }
                        onClick={() => handleQuickAction("skip")}
                        title="Skip Question"
                        aria-label="Skip Question"
                        className="h-8 shrink-0 rounded-full px-2.5 text-xs font-medium text-slate-600"
                      >
                        Skip
                      </Button>

                      <div className="flex items-center gap-1.5">
                        {!effectiveReadyToFinish ? (() => {
                          const mainExhausted =
                            session.stageInfo.mainQuestionsAsked >=
                            session.stageInfo.maxMainQuestions;
                          const followUpExhausted =
                            session.stageInfo.followUpsAsked >=
                            session.stageInfo.maxFollowUps;
                          const currentLabel =
                            preferredNextTurnKind === "AUTO"
                              ? "Auto"
                              : preferredNextTurnKind === "MAIN"
                                ? "Main"
                                : "Follow-up";
                          const options: ReadonlyArray<{
                            mode: "AUTO" | "MAIN" | "FOLLOW_UP";
                            title: string;
                            description: string;
                            disabled: boolean;
                          }> = [
                            {
                              mode: "AUTO",
                              title: "Auto",
                              description: "Adapts to stage defaults",
                              disabled: false
                            },
                            {
                              mode: "MAIN",
                              title: "Main",
                              description: mainExhausted
                                ? "Main quota reached"
                                : "Ask a new main question",
                              disabled: mainExhausted
                            },
                            {
                              mode: "FOLLOW_UP",
                              title: "Follow-up",
                              description: followUpExhausted
                                ? "Follow-up quota reached"
                                : "Probe deeper on your answer",
                              disabled: followUpExhausted
                            }
                          ];
                          return (
                            <div ref={nextKindMenuRef} className="relative">
                              <button
                                type="button"
                                aria-label="Next question type"
                                aria-haspopup="menu"
                                aria-expanded={nextKindMenuOpen}
                                disabled={isStreaming}
                                onClick={() => setNextKindMenuOpen((prev) => !prev)}
                                className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                                  preferredNextTurnKind !== "AUTO"
                                    ? "bg-slate-900 text-white hover:bg-slate-800"
                                    : "text-slate-700 hover:bg-slate-200/70"
                                }`}
                              >
                                <span>{currentLabel}</span>
                                {nextKindMenuOpen ? (
                                  <ChevronUp className="h-3.5 w-3.5 opacity-80" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5 opacity-80" />
                                )}
                              </button>
                              {nextKindMenuOpen ? (
                                <div
                                  role="menu"
                                  aria-label="Next question options"
                                  className="absolute bottom-full right-0 z-30 mb-2 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
                                >
                                  {options.map((opt) => {
                                    const isSelected = preferredNextTurnKind === opt.mode;
                                    return (
                                      <button
                                        key={opt.mode}
                                        type="button"
                                        role="menuitemradio"
                                        aria-checked={isSelected}
                                        disabled={opt.disabled}
                                        onClick={() => {
                                          setPreferredNextTurnKind(opt.mode);
                                          setNextKindMenuOpen(false);
                                        }}
                                        className={`flex w-full cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                                          isSelected
                                            ? "bg-slate-100 text-slate-900"
                                            : "text-slate-700 hover:bg-slate-50"
                                        }`}
                                      >
                                        <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                                          {isSelected ? (
                                            <Check className="h-3.5 w-3.5 text-slate-900" />
                                          ) : null}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                          <span className="block text-xs font-semibold text-slate-900">
                                            {opt.title}
                                          </span>
                                          <span className="block text-[11px] text-slate-500">
                                            {opt.description}
                                          </span>
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : null}
                            </div>
                          );
                        })() : null}

                        <Button
                          type="button"
                          variant={voice.isListening ? "destructive" : "outline"}
                          size="sm"
                          disabled={
                            isStreaming ||
                            effectiveReadyToFinish ||
                            !voice.isSupported ||
                            voice.isTranscribing
                          }
                          onClick={() => voice.toggle(answerDraft)}
                          aria-label={
                            voice.isListening
                              ? "Stop recording and transcribe"
                              : "Start voice input"
                          }
                          title={
                            voice.isSupported
                              ? voice.isListening
                                ? "Stop recording and transcribe"
                                : "Record voice answer (up to 5 minutes)"
                              : "Microphone recording is not supported in this browser"
                          }
                          className="h-8 shrink-0 rounded-full px-3 text-xs font-medium"
                        >
                          {voice.isTranscribing
                            ? "..."
                            : voice.isListening
                              ? "Stop"
                              : "Mic"}
                        </Button>

                        <Button
                          type="submit"
                          size="sm"
                          disabled={
                            isStreaming ||
                            effectiveReadyToFinish ||
                            voice.isListening ||
                            voice.isTranscribing
                          }
                          className="h-8 shrink-0 rounded-full px-3.5 text-xs font-medium"
                        >
                          {isStreaming ? "Streaming..." : "Send"}
                        </Button>
                      </div>
                    </div>
                  </div>
                </form>
              ) : (
                <div className="shrink-0 border-t border-slate-200 p-4">
                  <Alert>
                    This interview session has been marked as{" "}
                    <strong>{formatInterviewStatusLabel(session.status)}</strong>.
                  </Alert>
                </div>
              )}
            </Card>
          )}
        </section>
      </div>

      <StartInterviewModal
        isOpen={nextRoundModal !== null}
        onClose={() => setNextRoundModal(null)}
        jobApplicationId={session.jobApplicationId}
        companyName={session.companyName}
        jobTitle={session.jobTitle}
        roundType={nextRoundModal ?? session.roundType}
        defaultLanguage={session.language}
      />
    </div>
  );
}

interface TranscriptMessageCardProps {
  message: InterviewMessageDto;
  activeMode: HintViewMode | null;
  hintLoading: boolean;
  allowFetchHint: boolean;
  isLatestFeedback?: boolean;
  onToggleHint: (message: InterviewMessageDto, mode: HintViewMode) => void;
}

function TurnFeedbackCard({
  feedback,
  defaultExpanded = false
}: {
  feedback: InterviewTurnFeedback;
  defaultExpanded?: boolean;
}) {
  const needsStudy = feedback.scoreOutOf10 < 7;
  const [expanded, setExpanded] = React.useState(defaultExpanded || needsStudy);
  const scoreBadgeClass =
    feedback.scoreOutOf10 >= 8
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : feedback.scoreOutOf10 >= 6
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-red-200 bg-red-50 text-red-800";

  return (
    <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50/40 text-xs text-slate-800">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-indigo-50/80"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className={`font-semibold ${scoreBadgeClass}`}>
            Step A · {feedback.scoreOutOf10}/10
          </Badge>
          <span className="font-semibold text-indigo-950">
            Instant Coach Feedback (Step A + Step B)
          </span>
          {needsStudy ? (
            <Badge
              variant="outline"
              className="border-amber-300 bg-amber-100/80 text-[10px] font-semibold text-amber-900"
            >
              Study Optimal Answer
            </Badge>
          ) : null}
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-indigo-700" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-indigo-700" />
        )}
      </button>

      {expanded ? (
        <div className="space-y-3 border-t border-indigo-200/80 px-3 py-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="mb-1 font-semibold text-emerald-900">Step A — Strengths</p>
              <ul className="list-disc space-y-1 pl-4 text-slate-700">
                {feedback.strengths.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="mb-1 font-semibold text-amber-900">
                Step A — Blind Spots / Pushback Risks
              </p>
              <ul className="list-disc space-y-1 pl-4 text-slate-700">
                {feedback.blindSpots.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          </div>

          <div
            className={`rounded-md border p-2.5 ${
              needsStudy
                ? "border-amber-300 border-l-4 border-l-amber-500 bg-amber-50/70"
                : "border-indigo-200 bg-white"
            }`}
          >
            <p className="mb-1 font-semibold text-indigo-950">
              Step B — Optimal Sample Answer
            </p>
            <p className="whitespace-pre-wrap leading-relaxed text-slate-800">
              {feedback.optimalAnswer}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const TranscriptMessageCard = React.memo(function TranscriptMessageCard({
  message,
  activeMode,
  hintLoading,
  allowFetchHint,
  isLatestFeedback = false,
  onToggleHint
}: TranscriptMessageCardProps) {
  const isInterviewer = message.role === "INTERVIEWER";
  const showHintControls =
    isInterviewer &&
    message.turnKind !== "TRANSITION" &&
    (allowFetchHint || message.hint !== null);

  return (
    <div
      className={`rounded-xl border p-4 ${
        isInterviewer
          ? "mr-6 border-slate-200 bg-slate-50"
          : "ml-6 border-slate-300 bg-white"
      }`}
    >
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-900">
            {isInterviewer ? "Interviewer" : "Candidate"}
          </span>
          <Badge variant="outline" className="text-[10px]">
            Stage {message.stageOrder} · {message.turnKind}
          </Badge>
          {message.hintUsed ? (
            <Badge
              variant="secondary"
              className="border-amber-200 bg-amber-50 text-[10px] text-amber-800"
            >
              Hint used
            </Badge>
          ) : null}
        </div>
      </div>

      <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
        {message.content}
      </p>

      {!isInterviewer && message.feedback ? (
        <TurnFeedbackCard feedback={message.feedback} defaultExpanded={isLatestFeedback} />
      ) : null}

      {showHintControls ? (
        <div className="mt-3 space-y-2.5 border-t border-slate-200/80 pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={activeMode ? "default" : "outline"}
              disabled={hintLoading}
              onClick={() => onToggleHint(message, activeMode ?? "outline")}
              className="h-7 px-2.5 text-xs"
            >
              <Lightbulb className="h-3.5 w-3.5" />
              {hintLoading && !message.hint
                ? "Loading..."
                : activeMode
                  ? "Hide Hint"
                  : "AI Hint"}
            </Button>
          </div>

          {activeMode && message.hint ? (
            <div
              data-hint-panel-id={message.id}
              className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-slate-800"
            >
              <div className="mb-2.5 flex items-center gap-1.5 border-b border-amber-200/80 pb-2">
                <button
                  type="button"
                  onClick={() => onToggleHint(message, "outline")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                    activeMode === "outline"
                      ? "bg-amber-900 text-white"
                      : "text-amber-950 hover:bg-amber-100"
                  }`}
                >
                  <Lightbulb className="h-3 w-3" />
                  Outline
                </button>
                <button
                  type="button"
                  onClick={() => onToggleHint(message, "sample")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                    activeMode === "sample"
                      ? "bg-amber-900 text-white"
                      : "text-amber-950 hover:bg-amber-100"
                  }`}
                >
                  <BookOpen className="h-3 w-3" />
                  Sample Answer
                </button>
              </div>

              {activeMode === "outline" ? (
                <div className="space-y-2">
                  <p className="font-semibold text-amber-950">Suggested Outline</p>
                  <ul className="list-disc space-y-1 pl-4">
                    {message.hint.outline.map((point, idx) => (
                      <li key={idx}>{point}</li>
                    ))}
                  </ul>
                  {message.hint.keyEvidenceFromCv.length > 0 ? (
                    <div className="pt-1">
                      <p className="font-semibold text-amber-950">Evidence from CV:</p>
                      <ul className="list-disc space-y-0.5 pl-4 text-slate-700">
                        {message.hint.keyEvidenceFromCv.map((ev, idx) => (
                          <li key={idx}>{ev}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <p className="font-semibold text-amber-950">CV-Grounded Sample Answer</p>
                  <p className="whitespace-pre-wrap leading-relaxed text-slate-800">
                    {message.hint.sampleAnswer}
                  </p>
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});
