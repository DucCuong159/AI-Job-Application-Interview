import { describe, expect, it, vi } from "vitest";
import type { Queue } from "bullmq";
import type { DebriefStreamEvent } from "@career-os/shared";
import type { PrismaService } from "../prisma/prisma.service";
import type { RedisService } from "../redis/redis.service";
import type { SpeechServicePort } from "../speech/speech.service";
import { DebriefService, type DebriefJobData } from "./debrief.service";

function makeDbRow(status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" = "PENDING") {
  const now = new Date("2026-12-22T07:00:00.000Z");
  return {
    id: "deb_1",
    userId: "user_1",
    jobApplicationId: "app_1",
    roundType: "HR_SCREENING" as const,
    language: "VI" as const,
    interviewDate: new Date("2026-12-21T00:00:00.000Z"),
    status,
    overallScore: status === "COMPLETED" ? 72 : null,
    assessedLevel: status === "COMPLETED" ? ("MID" as const) : null,
    summary: status === "COMPLETED" ? "Solid" : null,
    errorMessage: status === "FAILED" ? "Timeout" : null,
    provider: "mock",
    createdAt: now,
    updatedAt: now,
    jobApplication: {
      companyName: "Viettel IDC",
      jobTitle: "Frontend Engineer",
    },
    items: [
      {
        id: "item_1",
        debriefId: "deb_1",
        orderIndex: 0,
        question: "Q1",
        candidateAnswer: "A1",
        score: status === "COMPLETED" ? 60 : null,
        assessedLevel: status === "COMPLETED" ? ("MID" as const) : null,
        critique: null,
        redFlagsJson: [],
        missingPointsJson: [],
        goldenAnswer: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
}

describe("DebriefService", () => {
  it("creates debrief in transaction, stores date-only interviewDate as UTC midnight, and enqueues BullMQ job without altering JobApplication.status", async () => {
    const createMock = vi.fn().mockResolvedValue(makeDbRow("PENDING"));
    const tx = { interviewDebrief: { create: createMock } };
    const prisma = {
      jobApplication: {
        findFirst: vi.fn().mockResolvedValue({ id: "app_1", language: "VI" }),
      },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;

    const add = vi.fn().mockResolvedValue({ id: "debrief_deb_1" });
    const queue = { add, getJob: vi.fn() } as unknown as Queue<DebriefJobData>;
    const redisService = { getClient: vi.fn() } as unknown as RedisService;
    const speechService: SpeechServicePort = { transcribeAudio: vi.fn() };

    const service = new DebriefService(prisma, queue, redisService, speechService);
    const created = await service.create("user_1", {
      jobApplicationId: "app_1",
      roundType: "HR_SCREENING",
      interviewDate: "2026-12-21",
      items: [{ question: "Q1", candidateAnswer: "A1" }],
    });

    expect(created.status).toBe("PENDING");
    expect(created.interviewDate).toBe("2026-12-21");
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          interviewDate: new Date("2026-12-21T00:00:00.000Z"),
        }),
      }),
    );
    expect(add).toHaveBeenCalledWith(
      "evaluate-debrief",
      { debriefId: "deb_1", userId: "user_1" },
      expect.objectContaining({ jobId: "debrief_deb_1" }),
    );
  });

  it("rejects retry when debrief status is not FAILED", async () => {
    const prisma = {
      interviewDebrief: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        findFirst: vi.fn().mockResolvedValue(makeDbRow("COMPLETED")),
      },
    } as unknown as PrismaService;
    const queue = { add: vi.fn(), getJob: vi.fn() } as unknown as Queue<DebriefJobData>;
    const redisService = { getClient: vi.fn() } as unknown as RedisService;
    const speechService: SpeechServicePort = { transcribeAudio: vi.fn() };

    const service = new DebriefService(prisma, queue, redisService, speechService);
    await expect(service.retry("user_1", "deb_1")).rejects.toMatchObject({
      code: "DEBRIEF_NOT_RETRYABLE",
      statusCode: 409,
    });
  });

  it("rolls back status to FAILED when retry enqueue fails", async () => {
    const updateMany = vi
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });
    const prisma = {
      interviewDebrief: {
        updateMany,
        findFirst: vi.fn(),
      },
    } as unknown as PrismaService;
    const queue = {
      add: vi.fn().mockRejectedValue(new Error("Redis unavailable")),
      getJob: vi.fn().mockResolvedValue(null),
    } as unknown as Queue<DebriefJobData>;
    const redisService = { getClient: vi.fn() } as unknown as RedisService;
    const speechService: SpeechServicePort = { transcribeAudio: vi.fn() };

    const service = new DebriefService(prisma, queue, redisService, speechService);
    await expect(service.retry("user_1", "deb_1")).rejects.toThrow("Redis unavailable");
    expect(updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: "deb_1", userId: "user_1", status: "PENDING" },
      data: { status: "FAILED", errorMessage: "Redis unavailable" },
    });
  });

  it("returns completed event immediately without subscribing when debrief is already COMPLETED", async () => {
    const duplicate = vi.fn();
    const prisma = {
      interviewDebrief: {
        findFirst: vi.fn().mockResolvedValue(makeDbRow("COMPLETED")),
      },
    } as unknown as PrismaService;
    const queue = { add: vi.fn(), getJob: vi.fn() } as unknown as Queue<DebriefJobData>;
    const redisService = { getClient: () => ({ duplicate }) } as unknown as RedisService;
    const speechService: SpeechServicePort = { transcribeAudio: vi.fn() };

    const service = new DebriefService(prisma, queue, redisService, speechService);
    const events: DebriefStreamEvent[] = [];
    await service.subscribeDebriefEvents(
      "user_1",
      "deb_1",
      (ev) => events.push(ev),
      new AbortController().signal,
    );

    expect(events[0]?.type).toBe("completed");
    expect(duplicate).not.toHaveBeenCalled();
  });

  it("reconciles DB state during SSE heartbeat and completes if pub/sub message was missed", async () => {
    vi.useFakeTimers();
    try {
      const findFirst = vi
        .fn()
        .mockResolvedValueOnce(makeDbRow("PROCESSING"))
        .mockResolvedValueOnce(makeDbRow("PROCESSING"))
        .mockResolvedValueOnce(makeDbRow("COMPLETED"));

      const subscriber = {
        on: vi.fn(),
        subscribe: vi.fn().mockResolvedValue(1),
        unsubscribe: vi.fn().mockResolvedValue(1),
        quit: vi.fn().mockResolvedValue("OK"),
        disconnect: vi.fn(),
        removeAllListeners: vi.fn(),
      };
      const prisma = {
        interviewDebrief: { findFirst },
      } as unknown as PrismaService;
      const queue = { add: vi.fn(), getJob: vi.fn() } as unknown as Queue<DebriefJobData>;
      const redisService = {
        getClient: () => ({ duplicate: () => subscriber }),
      } as unknown as RedisService;
      const speechService: SpeechServicePort = { transcribeAudio: vi.fn() };

      const service = new DebriefService(prisma, queue, redisService, speechService);
      const events: DebriefStreamEvent[] = [];
      const streamPromise = service.subscribeDebriefEvents(
        "user_1",
        "deb_1",
        (ev) => events.push(ev),
        new AbortController().signal,
      );

      await vi.advanceTimersByTimeAsync(15_000);
      await streamPromise;

      expect(events.map((e) => e.type)).toEqual(["status", "heartbeat", "completed"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
