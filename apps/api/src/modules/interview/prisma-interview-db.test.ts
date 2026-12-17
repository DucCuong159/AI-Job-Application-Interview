import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaInterviewDb } from "./prisma-interview-db";

describe("createPrismaInterviewDb", () => {
  it("lists user sessions bounded by take: 50 and relationLoadStrategy join", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    const findMany = vi.fn().mockResolvedValue([
      {
        id: "sess_1",
        jobApplicationId: "app_1",
        roundType: "HR_SCREENING",
        language: "VI",
        feedbackMode: "END_OF_SESSION",
        status: "COMPLETED",
        currentStage: 4,
        totalStages: 4,
        salaryContext: { currency: "VND", basis: "GROSS" },
        startedAt: now,
        endedAt: now,
        updatedAt: now,
        jobApplication: {
          companyName: "Viettel IDC",
          jobTitle: "Frontend Engineer",
          industry: "SOFTWARE_ENGINEERING"
        },
        scorecard: {
          status: "COMPLETED",
          overallScore: 88,
          hireVerdict: "STRONG_HIRE"
        }
      }
    ]);

    const prisma = {
      interviewSession: { findMany }
    } as unknown as PrismaClient;

    const db = createPrismaInterviewDb(prisma);
    const list = await db.listSessionsForUser("user_1");

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        relationLoadStrategy: "join",
        take: 50,
        where: { userId: "user_1" }
      })
    );
    expect(list[0]).toMatchObject({
      id: "sess_1",
      overallScore: 88,
      hireVerdict: "STRONG_HIRE"
    });

    await db.listSessionsForUser("user_1", undefined, ["app_1", "app_2"]);
    expect(findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        take: 500,
        where: {
          userId: "user_1",
          jobApplicationId: { in: ["app_1", "app_2"] }
        }
      })
    );
  });

  it("enforces optimistic expectedLastSequenceNo inside appendTurnMessages transaction", async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: "sess_1" }]),
      interviewSession: {
        findFirst: vi.fn().mockResolvedValue({
          id: "sess_1",
          status: "IN_PROGRESS",
          messages: [{ sequenceNo: 3 }]
        }),
        update: vi.fn()
      }
    };

    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx))
    } as unknown as PrismaClient;

    const db = createPrismaInterviewDb(prisma);
    await expect(
      db.appendTurnMessages({
        sessionId: "sess_1",
        userId: "user_1",
        nextStageOrder: 1,
        expectedLastSequenceNo: 2
      })
    ).rejects.toMatchObject({ code: "CONCURRENT_TURN_CONFLICT", statusCode: 409 });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.interviewSession.update).not.toHaveBeenCalled();
  });

  it("resets FAILED session to SCORING / PENDING and returns alreadyQueued=false on markSessionScoring", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    const failedSession = {
      id: "sess_1",
      userId: "user_1",
      jobApplicationId: "app_1",
      roundType: "SPECIALIST_TECHNICAL",
      language: "VI",
      feedbackMode: "END_OF_SESSION",
      status: "FAILED",
      currentStage: 5,
      totalStages: 5,
      salaryContext: null,
      startedAt: now,
      endedAt: now,
      updatedAt: now,
      jobApplication: {
        companyName: "Viettel IDC",
        jobTitle: "Frontend Engineer",
        industry: "SOFTWARE_ENGINEERING",
        jdText: "JD",
        cvTextSnapshot: "CV"
      },
      messages: [],
      scorecard: {
        id: "sc_1",
        sessionId: "sess_1",
        status: "FAILED",
        overallScore: null,
        hireVerdict: null,
        payload: null,
        errorMessage: "Timeout",
        createdAt: now,
        updatedAt: now
      }
    };

    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: "sess_1" }]),
      interviewSession: {
        findFirst: vi.fn().mockResolvedValue(failedSession),
        update: vi.fn().mockResolvedValue({
          ...failedSession,
          status: "SCORING",
          scorecard: { ...failedSession.scorecard, status: "PENDING", errorMessage: null }
        })
      }
    };

    const prisma = {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx))
    } as unknown as PrismaClient;

    const db = createPrismaInterviewDb(prisma);
    const res = await db.markSessionScoring({ userId: "user_1", sessionId: "sess_1" });

    expect(res.alreadyQueued).toBe(false);
    expect(res.session.status).toBe("SCORING");
    expect(res.session.scorecard?.status).toBe("PENDING");
  });
});
