"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FastForward,
  Flag,
  Lightbulb,
  Mic,
  MicOff,
  Send,
  SkipForward,
  Square,
  XCircle
} from "lucide-react";
import {
  INTERVIEW_ROUND_LABELS,
  ROUND_STAGE_BLUEPRINTS,
  type InterviewMessageDto,
  type InterviewRoundType,
  type InterviewSessionDetailDto,
  type InterviewSessionStatus,
  type SalaryContext
} from "@career-os/shared";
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

interface InterviewRoomWorkspaceProps {
  initialSession: InterviewSessionDetailDto;
}

type HintViewMode = "outline" | "sample";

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
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [readyToFinish, setReadyToFinish] = React.useState(false);
  const [isFinishing, setIsFinishing] = React.useState(false);
  const [isAborting, setIsAborting] = React.useState(false);
  const [hintLoadingId, setHintLoadingId] = React.useState<string | null>(null);
  const [activeHintTab, setActiveHintTab] = React.useState<Record<string, HintViewMode | null>>(
    {}
  );
  const [showTranscriptInScorecard, setShowTranscriptInScorecard] = React.useState(false);
  const [nextRoundModal, setNextRoundModal] = React.useState<InterviewRoundType | null>(null);

  const chatEndRef = React.useRef<HTMLDivElement | null>(null);
  const { isStreaming, streamingText, streamError, sendTurn, stopStreaming } =
    useInterviewStream(session.id);
  const voice = useVoiceInput(session.language, setAnswerDraft);

  const messageCount = session.messages.length;
  React.useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messageCount, streamingText]);

  const blueprints = ROUND_STAGE_BLUEPRINTS[session.roundType];
  const roundLabel =
    session.language === "VI"
      ? INTERVIEW_ROUND_LABELS[session.roundType].vi
      : INTERVIEW_ROUND_LABELS[session.roundType].en;
  const candidateTurnsCount = session.messages.filter(
    (msg) => msg.role === "CANDIDATE"
  ).length;
  const isFinalWrapUp = session.messages.some(
    (msg) =>
      msg.role === "INTERVIEWER" &&
      msg.stageOrder === session.totalStages &&
      msg.turnKind === "TRANSITION"
  );
  const effectiveReadyToFinish = readyToFinish || isFinalWrapUp;

  async function handleSubmitAnswer(event?: React.FormEvent) {
    event?.preventDefault();
    if (isStreaming || session.status !== "IN_PROGRESS") return;

    if (voice.isListening) {
      voice.stop();
    }

    const trimmed = answerDraft.trim();
    if (!trimmed) {
      setActionError(
        "Please write or speak your answer before sending, or click Skip Question."
      );
      return;
    }

    setActionError(null);
    const savedDraft = trimmed;
    setAnswerDraft("");

    const ok = await sendTurn(
      { action: "answer", content: savedDraft },
      {
        onDone: (updatedSession, shouldFinish) => {
          setSession(updatedSession);
          setReadyToFinish(shouldFinish);
        },
        onError: (message) => {
          setActionError(message);
          setAnswerDraft(savedDraft);
        }
      }
    );

    if (!ok) {
      setAnswerDraft((current) => current || savedDraft);
    }
  }

  async function handleQuickAction(action: "skip" | "next_stage") {
    if (isStreaming || session.status !== "IN_PROGRESS") return;
    if (voice.isListening) {
      voice.stop();
    }
    setActionError(null);

    await sendTurn(
      { action },
      {
        onDone: (updatedSession, shouldFinish) => {
          setSession(updatedSession);
          setReadyToFinish(shouldFinish);
        },
        onError: (message) => {
          setActionError(message);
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
      return;
    }

    if (hintLoadingId) return;
    setHintLoadingId(message.id);
    setActionError(null);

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
        setActionError(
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
    } catch {
      setActionError("Network error while requesting interview hint.");
    } finally {
      setHintLoadingId(null);
    }
  }

  async function handleFinishInterview() {
    if (isFinishing || isStreaming) return;
    if (voice.isListening) {
      voice.stop();
    }
    setIsFinishing(true);
    setActionError(null);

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
        setActionError(
          json?.error?.message ?? `Failed to finish interview (${response.status}).`
        );
        return;
      }

      setSession(json.session);
    } catch {
      setActionError("Network error while finishing interview.");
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
    setActionError(null);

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
        setActionError(json?.error?.message ?? "Failed to abort session.");
        return;
      }
      setSession(json.session);
    } catch {
      setActionError("Network error while aborting session.");
    } finally {
      setIsAborting(false);
    }
  }

  const isScorecardPhase =
    session.status === "SCORING" ||
    session.status === "COMPLETED" ||
    session.status === "FAILED";

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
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
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)] xl:grid-cols-[380px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col lg:overflow-y-auto">
          <Card className="flex flex-col">
            <CardHeader className="space-y-3 pb-4">
              <div>
                <CardTitle className="text-lg leading-snug">
                  {session.jobTitle} — {session.companyName}
                </CardTitle>
                <p className="mt-1 text-xs text-slate-600">{roundLabel}</p>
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
                          <span className="text-[10px] font-normal opacity-80">
                            M {session.stageInfo.mainQuestionsAsked}/
                            {session.stageInfo.maxMainQuestions} · F{" "}
                            {session.stageInfo.followUpsAsked}/
                            {session.stageInfo.maxFollowUps}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 leading-snug">
                        {session.language === "VI" ? stage.titleVi : stage.titleEn}
                      </p>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </aside>

        <section className="flex min-h-0 flex-col overflow-hidden">
          {actionError || streamError ? (
            <Alert variant="destructive" className="mb-3 shrink-0">
              {actionError ?? streamError}
            </Alert>
          ) : null}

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
                  className="flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-semibold text-slate-900 hover:bg-slate-50"
                >
                  <span>Full Interview Transcript ({session.messages.length} turns)</span>
                  {showTranscriptInScorecard ? (
                    <ChevronUp className="h-4 w-4 text-slate-500" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-slate-500" />
                  )}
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
                        onToggleHint={handleToggleHint}
                      />
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <Card className="flex h-full min-h-0 flex-col overflow-hidden">
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
                {session.messages.map((msg) => (
                  <TranscriptMessageCard
                    key={msg.id}
                    message={msg}
                    activeMode={activeHintTab[msg.id] ?? null}
                    hintLoading={hintLoadingId === msg.id}
                    allowFetchHint={session.status === "IN_PROGRESS"}
                    onToggleHint={handleToggleHint}
                  />
                ))}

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
                  className="shrink-0 space-y-2.5 border-t border-slate-200 bg-white p-4"
                >
                  {voice.error ? (
                    <p className="text-xs text-red-600">{voice.error}</p>
                  ) : voice.isListening ? (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-blue-700">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
                      Listening — dictating directly into answer box (click Mic again to stop and edit)...
                    </p>
                  ) : null}

                  <Textarea
                    value={answerDraft}
                    onChange={(event) => setAnswerDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (voice.isListening) return;
                      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                        event.preventDefault();
                        void handleSubmitAnswer();
                      }
                    }}
                    readOnly={voice.isListening}
                    disabled={isStreaming || effectiveReadyToFinish}
                    placeholder={
                      session.language === "VI"
                        ? "Nhập câu trả lời của bạn hoặc bấm Mic để nói trực tiếp vào ô · Ctrl+Enter để gửi"
                        : "Type your answer or click Mic to dictate directly · Ctrl+Enter to send"
                    }
                    className={`min-h-[88px] max-h-[140px] resize-none ${
                      voice.isListening ? "border-blue-400 bg-blue-50/30 ring-2 ring-blue-200" : ""
                    }`}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isStreaming || effectiveReadyToFinish}
                      onClick={() => handleQuickAction("skip")}
                    >
                      <SkipForward className="h-4 w-4" />
                      Skip Question
                    </Button>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant={voice.isListening ? "destructive" : "outline"}
                        size="sm"
                        disabled={
                          isStreaming || effectiveReadyToFinish || !voice.isSupported
                        }
                        onClick={() => voice.toggle(answerDraft)}
                        aria-label={voice.isListening ? "Stop voice input" : "Start voice input"}
                        title={
                          voice.isSupported
                            ? voice.isListening
                              ? "Stop microphone"
                              : "Dictate directly into answer box"
                            : "Web Speech API is not supported in this browser"
                        }
                      >
                        {voice.isListening ? (
                          <MicOff className="h-4 w-4" />
                        ) : (
                          <Mic className="h-4 w-4" />
                        )}
                        {voice.isListening ? "Stop" : "Mic"}
                      </Button>

                      <Button
                        type="submit"
                        disabled={isStreaming || effectiveReadyToFinish}
                      >
                        <Send className="h-4 w-4" />
                        {isStreaming ? "Streaming..." : "Send Answer"}
                      </Button>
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
  onToggleHint: (message: InterviewMessageDto, mode: HintViewMode) => void;
}

function TranscriptMessageCard({
  message,
  activeMode,
  hintLoading,
  allowFetchHint,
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

      {showHintControls ? (
        <div className="mt-3 space-y-2.5 border-t border-slate-200/80 pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={activeMode === "outline" ? "default" : "outline"}
              disabled={hintLoading}
              onClick={() => onToggleHint(message, "outline")}
              className="h-7 px-2.5 text-xs"
            >
              <Lightbulb className="h-3.5 w-3.5" />
              {hintLoading && !message.hint ? "Loading..." : "Outline Hint"}
            </Button>

            <Button
              type="button"
              size="sm"
              variant={activeMode === "sample" ? "default" : "outline"}
              disabled={hintLoading}
              onClick={() => onToggleHint(message, "sample")}
              className="h-7 px-2.5 text-xs"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Sample Answer
            </Button>
          </div>

          {activeMode && message.hint ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-slate-800">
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
}
