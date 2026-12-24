import type { Queue } from "bullmq";
import {
  ROUND_STAGE_BLUEPRINTS,
  type CreateInterviewInput,
  type InterviewMessageDto,
  type InterviewScoreStreamEvent,
  type InterviewSessionDetailDto,
  type InterviewSessionSummaryDto,
  type InterviewStreamEvent,
  type InterviewTurnFeedback,
  type RespondInterviewInput,
  type ScorecardStatus,
  type TranscribeInterviewResponse,
  type UpdateInterviewStageLimitsInput
} from "@career-os/shared";
import type { RedisService } from "../redis/redis.service";
import type { SpeechServicePort } from "../speech/speech.service";
import type { InterviewAiProvider, InterviewModelStatus } from "./interview-ai.provider";
import {
  getInterviewScoreChannel,
  INTERVIEW_SCORING_JOB_NAME,
  type InterviewScoringJobData
} from "./interview.constants";
import {
  InterviewServiceError,
  toSessionDetailDto,
  type InterviewDb
} from "./interview-db";
import type { PromptTranscriptTurn } from "./interview-prompts";
import { computeNextTurnDecision, hasReachedFinalWrapUp } from "./interview-state-machine";

export interface StreamTurnParams {
  userId: string;
  sessionId: string;
  input: RespondInterviewInput;
  signal: AbortSignal;
  onEvent: (event: InterviewStreamEvent) => void;
}

export interface SubscribeScoreParams {
  userId: string;
  sessionId: string;
  signal: AbortSignal;
  onEvent: (event: InterviewScoreStreamEvent) => void;
}

export interface InterviewService {
  getModelStatuses(): InterviewModelStatus[];
  createSession(
    userId: string,
    input: CreateInterviewInput,
    signal?: AbortSignal
  ): Promise<InterviewSessionDetailDto>;
  listSessions(
    userId: string,
    jobApplicationId?: string,
    jobApplicationIds?: readonly string[]
  ): Promise<InterviewSessionSummaryDto[]>;
  getSession(userId: string, sessionId: string): Promise<InterviewSessionDetailDto>;
  streamTurn(params: StreamTurnParams): Promise<{
    session: InterviewSessionDetailDto;
    latestMessage: InterviewMessageDto | null;
    readyToFinish: boolean;
  }>;
  requestHint(params: {
    userId: string;
    sessionId: string;
    messageId: string;
    signal?: AbortSignal;
  }): Promise<InterviewMessageDto>;
  transcribeAudio(params: {
    userId: string;
    sessionId: string;
    buffer: Buffer;
    mimeType: string;
    signal?: AbortSignal;
  }): Promise<TranscribeInterviewResponse>;
  finishSession(
    userId: string,
    sessionId: string,
    forceRescore?: boolean
  ): Promise<InterviewSessionDetailDto>;
  abortSession(userId: string, sessionId: string): Promise<InterviewSessionDetailDto>;
  updateStageLimits(
    userId: string,
    sessionId: string,
    input: UpdateInterviewStageLimitsInput
  ): Promise<InterviewSessionDetailDto>;
  subscribeScoreEvents(params: SubscribeScoreParams): Promise<void>;
}

function toTranscript(
  messages: ReadonlyArray<{
    role: "INTERVIEWER" | "CANDIDATE" | "SYSTEM";
    turnKind: "MAIN" | "FOLLOW_UP" | "HINT_REQUEST" | "TRANSITION";
    stageOrder: number;
    content: string;
  }>
): PromptTranscriptTurn[] {
  return messages.map((msg) => ({
    role: msg.role,
    turnKind: msg.turnKind,
    stageOrder: msg.stageOrder,
    content: msg.content
  }));
}

export function createInterviewService(deps: {
  db: InterviewDb;
  aiProvider: InterviewAiProvider;
  scoringQueue: Queue<InterviewScoringJobData>;
  redisService: RedisService;
  speechService?: SpeechServicePort;
}): InterviewService {
  const { db, aiProvider, scoringQueue, redisService, speechService } = deps;

  return {
    getModelStatuses() {
      return aiProvider.getModelStatuses();
    },
    async createSession(userId, input, signal) {
      const app = await db.findJobApplicationForUser(userId, input.jobApplicationId);
      if (!app) {
        throw new InterviewServiceError(
          "JOB_APPLICATION_NOT_FOUND",
          "Job application not found",
          404
        );
      }

      const language = input.language ?? app.language;
      const feedbackMode = input.feedbackMode ?? "END_OF_SESSION";
      const blueprints = ROUND_STAGE_BLUEPRINTS[input.roundType];
      const salaryContext = input.salaryContext ?? null;

      const openingContent = await aiProvider.generateOpeningQuestion(
        {
          companyName: app.companyName,
          jobTitle: app.jobTitle,
          industry: app.industry,
          roundType: input.roundType,
          language,
          stageOrder: 1,
          turnKind: "MAIN",
          cvText: app.cvTextSnapshot,
          jdText: app.jdText,
          salaryContext,
          transcript: []
        },
        signal
      );

      const normalizedStageLimits = (() => {
        if (!input.stageTurnLimits) return null;
        const entries = Object.entries(input.stageTurnLimits).filter(
          ([, value]) =>
            value.maxMainQuestions !== undefined || value.maxFollowUps !== undefined
        );
        return entries.length > 0 ? Object.fromEntries(entries) : null;
      })();

      const created = await db.createSessionWithOpeningMessage({
        userId,
        jobApplicationId: app.id,
        roundType: input.roundType,
        language,
        feedbackMode,
        totalStages: blueprints.length,
        stageTurnLimits: normalizedStageLimits,
        salaryContext,
        openingContent
      });

      return toSessionDetailDto(created);
    },

    async listSessions(userId, jobApplicationId, jobApplicationIds) {
      return db.listSessionsForUser(userId, jobApplicationId, jobApplicationIds);
    },

    async getSession(userId, sessionId) {
      const session = await db.findSessionForUser(userId, sessionId);
      if (!session) {
        throw new InterviewServiceError("INTERVIEW_NOT_FOUND", "Interview session not found", 404);
      }
      return toSessionDetailDto(session);
    },

    async updateStageLimits(userId, sessionId, input) {
      const updated = await db.updateStageTurnLimits({
        userId,
        sessionId,
        stageOrder: input.stageOrder,
        maxMainQuestions: input.maxMainQuestions,
        maxFollowUps: input.maxFollowUps
      });
      return toSessionDetailDto(updated);
    },

    async streamTurn({ userId, sessionId, input, signal, onEvent }) {
      const turnLockKey = `interview:turn-lock:${sessionId}`;
      const lockToken = await redisService.acquireLock(turnLockKey, 180);
      if (!lockToken) {
        throw new InterviewServiceError(
          "INTERVIEW_TURN_IN_PROGRESS",
          "Another turn is currently streaming for this interview session. Please wait.",
          409
        );
      }

      try {
        const session = await db.findSessionForUser(userId, sessionId);
        if (!session) {
          throw new InterviewServiceError("INTERVIEW_NOT_FOUND", "Interview session not found", 404);
        }
        if (session.status !== "IN_PROGRESS") {
          throw new InterviewServiceError(
            "INTERVIEW_NOT_IN_PROGRESS",
            `Cannot respond while session is ${session.status}`,
            409
          );
        }
        if (hasReachedFinalWrapUp(session.roundType, session.messages)) {
          throw new InterviewServiceError(
            "INTERVIEW_READY_TO_FINISH",
            "All interview stages are complete. Please call finish to generate your scorecard.",
            409
          );
        }

        const expectedLastSequenceNo =
          session.messages[session.messages.length - 1]?.sequenceNo ?? 0;

        const decision = computeNextTurnDecision({
          roundType: session.roundType,
          currentStage: session.currentStage,
          action: input.action,
          messages: session.messages,
          stageLimits: session.stageTurnLimits,
          preferredNextTurnKind: input.preferredNextTurnKind
        });

        const lastInterviewerTurn = [...session.messages]
          .reverse()
          .find((msg) => msg.role === "INTERVIEWER");

        let candidateTurn:
          | {
              role: "CANDIDATE";
              turnKind: "MAIN" | "FOLLOW_UP" | "HINT_REQUEST" | "TRANSITION";
              stageOrder: number;
              content: string;
              feedback?: InterviewTurnFeedback | null;
            }
          | undefined =
          input.action === "answer"
            ? {
                role: "CANDIDATE" as const,
                turnKind: lastInterviewerTurn?.turnKind ?? ("MAIN" as const),
                stageOrder: session.currentStage,
                content: input.content ?? ""
              }
            : input.action === "skip"
              ? {
                  role: "CANDIDATE" as const,
                  turnKind: "TRANSITION" as const,
                  stageOrder: session.currentStage,
                  content:
                    session.language === "VI"
                      ? "[Ứng viên bỏ qua câu hỏi này]"
                      : "[Candidate skipped this question]"
                }
              : undefined;

        onEvent({
          type: "meta",
          sessionId: session.id,
          stageOrder: decision.nextStageOrder,
          turnKind: decision.nextTurnKind,
          readyToFinish: decision.readyToFinish
        });

        let interviewerTurn:
          | {
              role: "INTERVIEWER";
              turnKind: "MAIN" | "FOLLOW_UP" | "HINT_REQUEST" | "TRANSITION";
              stageOrder: number;
              content: string;
            }
          | undefined;

        const shouldEvaluateTurn =
          session.feedbackMode === "AFTER_EACH_TURN" &&
          (input.action === "answer" || input.action === "skip") &&
          Boolean(candidateTurn);

        const feedbackPromise: Promise<InterviewTurnFeedback | null> = shouldEvaluateTurn
          ? aiProvider
              .evaluateTurnAnswer(
                {
                  companyName: session.companyName,
                  jobTitle: session.jobTitle,
                  industry: session.industry,
                  roundType: session.roundType,
                  language: session.language,
                  stageOrder: session.currentStage,
                  cvText: session.cvTextSnapshot,
                  jdText: session.jdText,
                  salaryContext: session.salaryContext,
                  transcript: toTranscript(session.messages),
                  targetQuestion: lastInterviewerTurn?.content ?? "",
                  candidateAnswer: candidateTurn?.content ?? ""
                },
                signal
              )
              .catch((error: unknown) => {
                if (signal.aborted || (error instanceof Error && error.name === "AbortError")) {
                  throw error;
                }
                return null;
              })
          : Promise.resolve(null);

        if (decision.shouldGenerateAiReply) {
          const promptTranscript = toTranscript(session.messages);
          if (candidateTurn) {
            promptTranscript.push(candidateTurn);
          }

          const [aiReply, turnFeedback] = await Promise.all([
            aiProvider.streamNextTurn(
              {
                companyName: session.companyName,
                jobTitle: session.jobTitle,
                industry: session.industry,
                roundType: session.roundType,
                language: session.language,
                stageOrder: decision.nextStageOrder,
                turnKind: decision.nextTurnKind,
                cvText: session.cvTextSnapshot,
                jdText: session.jdText,
                salaryContext: session.salaryContext,
                transcript: promptTranscript
              },
              (delta) => {
                onEvent({ type: "token", delta });
              },
              signal
            ),
            feedbackPromise
          ]);

          if (turnFeedback && candidateTurn) {
            candidateTurn = { ...candidateTurn, feedback: turnFeedback };
            onEvent({ type: "turn_feedback", feedback: turnFeedback });
          }

          interviewerTurn = {
            role: "INTERVIEWER",
            turnKind: decision.nextTurnKind,
            stageOrder: decision.nextStageOrder,
            content: aiReply
          };
        } else {
          const turnFeedback = await feedbackPromise;
          if (turnFeedback && candidateTurn) {
            candidateTurn = { ...candidateTurn, feedback: turnFeedback };
            onEvent({ type: "turn_feedback", feedback: turnFeedback });
          }

          if (decision.readyToFinish) {
            const wrapUp =
              session.language === "VI"
                ? "Chúng ta đã hoàn tất tất cả các chặng phỏng vấn. Bạn có thể bấm Hoàn tất phỏng vấn để hệ thống chấm điểm và xuất Scorecard chi tiết."
                : "We have completed all stages of this interview round. Click Finish Interview to generate your detailed Scorecard.";
            onEvent({ type: "token", delta: wrapUp });
            interviewerTurn = {
              role: "INTERVIEWER",
              turnKind: "TRANSITION",
              stageOrder: decision.nextStageOrder,
              content: wrapUp
            };
          }
        }

        if (signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }

        const updated = await db.appendTurnMessages({
          sessionId: session.id,
          userId,
          nextStageOrder: decision.nextStageOrder,
          expectedLastSequenceNo,
          candidateTurn,
          interviewerTurn
        });

        const detail = toSessionDetailDto(updated);
        const latestMessage = detail.messages[detail.messages.length - 1] ?? null;
        onEvent({
          type: "done",
          session: detail,
          latestMessage,
          readyToFinish: decision.readyToFinish
        });

        return {
          session: detail,
          latestMessage,
          readyToFinish: decision.readyToFinish
        };
      } finally {
        await redisService.releaseLock(turnLockKey, lockToken).catch(() => undefined);
      }
    },

    async requestHint({ userId, sessionId, messageId, signal }) {
      const session = await db.findSessionForUser(userId, sessionId);
      if (!session) {
        throw new InterviewServiceError("INTERVIEW_NOT_FOUND", "Interview session not found", 404);
      }

      const target = session.messages.find((msg) => msg.id === messageId);
      if (!target) {
        throw new InterviewServiceError(
          "INTERVIEW_MESSAGE_NOT_FOUND",
          "Interview message not found",
          404
        );
      }
      if (target.role !== "INTERVIEWER") {
        throw new InterviewServiceError(
          "INVALID_HINT_TARGET",
          "Hints can only be requested on interviewer questions",
          400
        );
      }

      if (target.hint) {
        return target;
      }
      if (session.status !== "IN_PROGRESS") {
        throw new InterviewServiceError(
          "INTERVIEW_NOT_IN_PROGRESS",
          `Cannot generate new hints while session is ${session.status}`,
          409
        );
      }

      const transcriptUpToTarget = session.messages.filter(
        (msg) => msg.sequenceNo <= target.sequenceNo
      );

      const hint = await aiProvider.generateHint(
        {
          companyName: session.companyName,
          jobTitle: session.jobTitle,
          industry: session.industry,
          roundType: session.roundType,
          language: session.language,
          stageOrder: target.stageOrder,
          cvText: session.cvTextSnapshot,
          jdText: session.jdText,
          salaryContext: session.salaryContext,
          transcript: toTranscript(transcriptUpToTarget),
          targetQuestion: target.content
        },
        signal
      );

      return db.cacheMessageHint({
        userId,
        sessionId,
        messageId,
        hint
      });
    },

    async transcribeAudio({ userId, sessionId, buffer, mimeType, signal }) {
      const session = await db.findSessionForUser(userId, sessionId);
      if (!session) {
        throw new InterviewServiceError("INTERVIEW_NOT_FOUND", "Interview session not found", 404);
      }
      if (session.status !== "IN_PROGRESS") {
        throw new InterviewServiceError(
          "INTERVIEW_NOT_ACTIVE",
          `Cannot transcribe audio while session is ${session.status}`,
          400
        );
      }

      if (speechService) {
        return speechService.transcribeAudio({
          buffer,
          mimeType,
          language: session.language,
          jobTitle: session.jobTitle,
          companyName: session.companyName,
          jdText: session.jdText,
          signal
        });
      }

      const rawTranscript = await aiProvider.transcribeAudio(
        {
          audioBase64: buffer.toString("base64"),
          mimeType,
          language: session.language,
          jobTitle: session.jobTitle,
          companyName: session.companyName,
          jdText: session.jdText
        },
        signal
      );

      const transcript = rawTranscript.replaceAll("\u0000", "").trim();
      return {
        transcript,
        provider: aiProvider.mode
      };
    },

    async finishSession(userId, sessionId, forceRescore = false) {
      const existing = await db.findSessionForUser(userId, sessionId);
      if (!existing) {
        throw new InterviewServiceError("INTERVIEW_NOT_FOUND", "Interview session not found", 404);
      }
      if (
        existing.status === "IN_PROGRESS" &&
        !existing.messages.some((msg) => msg.role === "CANDIDATE")
      ) {
        throw new InterviewServiceError(
          "INTERVIEW_NO_ANSWERS",
          "Submit at least one answer before finishing and scoring.",
          400
        );
      }

      const { session, alreadyQueued } = await db.markSessionScoring({
        userId,
        sessionId,
        forceRescore
      });

      if (session.status === "COMPLETED") {
        return toSessionDetailDto(session);
      }

      const baseJobId = `score_${session.id}`;
      try {
        const existingJob = await scoringQueue.getJob?.(baseJobId);
        const existingState = existingJob ? await existingJob.getState() : null;
        const jobInFlight =
          existingState === "waiting" ||
          existingState === "delayed" ||
          existingState === "active" ||
          existingState === "prioritized";

        if (alreadyQueued && jobInFlight) {
          return toSessionDetailDto(session);
        }

        if (existingState === "failed" || existingState === "completed") {
          await existingJob?.remove();
        }

        const jobId = jobInFlight ? `${baseJobId}_${Date.now()}` : baseJobId;

        await scoringQueue.add(
          INTERVIEW_SCORING_JOB_NAME,
          { sessionId: session.id, userId },
          {
            jobId,
            attempts: 1,
            removeOnComplete: 100,
            removeOnFail: 200
          }
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Failed to enqueue scoring job";
        await db.markScorecardFailed(session.id, message).catch(() => undefined);
        await redisService
          .getClient()
          .publish(
            getInterviewScoreChannel(session.id),
            JSON.stringify({
              type: "failed",
              sessionId: session.id,
              scorecardStatus: "FAILED",
              errorMessage: message
            } satisfies InterviewScoreStreamEvent)
          )
          .catch(() => undefined);
        throw error;
      }

      return toSessionDetailDto(session);
    },

    async abortSession(userId, sessionId) {
      const updated = await db.abortSessionForUser(userId, sessionId);
      return toSessionDetailDto(updated);
    },

    async subscribeScoreEvents({ userId, sessionId, signal, onEvent }) {
      const initial = await db.findSessionForUser(userId, sessionId);
      if (!initial) {
        throw new InterviewServiceError("INTERVIEW_NOT_FOUND", "Interview session not found", 404);
      }

      if (initial.scorecard?.status === "COMPLETED") {
        onEvent({
          type: "completed",
          sessionId,
          scorecardStatus: "COMPLETED",
          scorecard: initial.scorecard
        });
        return;
      }

      if (initial.scorecard?.status === "FAILED") {
        onEvent({
          type: "failed",
          sessionId,
          scorecardStatus: "FAILED",
          errorMessage: initial.scorecard.errorMessage
        });
        return;
      }

      if (initial.status !== "SCORING") {
        onEvent({
          type: "status",
          sessionId,
          scorecardStatus: initial.scorecard?.status ?? "PENDING"
        });
        return;
      }

      let currentStatus: ScorecardStatus = initial.scorecard?.status ?? "PENDING";
      onEvent({
        type: "status",
        sessionId,
        scorecardStatus: currentStatus
      });

      const subscriber = redisService.getClient().duplicate();
      const channel = getInterviewScoreChannel(sessionId);

      await new Promise<void>((resolve) => {
        let settled = false;
        let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

        const finish = () => {
          if (settled) {
            return;
          }
          settled = true;
          if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
          }
          signal.removeEventListener("abort", finish);
          if (subscriber.status !== "ready" && subscriber.status !== "connect") {
            subscriber.disconnect();
            resolve();
            return;
          }
          void subscriber
            .unsubscribe(channel)
            .catch(() => undefined)
            .finally(() => {
              void subscriber.quit().catch(() => {
                subscriber.disconnect();
              });
              resolve();
            });
        };

        subscriber.on("error", () => {
          finish();
        });

        if (signal.aborted) {
          finish();
          return;
        }

        signal.addEventListener("abort", finish, { once: true });

        subscriber.on("message", (_chan, rawMessage) => {
          if (settled) {
            return;
          }
          try {
            const parsed = JSON.parse(rawMessage) as InterviewScoreStreamEvent;
            if (parsed.scorecardStatus) {
              currentStatus = parsed.scorecardStatus;
            }
            onEvent(parsed);
            if (parsed.type === "completed" || parsed.type === "failed") {
              finish();
            }
          } catch {
            // Ignore malformed pubsub payload.
          }
        });

        const reconcileStoredScorecard = async (emitHeartbeatIfPending: boolean) => {
          const refreshed = await db.findSessionForUser(userId, sessionId).catch(() => null);
          if (settled) {
            return;
          }
          if (!refreshed) {
            finish();
            return;
          }
          if (refreshed.scorecard?.status === "COMPLETED") {
            currentStatus = "COMPLETED";
            onEvent({
              type: "completed",
              sessionId,
              scorecardStatus: "COMPLETED",
              scorecard: refreshed.scorecard
            });
            finish();
            return;
          }
          if (refreshed.scorecard?.status === "FAILED") {
            currentStatus = "FAILED";
            onEvent({
              type: "failed",
              sessionId,
              scorecardStatus: "FAILED",
              errorMessage: refreshed.scorecard.errorMessage
            });
            finish();
            return;
          }
          const latestStatus = refreshed.scorecard?.status;
          if (latestStatus && latestStatus !== currentStatus) {
            currentStatus = latestStatus;
            onEvent({
              type: "status",
              sessionId,
              scorecardStatus: currentStatus
            });
            return;
          }
          if (emitHeartbeatIfPending) {
            onEvent({
              type: "heartbeat",
              sessionId,
              scorecardStatus: currentStatus
            });
          }
        };

        heartbeatTimer = setInterval(() => {
          if (!settled) {
            void reconcileStoredScorecard(true);
          }
        }, 15_000);

        void subscriber
          .subscribe(channel)
          .then(async () => {
            await reconcileStoredScorecard(false);
          })
          .catch(() => {
            finish();
          });
      });
    }
  };
}
