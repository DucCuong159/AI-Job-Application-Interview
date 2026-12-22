import { describe, expect, it, vi } from "vitest";
import type { Job } from "bullmq";
import type { PrismaService } from "../prisma/prisma.service";
import type { RedisService } from "../redis/redis.service";
import type { DebriefAiProvider } from "./debrief-ai.provider";
import { DebriefProcessor } from "./debrief.processor";

function makeDebriefRecord() {
  const now = new Date("2026-12-22T07:00:00.000Z");
  return {
    id: "deb_1",
    userId: "user_1",
    jobApplicationId: "app_1",
    roundType: "SPECIALIST_TECHNICAL" as const,
    language: "VI" as const,
    interviewDate: new Date("2026-12-20T00:00:00.000Z"),
    status: "PENDING" as const,
    overallScore: null,
    assessedLevel: null,
    summary: null,
    errorMessage: null,
    provider: "mock",
    createdAt: now,
    updatedAt: now,
    jobApplication: {
      companyName: "Viettel IDC",
      jobTitle: "Frontend Engineer",
      industry: "SOFTWARE_ENGINEERING" as const,
      jdText: "React TypeScript",
      scannedCvText: "Scanned CV fallback",
      cvTextSnapshot: "   ",
    },
    items: [
      {
        id: "item_1",
        debriefId: "deb_1",
        orderIndex: 0,
        question: "Q1",
        candidateAnswer: "A1",
        interviewerReaction: null,
        score: null,
        assessedLevel: null,
        critique: null,
        redFlagsJson: null,
        missingPointsJson: null,
        goldenAnswer: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "item_2",
        debriefId: "deb_1",
        orderIndex: 1,
        question: "Q2",
        candidateAnswer: "A2",
        interviewerReaction: null,
        score: null,
        assessedLevel: null,
        critique: null,
        redFlagsJson: null,
        missingPointsJson: null,
        goldenAnswer: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
}

describe("DebriefProcessor", () => {
  it("computes deterministic overallScore, falls back to scannedCvText, commits in transaction, and publishes events", async () => {
    const record = makeDebriefRecord();
    const publish = vi.fn().mockResolvedValue(1);
    const updateDebrief = vi.fn().mockResolvedValue({
      ...record,
      status: "COMPLETED",
      overallScore: 73,
      assessedLevel: "MID",
      summary: "Good overall",
      items: [
        { ...record.items[0], score: 65, assessedLevel: "MID", redFlagsJson: [], missingPointsJson: [] },
        { ...record.items[1], score: 80, assessedLevel: "SENIOR", redFlagsJson: [], missingPointsJson: [] },
      ],
    });
    const updateItem = vi.fn().mockResolvedValue({});
    const tx = {
      interviewDebrief: { update: updateDebrief },
      debriefItem: { update: updateItem },
    };

    const prisma = {
      interviewDebrief: {
        findUnique: vi.fn().mockResolvedValue(record),
        update: vi.fn().mockResolvedValue(record),
      },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const aiProvider: DebriefAiProvider = {
      mode: "mock",
      evaluate: vi.fn().mockResolvedValue({
        assessedLevel: "MID",
        summary: "Good overall",
        items: [
          {
            orderIndex: 0,
            score: 65,
            assessedLevel: "MID",
            critique: "Needs metric",
            redFlags: ["Vague"],
            missingPoints: ["Latency"],
            goldenAnswer: "At Samsung R&D...",
          },
          {
            orderIndex: 1,
            score: 80,
            assessedLevel: "SENIOR",
            critique: "Strong",
            redFlags: [],
            missingPoints: [],
            goldenAnswer: "Clear architecture.",
          },
        ],
      }),
    };

    const redisService = {
      getClient: () => ({ publish }),
    } as unknown as RedisService;

    const processor = new DebriefProcessor(prisma, aiProvider, redisService);
    const res = await processor.process({
      data: { debriefId: "deb_1", userId: "user_1" },
      attemptsMade: 0,
      opts: { attempts: 2 },
    } as Job<{ debriefId: string; userId: string }>);

    // Math.round((65 + 80) / 2) = 73
    expect(res).toEqual({ overallScore: 73 });
    expect(aiProvider.evaluate).toHaveBeenCalledWith(
      expect.objectContaining({
        cvText: "Scanned CV fallback",
      }),
    );
    expect(updateDebrief).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "COMPLETED",
          overallScore: 73,
          assessedLevel: "MID",
        }),
      }),
    );
    expect(updateItem).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it("handles Prisma P2025 cleanly when user deletes debrief mid-processing", async () => {
    const record = makeDebriefRecord();
    const prisma = {
      interviewDebrief: {
        findUnique: vi.fn().mockResolvedValue(record),
        update: vi.fn().mockRejectedValue(Object.assign(new Error("Record not found"), { code: "P2025" })),
      },
      $transaction: vi.fn(),
    } as unknown as PrismaService;

    const aiProvider: DebriefAiProvider = {
      mode: "mock",
      evaluate: vi.fn(),
    };
    const redisService = {
      getClient: () => ({ publish: vi.fn() }),
    } as unknown as RedisService;

    const processor = new DebriefProcessor(prisma, aiProvider, redisService);
    await expect(
      processor.process({
        data: { debriefId: "deb_1", userId: "user_1" },
        attemptsMade: 0,
        opts: { attempts: 2 },
      } as Job<{ debriefId: string; userId: string }>),
    ).resolves.toEqual({ overallScore: 0 });
    expect(aiProvider.evaluate).not.toHaveBeenCalled();
  });

  it("short-circuits without re-evaluating when debrief is already COMPLETED", async () => {
    const record = { ...makeDebriefRecord(), status: "COMPLETED" as const, overallScore: 84 };
    const prisma = {
      interviewDebrief: {
        findUnique: vi.fn().mockResolvedValue(record),
        update: vi.fn(),
      },
      $transaction: vi.fn(),
    } as unknown as PrismaService;
    const aiProvider: DebriefAiProvider = {
      mode: "mock",
      evaluate: vi.fn(),
    };
    const redisService = {
      getClient: () => ({ publish: vi.fn() }),
    } as unknown as RedisService;

    const processor = new DebriefProcessor(prisma, aiProvider, redisService);
    await expect(
      processor.process({
        data: { debriefId: "deb_1", userId: "user_1" },
        attemptsMade: 1,
        opts: { attempts: 2 },
      } as Job<{ debriefId: string; userId: string }>),
    ).resolves.toEqual({ overallScore: 84 });
    expect(aiProvider.evaluate).not.toHaveBeenCalled();
    expect(prisma.interviewDebrief.update).not.toHaveBeenCalled();
  });

  it("marks debrief FAILED and publishes failed event on final attempt error", async () => {
    const record = makeDebriefRecord();
    const publish = vi.fn().mockResolvedValue(1);
    const update = vi.fn().mockResolvedValue(record);
    const prisma = {
      interviewDebrief: {
        findUnique: vi.fn().mockResolvedValue(record),
        update,
      },
      $transaction: vi.fn(),
    } as unknown as PrismaService;
    const aiProvider: DebriefAiProvider = {
      mode: "mock",
      evaluate: vi.fn().mockRejectedValue(new Error("AI outage")),
    };
    const redisService = {
      getClient: () => ({ publish }),
    } as unknown as RedisService;

    const processor = new DebriefProcessor(prisma, aiProvider, redisService);
    await expect(
      processor.process({
        data: { debriefId: "deb_1", userId: "user_1" },
        attemptsMade: 1,
        opts: { attempts: 2 },
      } as Job<{ debriefId: string; userId: string }>),
    ).rejects.toThrow("AI outage");
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: "FAILED", errorMessage: "AI outage" },
      }),
    );
    expect(publish).toHaveBeenCalledWith(
      "debrief:events:deb_1",
      expect.stringContaining('"type":"failed"'),
    );
  });
});
