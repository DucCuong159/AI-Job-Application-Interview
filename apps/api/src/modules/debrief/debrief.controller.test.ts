import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import type { Response } from "express";
import type { AuthenticatedUserContext } from "../../common/decorators/current-user.decorator";
import { DebriefController } from "./debrief.controller";
import { DebriefServiceError, type DebriefService } from "./debrief.service";

const user: AuthenticatedUserContext = {
  userId: "user_1",
  email: "demo@careeros.dev",
  name: "Cuong Pham",
};

describe("DebriefController", () => {
  it("delegates create, list, getById, retry, delete, and transcribe cleanly", async () => {
    const service = {
      create: vi.fn().mockResolvedValue({ id: "deb_1", status: "PENDING" }),
      listByApplication: vi.fn().mockResolvedValue([]),
      getById: vi.fn().mockResolvedValue({ id: "deb_1", status: "COMPLETED" }),
      retry: vi.fn().mockResolvedValue({ id: "deb_1", status: "PENDING" }),
      delete: vi.fn().mockResolvedValue(undefined),
      transcribeAudio: vi.fn().mockResolvedValue({ transcript: "Hello", provider: "mock" }),
      subscribeDebriefEvents: vi.fn(),
    } as unknown as DebriefService;

    const controller = new DebriefController(service);

    expect(
      await controller.create(user, {
        jobApplicationId: "app_1",
        roundType: "HR_SCREENING",
        items: [{ question: "Q1", candidateAnswer: "A1" }],
      }),
    ).toEqual({ debrief: { id: "deb_1", status: "PENDING" } });
    expect(await controller.list(user, "app_1")).toEqual({ debriefs: [] });
    expect(await controller.getById(user, "deb_1")).toEqual({
      debrief: { id: "deb_1", status: "COMPLETED" },
    });
    expect(await controller.retry(user, "deb_1")).toEqual({
      debrief: { id: "deb_1", status: "PENDING" },
    });
    await controller.remove(user, "deb_1");
    expect(service.delete).toHaveBeenCalledWith("user_1", "deb_1");

    const file = {
      buffer: Buffer.from("audio"),
      mimetype: "audio/webm",
    } as Express.Multer.File;
    expect(await controller.transcribe("VI", file)).toEqual({
      transcript: "Hello",
      provider: "mock",
    });
  });

  it("streams SSE events cleanly on GET /debriefs/:id/stream", async () => {
    const chunks: string[] = [];
    const emitter = new EventEmitter();
    const res = Object.assign(emitter, {
      status: vi.fn().mockReturnThis(),
      setHeader: vi.fn(),
      flushHeaders: vi.fn(),
      write: vi.fn((chunk: string) => {
        chunks.push(chunk);
        return true;
      }),
      end: vi.fn(),
      writableEnded: false,
      destroyed: false,
    }) as unknown as Response;

    const service = {
      subscribeDebriefEvents: vi.fn(
        async (
          _userId: string,
          _id: string,
          onEvent: (ev: { type: string; debriefId: string; status: string }) => void,
          _signal: AbortSignal,
          onReady?: () => void,
        ) => {
          onReady?.();
          onEvent({ type: "status", debriefId: "deb_1", status: "PROCESSING" });
        },
      ),
    } as unknown as DebriefService;

    const controller = new DebriefController(service);
    await controller.stream(user, "deb_1", res);
    expect(res.flushHeaders).toHaveBeenCalledTimes(1);
    expect(chunks.join("")).toContain("event: status");
    expect(chunks.join("")).toContain("PROCESSING");
  });

  it("rethrows DEBRIEF_NOT_FOUND before flushing SSE headers on GET /debriefs/:id/stream", async () => {
    const emitter = new EventEmitter();
    const res = Object.assign(emitter, {
      status: vi.fn().mockReturnThis(),
      setHeader: vi.fn(),
      flushHeaders: vi.fn(),
      write: vi.fn(),
      end: vi.fn(),
      headersSent: false,
      writableEnded: false,
      destroyed: false,
    }) as unknown as Response;

    const service = {
      subscribeDebriefEvents: vi.fn().mockRejectedValue(
        new DebriefServiceError("DEBRIEF_NOT_FOUND", "Interview debrief not found", 404),
      ),
    } as unknown as DebriefService;

    const controller = new DebriefController(service);
    await expect(controller.stream(user, "missing", res)).rejects.toMatchObject({
      code: "DEBRIEF_NOT_FOUND",
      statusCode: 404,
    });
    expect(res.flushHeaders).not.toHaveBeenCalled();
  });

  it("delegates GET /debriefs/vault with validated query", async () => {
    const getVault = vi.fn().mockResolvedValue({
      scope: "weak",
      items: [],
      selectedApplicationIds: ["app_1"],
    });
    const service = { getVault } as unknown as DebriefService;
    const controller = new DebriefController(service);

    const result = await controller.getVault(user, {
      applicationIds: ["app_1"],
      scope: "weak",
    });

    expect(getVault).toHaveBeenCalledWith("user_1", {
      applicationIds: ["app_1"],
      scope: "weak",
    });
    expect(result).toEqual({
      vault: {
        scope: "weak",
        items: [],
        selectedApplicationIds: ["app_1"],
      },
    });
  });

  it("declares GET vault route before GET :id to avoid path shadowing", () => {
    const proto = DebriefController.prototype;
    const keys = Object.getOwnPropertyNames(proto);
    expect(keys.indexOf("getVault")).toBeGreaterThan(-1);
    expect(keys.indexOf("getVault")).toBeLessThan(keys.indexOf("getById"));
  });
});
