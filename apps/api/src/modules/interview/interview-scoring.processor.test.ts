import { describe, expect, it, vi } from "vitest";
import { UnrecoverableError, type Job } from "bullmq";
import type { InterviewScorecardDto } from "@career-os/shared";
import type { RedisService } from "../redis/redis.service";
import type { InterviewAiProvider } from "./interview-ai.provider";
import type { InterviewScoringJobData } from "./interview.constants";
import type { InterviewDb, InterviewSessionWithContext } from "./interview-db";
import { InterviewScoringProcessor } from "./interview-scoring.processor";

function makeSessionFixture(): InterviewSessionWithContext {
  const now = new Date("2026-12-15T10:00:00.000Z");
  return {
    id: "sess_1",
    userId: "user_1",
    jobApplicationId: "app_1",
    companyName: "Viettel IDC",
    jobTitle: "Frontend Engineer",
    industry: "SOFTWARE_ENGINEERING",
    jdText: "React TypeScript Lead",
    cvTextSnapshot: "2 years Samsung R&D",
    roundType: "SPECIALIST_TECHNICAL",
    language: "VI",
    feedbackMode: "END_OF_SESSION",
    status: "SCORING",
    currentStage: 2,
    totalStages: 5,
    salaryContext: null,
    startedAt: now,
    endedAt: now,
    updatedAt: now,
    messages: [
      {
        id: "msg_1",
        sessionId: "sess_1",
        role: "INTERVIEWER",
        turnKind: "MAIN",
        stageOrder: 1,
        content: "Tell me about yourself",
        hintUsed: false,
        hint: null,
        feedback: null,
        sequenceNo: 1,
        createdAt: now.toISOString()
      },
      {
        id: "msg_2",
        sessionId: "sess_1",
        role: "CANDIDATE",
        turnKind: "MAIN",
        stageOrder: 1,
        content: "I led frontend at Samsung R&D",
        hintUsed: false,
        hint: null,
        feedback: null,
        sequenceNo: 2,
        createdAt: now.toISOString()
      }
    ],
    scorecard: null
  };
}

function makeMockDeps() {
  const publish = vi.fn().mockResolvedValue(1);
  const redisService = {
    getClient: () => ({ publish })
  } as unknown as RedisService;

  const savedScorecard: InterviewScorecardDto = {
    id: "sc_1",
    sessionId: "sess_1",
    status: "COMPLETED",
    overallScore: 86,
    hireVerdict: "HIRE",
    payload: {
      overallScore: 86,
      hireVerdict: "HIRE",
      summary: "Strong frontend depth.",
      dimensions: [
        { key: "fit", label: "Fit", score: 86, summary: "Good" },
        { key: "depth", label: "Depth", score: 88, summary: "Deep" },
        { key: "comm", label: "Comm", score: 84, summary: "Clear" }
      ],
      strengths: ["Ownership"],
      gaps: ["Metrics"],
      evidence: [],
      actionPlan: [{ priority: "MEDIUM", topic: "ROI", action: "Add latency deltas" }]
    },
    errorMessage: null,
    createdAt: "2026-12-15T10:00:00.000Z",
    updatedAt: "2026-12-15T10:01:00.000Z"
  };

  const db = {
    findSessionForWorker: vi.fn().mockResolvedValue(makeSessionFixture()),
    markScorecardProcessing: vi.fn().mockResolvedValue(undefined),
    saveCompletedScorecard: vi.fn().mockResolvedValue(savedScorecard),
    markScorecardFailed: vi.fn().mockResolvedValue({
      ...savedScorecard,
      status: "FAILED",
      overallScore: null,
      hireVerdict: null,
      payload: null,
      errorMessage: "Quota exceeded"
    })
  } as unknown as InterviewDb;

  const aiProvider = {
    mode: "mock",
    evaluateSession: vi.fn().mockResolvedValue(savedScorecard.payload)
  } as unknown as InterviewAiProvider;

  return { db, aiProvider, redisService, publish };
}

describe("InterviewScoringProcessor", () => {
  it("marks processing, evaluates transcript, saves completed scorecard, and publishes Redis event", async () => {
    const { db, aiProvider, redisService, publish } = makeMockDeps();
    const processor = new InterviewScoringProcessor(db, aiProvider, redisService);

    const job = {
      data: { sessionId: "sess_1", userId: "user_1" },
      attemptsMade: 0,
      opts: { attempts: 3 }
    } as unknown as Job<InterviewScoringJobData>;

    const result = await processor.process(job);

    expect(result).toEqual({ overallScore: 86 });
    expect(db.markScorecardProcessing).toHaveBeenCalledWith("sess_1");
    expect(db.saveCompletedScorecard).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "sess_1", overallScore: 86, hireVerdict: "HIRE" })
    );
    expect(publish).toHaveBeenCalledTimes(2);
    expect(publish.mock.calls[1]?.[0]).toBe("interview:score:sess_1");
    expect(publish.mock.calls[1]?.[1]).toContain('"completed"');
  });

  it("defers marking FAILED until final BullMQ retry is exhausted", async () => {
    const { db, aiProvider, redisService, publish } = makeMockDeps();
    vi.mocked(aiProvider.evaluateSession).mockRejectedValue(new Error("Transient 503"));
    const processor = new InterviewScoringProcessor(db, aiProvider, redisService);

    const firstAttemptJob = {
      data: { sessionId: "sess_1", userId: "user_1" },
      attemptsMade: 0,
      opts: { attempts: 3 }
    } as unknown as Job<InterviewScoringJobData>;

    await expect(processor.process(firstAttemptJob)).rejects.toThrow("Transient 503");
    expect(db.markScorecardFailed).not.toHaveBeenCalled();

    const finalAttemptJob = {
      data: { sessionId: "sess_1", userId: "user_1" },
      attemptsMade: 2,
      opts: { attempts: 3 }
    } as unknown as Job<InterviewScoringJobData>;

    await expect(processor.process(finalAttemptJob)).rejects.toThrow("Transient 503");
    expect(db.markScorecardFailed).toHaveBeenCalledWith("sess_1", "Transient 503");
    expect(publish).toHaveBeenLastCalledWith(
      "interview:score:sess_1",
      expect.stringContaining('"failed"')
    );
  });

  it("throws UnrecoverableError if session is missing", async () => {
    const { db, aiProvider, redisService } = makeMockDeps();
    vi.mocked(db.findSessionForWorker).mockResolvedValue(null);
    const processor = new InterviewScoringProcessor(db, aiProvider, redisService);

    const job = {
      data: { sessionId: "missing", userId: "user_1" },
      attemptsMade: 0,
      opts: { attempts: 3 }
    } as unknown as Job<InterviewScoringJobData>;

    await expect(processor.process(job)).rejects.toBeInstanceOf(UnrecoverableError);
    expect(db.markScorecardFailed).not.toHaveBeenCalled();
  });

  it("marks FAILED on final attempt when markScorecardProcessing setup fails", async () => {
    const { db, aiProvider, redisService, publish } = makeMockDeps();
    vi.mocked(db.markScorecardProcessing).mockRejectedValue(new Error("DB lock timeout"));
    const processor = new InterviewScoringProcessor(db, aiProvider, redisService);

    const finalJob = {
      data: { sessionId: "sess_1", userId: "user_1" },
      attemptsMade: 2,
      opts: { attempts: 3 }
    } as unknown as Job<InterviewScoringJobData>;

    await expect(processor.process(finalJob)).rejects.toThrow("DB lock timeout");
    expect(db.markScorecardFailed).toHaveBeenCalledWith("sess_1", "DB lock timeout");
    expect(publish).toHaveBeenLastCalledWith(
      "interview:score:sess_1",
      expect.stringContaining('"failed"')
    );
  });
});
