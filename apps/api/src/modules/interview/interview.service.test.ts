import { describe, expect, it, vi } from "vitest";
import type { Queue } from "bullmq";
import type { InterviewHint, InterviewMessageDto, InterviewStreamEvent } from "@career-os/shared";
import type { RedisService } from "../redis/redis.service";
import { createMockInterviewAiProvider } from "./interview-ai.provider";
import { INTERVIEW_SCORING_JOB_NAME, type InterviewScoringJobData } from "./interview.constants";
import type { InterviewDb, InterviewSessionWithContext } from "./interview-db";
import { createInterviewService } from "./interview.service";

function makeSession(): InterviewSessionWithContext {
  const now = new Date("2026-12-15T10:00:00.000Z");
  return {
    id: "sess_1",
    userId: "user_1",
    jobApplicationId: "app_1",
    companyName: "Viettel IDC",
    jobTitle: "Frontend Engineer",
    industry: "SOFTWARE_ENGINEERING",
    jdText: "React TypeScript Next.js",
    cvTextSnapshot: "- Optimized 7,000-node tree validation from 10s to <1s",
    roundType: "SPECIALIST_TECHNICAL",
    language: "VI",
    feedbackMode: "END_OF_SESSION",
    status: "IN_PROGRESS",
    currentStage: 1,
    totalStages: 5,
    salaryContext: { currency: "VND", basis: "GROSS", expectedSalary: "45M" },
    startedAt: now,
    endedAt: null,
    updatedAt: now,
    messages: [
      {
        id: "msg_1",
        sessionId: "sess_1",
        role: "INTERVIEWER",
        turnKind: "MAIN",
        stageOrder: 1,
        content: "Please introduce yourself in 60-90 seconds.",
        hintUsed: false,
        hint: null,
        feedback: null,
        sequenceNo: 1,
        createdAt: now.toISOString()
      }
    ],
    scorecard: null
  };
}

function makeDeps() {
  const session = makeSession();
  const db = {
    findJobApplicationForUser: vi.fn().mockResolvedValue({
      id: "app_1",
      companyName: "Viettel IDC",
      jobTitle: "Frontend Engineer",
      industry: "SOFTWARE_ENGINEERING",
      language: "VI",
      jdText: "React TypeScript Next.js",
      cvTextSnapshot: "- Optimized 7,000-node tree validation from 10s to <1s"
    }),
    createSessionWithOpeningMessage: vi.fn().mockResolvedValue(session),
    listSessionsForUser: vi.fn().mockResolvedValue([]),
    findSessionForUser: vi.fn().mockResolvedValue(session),
    appendTurnMessages: vi.fn().mockImplementation(async (input) => ({
      ...session,
      currentStage: input.nextStageOrder,
      messages: [
        ...session.messages,
        ...(input.candidateTurn
          ? [
              {
                id: "msg_2",
                sessionId: "sess_1",
                ...input.candidateTurn,
                hintUsed: false,
                hint: null,
                feedback: input.candidateTurn.feedback ?? null,
                sequenceNo: 2,
                createdAt: new Date().toISOString()
              }
            ]
          : []),
        ...(input.interviewerTurn
          ? [
              {
                id: "msg_3",
                sessionId: "sess_1",
                ...input.interviewerTurn,
                hintUsed: false,
                hint: null,
                feedback: null,
                sequenceNo: 3,
                createdAt: new Date().toISOString()
              }
            ]
          : [])
      ]
    })),
    cacheMessageHint: vi.fn().mockImplementation(async ({ hint }) => ({
      ...session.messages[0],
      hintUsed: true,
      hint
    })),
    markSessionScoring: vi.fn().mockResolvedValue({
      session: {
        ...session,
        status: "SCORING",
        scorecard: {
          id: "sc_1",
          sessionId: "sess_1",
          status: "PENDING",
          overallScore: null,
          hireVerdict: null,
          payload: null,
          errorMessage: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
      },
      alreadyQueued: false
    }),
    abortSessionForUser: vi.fn().mockResolvedValue({ ...session, status: "ABORTED" }),
    updateStageTurnLimits: vi
      .fn()
      .mockImplementation(
        async ({ stageOrder, maxMainQuestions, maxFollowUps }) => ({
          ...session,
          stageTurnLimits: {
            ...(session.stageTurnLimits ?? {}),
            [String(stageOrder)]: { maxMainQuestions, maxFollowUps }
          }
        })
      )
  } as unknown as InterviewDb;

  const scoringQueue = {
    getJob: vi.fn().mockResolvedValue(null),
    add: vi.fn().mockResolvedValue({ id: "score_sess_1" })
  } as unknown as Queue<InterviewScoringJobData>;

  const acquireLock = vi.fn().mockResolvedValue("lock_token_1");
  const releaseLock = vi.fn().mockResolvedValue(undefined);
  const redisService = {
    acquireLock,
    releaseLock,
    getClient: () => ({ duplicate: vi.fn() })
  } as unknown as RedisService;

  const aiProvider = createMockInterviewAiProvider();

  return { db, aiProvider, scoringQueue, redisService, session, acquireLock, releaseLock };
}

describe("InterviewService", () => {
  it("streams tokens via SSE callbacks and persists candidate + interviewer turns atomically", async () => {
    const { db, aiProvider, scoringQueue, redisService } = makeDeps();
    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });

    const events: InterviewStreamEvent[] = [];
    const controller = new AbortController();

    const result = await service.streamTurn({
      userId: "user_1",
      sessionId: "sess_1",
      input: {
        action: "answer",
        content: "I am a Frontend Engineer with 2 years at Samsung R&D."
      },
      signal: controller.signal,
      onEvent: (event) => events.push(event)
    });

    expect(events[0]).toMatchObject({ type: "meta", turnKind: "FOLLOW_UP", stageOrder: 1 });
    expect(events.some((ev) => ev.type === "token")).toBe(true);
    expect(events[events.length - 1]?.type).toBe("done");
    expect(db.appendTurnMessages).toHaveBeenCalledTimes(1);
    expect(result.latestMessage?.role).toBe("INTERVIEWER");
    expect(result.latestMessage?.turnKind).toBe("FOLLOW_UP");
  });

  it("persists custom turn limits on createSession and honors preferredNextTurnKind in streamTurn", async () => {
    const { db, aiProvider, scoringQueue, redisService, session } = makeDeps();
    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });

    await service.createSession("user_1", {
      jobApplicationId: "app_1",
      roundType: "HR_SCREENING",
      stageTurnLimits: {
        "1": { maxMainQuestions: 4, maxFollowUps: 1 }
      }
    });

    expect(db.createSessionWithOpeningMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        stageTurnLimits: {
          "1": { maxMainQuestions: 4, maxFollowUps: 1 }
        }
      })
    );

    vi.mocked(db.findSessionForUser).mockResolvedValue({
      ...session,
      stageTurnLimits: {
        "1": { maxMainQuestions: 4, maxFollowUps: 1 }
      }
    });

    const events: InterviewStreamEvent[] = [];
    await service.streamTurn({
      userId: "user_1",
      sessionId: "sess_1",
      input: {
        action: "answer",
        preferredNextTurnKind: "MAIN",
        content: "I led frontend architecture across enterprise modules."
      },
      signal: new AbortController().signal,
      onEvent: (event) => events.push(event)
    });

    expect(events[0]).toMatchObject({ type: "meta", turnKind: "MAIN", stageOrder: 1 });
  });

  it("delegates atomic stage limit updates to db.updateStageTurnLimits and surfaces domain errors", async () => {
    const { db, aiProvider, scoringQueue, redisService } = makeDeps();
    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });

    const updated = await service.updateStageLimits("user_1", "sess_1", {
      stageOrder: 1,
      maxMainQuestions: 3,
      maxFollowUps: 2
    });
    expect(db.updateStageTurnLimits).toHaveBeenCalledWith({
      userId: "user_1",
      sessionId: "sess_1",
      stageOrder: 1,
      maxMainQuestions: 3,
      maxFollowUps: 2
    });
    expect(updated.stageInfo.maxMainQuestions).toBe(3);
    expect(updated.stageInfo.maxFollowUps).toBe(2);

    const { InterviewServiceError } = await import("./interview-db");
    vi.mocked(db.updateStageTurnLimits).mockRejectedValueOnce(
      new InterviewServiceError("INTERVIEW_NOT_FOUND", "Interview session not found", 404)
    );
    await expect(
      service.updateStageLimits("user_1", "missing", {
        stageOrder: 1,
        maxMainQuestions: 2,
        maxFollowUps: 2
      })
    ).rejects.toMatchObject({ code: "INTERVIEW_NOT_FOUND", statusCode: 404 });

    vi.mocked(db.updateStageTurnLimits).mockRejectedValueOnce(
      new InterviewServiceError("INTERVIEW_NOT_IN_PROGRESS", "Session completed", 409)
    );
    await expect(
      service.updateStageLimits("user_1", "sess_1", {
        stageOrder: 1,
        maxMainQuestions: 2,
        maxFollowUps: 2
      })
    ).rejects.toMatchObject({ code: "INTERVIEW_NOT_IN_PROGRESS", statusCode: 409 });

    vi.mocked(db.updateStageTurnLimits).mockRejectedValueOnce(
      new InterviewServiceError("INVALID_STAGE_ORDER", "Stage out of bounds", 400)
    );
    await expect(
      service.updateStageLimits("user_1", "sess_1", {
        stageOrder: 9,
        maxMainQuestions: 2,
        maxFollowUps: 2
      })
    ).rejects.toMatchObject({ code: "INVALID_STAGE_ORDER", statusCode: 400 });

    vi.mocked(db.updateStageTurnLimits).mockRejectedValueOnce(
      new InterviewServiceError("STAGE_LIMIT_BELOW_ASKED", "Below asked", 400)
    );
    await expect(
      service.updateStageLimits("user_1", "sess_1", {
        stageOrder: 1,
        maxMainQuestions: 1,
        maxFollowUps: 2
      })
    ).rejects.toMatchObject({ code: "STAGE_LIMIT_BELOW_ASKED", statusCode: 400 });
  });

  it("caches hints in DB on first request and returns cached hint without calling AI again", async () => {
    const { db, aiProvider, scoringQueue, redisService, session } = makeDeps();
    const spyHint = vi.spyOn(aiProvider, "generateHint");
    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });

    const first = await service.requestHint({
      userId: "user_1",
      sessionId: "sess_1",
      messageId: "msg_1"
    });
    expect(spyHint).toHaveBeenCalledTimes(1);
    expect(first.hintUsed).toBe(true);
    expect(db.cacheMessageHint).toHaveBeenCalledTimes(1);

    const firstMessage = session.messages[0];
    if (!firstMessage) {
      throw new Error("Missing opening message fixture");
    }
    const cachedHint: InterviewHint = first.hint!;
    const cachedMessage: InterviewMessageDto = {
      ...firstMessage,
      hintUsed: true,
      hint: cachedHint
    };
    vi.mocked(db.findSessionForUser).mockResolvedValue({
      ...session,
      messages: [cachedMessage]
    });

    const second = await service.requestHint({
      userId: "user_1",
      sessionId: "sess_1",
      messageId: "msg_1"
    });
    expect(spyHint).toHaveBeenCalledTimes(1);
    expect(db.cacheMessageHint).toHaveBeenCalledTimes(1);
    expect(second.hint).toEqual(cachedHint);
  });

  it("finishes session and enqueues BullMQ scoring job with exponential backoff", async () => {
    const { db, aiProvider, scoringQueue, redisService, session } = makeDeps();
    vi.mocked(db.findSessionForUser).mockResolvedValue({
      ...session,
      messages: [
        ...session.messages,
        {
          id: "msg_cand",
          sessionId: "sess_1",
          role: "CANDIDATE",
          turnKind: "MAIN",
          stageOrder: 1,
          content: "I built high-scale React portals.",
          hintUsed: false,
          hint: null,
          feedback: null,
          sequenceNo: 2,
          createdAt: session.startedAt.toISOString()
        }
      ]
    });
    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });

    const finished = await service.finishSession("user_1", "sess_1");

    expect(finished.status).toBe("SCORING");
    expect(scoringQueue.add).toHaveBeenCalledWith(
      INTERVIEW_SCORING_JOB_NAME,
      { sessionId: "sess_1", userId: "user_1" },
      expect.objectContaining({
        jobId: "score_sess_1",
        attempts: 1
      })
    );
  });

  it("rejects finishSession when an IN_PROGRESS session has zero candidate answers", async () => {
    const { db, aiProvider, scoringQueue, redisService } = makeDeps();
    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });

    await expect(service.finishSession("user_1", "sess_1")).rejects.toMatchObject({
      code: "INTERVIEW_NO_ANSWERS",
      statusCode: 400
    });
    expect(db.markSessionScoring).not.toHaveBeenCalled();
  });

  it("removes an old failed BullMQ job before re-enqueueing finishSession retry", async () => {
    const { db, aiProvider, scoringQueue, redisService, session } = makeDeps();
    vi.mocked(db.findSessionForUser).mockResolvedValue({
      ...session,
      messages: [
        ...session.messages,
        {
          id: "msg_cand",
          sessionId: "sess_1",
          role: "CANDIDATE",
          turnKind: "MAIN",
          stageOrder: 1,
          content: "Answer",
          hintUsed: false,
          hint: null,
          feedback: null,
          sequenceNo: 2,
          createdAt: session.startedAt.toISOString()
        }
      ]
    });
    const removeMock = vi.fn().mockResolvedValue(undefined);
    vi.mocked(scoringQueue.getJob).mockResolvedValue({
      getState: vi.fn().mockResolvedValue("failed"),
      remove: removeMock
    } as never);

    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });
    await service.finishSession("user_1", "sess_1");

    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(scoringQueue.add).toHaveBeenCalledTimes(1);
  });

  it("recovers orphan SCORING sessions missing from BullMQ and avoids active jobId collisions", async () => {
    const { db, aiProvider, scoringQueue, redisService, session } = makeDeps();
    vi.mocked(db.findSessionForUser).mockResolvedValue({
      ...session,
      messages: [
        ...session.messages,
        {
          id: "msg_cand",
          sessionId: "sess_1",
          role: "CANDIDATE",
          turnKind: "MAIN",
          stageOrder: 1,
          content: "Answer",
          hintUsed: false,
          hint: null,
          feedback: null,
          sequenceNo: 2,
          createdAt: session.startedAt.toISOString()
        }
      ]
    });
    vi.mocked(db.markSessionScoring).mockResolvedValue({
      session: { ...session, status: "SCORING" },
      alreadyQueued: true
    });
    vi.mocked(scoringQueue.getJob).mockResolvedValue(undefined);

    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });
    await service.finishSession("user_1", "sess_1");
    expect(scoringQueue.add).toHaveBeenCalledTimes(1);

    vi.mocked(db.markSessionScoring).mockResolvedValue({
      session: { ...session, status: "SCORING" },
      alreadyQueued: false
    });
    vi.mocked(scoringQueue.getJob).mockResolvedValue({
      getState: vi.fn().mockResolvedValue("active"),
      remove: vi.fn()
    } as never);

    await service.finishSession("user_1", "sess_1");
    const secondCallOpts = vi.mocked(scoringQueue.add).mock.calls[1]?.[2] as { jobId: string };
    expect(secondCallOpts.jobId).toMatch(/^score_sess_1_\d+$/);
  });

  it("rejects concurrent turns when per-session Redis lock is already held", async () => {
    const { db, aiProvider, scoringQueue, redisService, acquireLock } = makeDeps();
    acquireLock.mockResolvedValue(null);
    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });

    await expect(
      service.streamTurn({
        userId: "user_1",
        sessionId: "sess_1",
        input: { action: "skip" },
        signal: new AbortController().signal,
        onEvent: () => undefined
      })
    ).rejects.toMatchObject({ code: "INTERVIEW_TURN_IN_PROGRESS", statusCode: 409 });
    expect(acquireLock).toHaveBeenCalledWith("interview:turn-lock:sess_1", 180);
  });

  it("closes subscribeScoreEvents immediately when Redis subscriber emits error in wait state", async () => {
    const { db, aiProvider, scoringQueue, session } = makeDeps();
    vi.mocked(db.findSessionForUser).mockResolvedValue({
      ...session,
      status: "SCORING",
      scorecard: {
        id: "sc_1",
        sessionId: "sess_1",
        status: "PENDING",
        overallScore: null,
        hireVerdict: null,
        payload: null,
        errorMessage: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    });

    const listeners: Record<string, (...args: unknown[]) => void> = {};
    const disconnect = vi.fn();
    const fakeSubscriber = {
      status: "wait",
      on: vi.fn((event: string, cb: (...args: unknown[]) => void) => {
        listeners[event] = cb;
      }),
      subscribe: vi.fn().mockImplementation(async () => {
        listeners.error?.(new Error("Redis connection refused"));
      }),
      unsubscribe: vi.fn(),
      quit: vi.fn(),
      disconnect
    };

    const redisService = {
      acquireLock: vi.fn(),
      releaseLock: vi.fn(),
      getClient: () => ({ duplicate: () => fakeSubscriber })
    } as unknown as RedisService;

    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });
    const events: unknown[] = [];

    await service.subscribeScoreEvents({
      userId: "user_1",
      sessionId: "sess_1",
      signal: new AbortController().signal,
      onEvent: (ev) => events.push(ev)
    });

    expect(events[0]).toMatchObject({ type: "status", scorecardStatus: "PENDING" });
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(fakeSubscriber.quit).not.toHaveBeenCalled();
  });

  it("evaluates answer per turn and emits turn_feedback when feedbackMode is AFTER_EACH_TURN", async () => {
    const { db, aiProvider, scoringQueue, redisService, session } = makeDeps();
    vi.mocked(db.findSessionForUser).mockResolvedValue({
      ...session,
      feedbackMode: "AFTER_EACH_TURN"
    });
    const spyEvaluateTurn = vi.spyOn(aiProvider, "evaluateTurnAnswer");
    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });

    const events: InterviewStreamEvent[] = [];
    const result = await service.streamTurn({
      userId: "user_1",
      sessionId: "sess_1",
      input: {
        action: "answer",
        content: "Em là Phạm Đức Cương, Frontend Engineer 2 năm kinh nghiệm tại Samsung R&D."
      },
      signal: new AbortController().signal,
      onEvent: (event) => events.push(event)
    });

    expect(spyEvaluateTurn).toHaveBeenCalledTimes(1);
    const feedbackEvent = events.find((ev) => ev.type === "turn_feedback");
    expect(feedbackEvent).toBeDefined();
    expect(db.appendTurnMessages).toHaveBeenCalledWith(
      expect.objectContaining({
        candidateTurn: expect.objectContaining({
          feedback: expect.objectContaining({ scoreOutOf10: expect.any(Number) })
        })
      })
    );
    expect(result.session.messages[1]?.feedback).toMatchObject({
      scoreOutOf10: expect.any(Number)
    });
  });

  it("fails open if per-turn feedback evaluation fails so the interview stream still finishes", async () => {
    const { db, aiProvider, scoringQueue, redisService, session } = makeDeps();
    vi.mocked(db.findSessionForUser).mockResolvedValue({
      ...session,
      feedbackMode: "AFTER_EACH_TURN"
    });
    vi.spyOn(aiProvider, "evaluateTurnAnswer").mockRejectedValue(new Error("Gemini rate limit"));
    const service = createInterviewService({ db, aiProvider, scoringQueue, redisService });

    const events: InterviewStreamEvent[] = [];
    await service.streamTurn({
      userId: "user_1",
      sessionId: "sess_1",
      input: { action: "answer", content: "I built the dynamic form engine cleanly." },
      signal: new AbortController().signal,
      onEvent: (event) => events.push(event)
    });

    expect(events.some((ev) => ev.type === "turn_feedback")).toBe(false);
    expect(events[events.length - 1]?.type).toBe("done");
    expect(db.appendTurnMessages).toHaveBeenCalledTimes(1);
  });
});
