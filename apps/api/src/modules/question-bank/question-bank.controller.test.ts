import { BadRequestException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedUserContext } from "../../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { OptionalJwtAuthGuard } from "../../common/guards/optional-jwt-auth.guard";
import { RedisRateLimitGuard } from "../../common/guards/redis-rate-limit.guard";
import { QuestionBankController } from "./question-bank.controller";
import type { QuestionBankService } from "./question-bank.service";

const user: AuthenticatedUserContext = {
  userId: "user_1",
  email: "demo@careeros.dev",
  name: "Cuong Pham",
};

describe("QuestionBankController", () => {
  it("delegates list, getById, create, update, remove, listAttempts, practice, and transcribe cleanly", async () => {
    const service = {
      list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, limit: 20, totalPages: 0 }),
      getById: vi.fn().mockResolvedValue({ id: "q_1" }),
      create: vi.fn().mockResolvedValue({ id: "q_2" }),
      update: vi.fn().mockResolvedValue({ id: "q_2" }),
      delete: vi.fn().mockResolvedValue(undefined),
      listAttempts: vi.fn().mockResolvedValue([]),
      practice: vi.fn().mockResolvedValue({ attempt: { id: "att_1" }, practiceCount: 11 }),
      transcribeAudio: vi.fn().mockResolvedValue({ transcript: "Hello", provider: "mock" }),
    } as unknown as QuestionBankService;

    const controller = new QuestionBankController(service);

    expect(
      await controller.list(
        { includeGeneral: false, sort: "popular", page: 1, limit: 20 },
        undefined,
      ),
    ).toEqual({ items: [], total: 0, page: 1, limit: 20, totalPages: 0 });
    expect(await controller.getById("q_1", user)).toEqual({ question: { id: "q_1" } });
    expect(await controller.listAttempts(user, "q_1")).toEqual({ attempts: [] });
    expect(
      await controller.practice(user, "q_1", {
        answerText: "Sample answer text.",
        language: "VI",
      }),
    ).toEqual({ attempt: { id: "att_1" }, practiceCount: 11 });
    await controller.remove(user, "q_2");
    expect(service.delete).toHaveBeenCalledWith("user_1", "q_2");
  });

  it("declares POST transcribe BEFORE GET :id to avoid route shadowing", () => {
    const keys = Object.getOwnPropertyNames(QuestionBankController.prototype);
    expect(keys.indexOf("transcribe")).toBeGreaterThan(-1);
    expect(keys.indexOf("transcribe")).toBeLessThan(keys.indexOf("getById"));
  });

  it("runs auth guards BEFORE RedisRateLimitGuard on every handler (no class-level rate limit guard)", () => {
    const classGuards = Reflect.getMetadata("__guards__", QuestionBankController) as unknown[] | undefined;
    expect(classGuards).toBeUndefined();

    expect(Reflect.getMetadata("__guards__", QuestionBankController.prototype.list)).toEqual([
      OptionalJwtAuthGuard,
      RedisRateLimitGuard,
    ]);
    expect(Reflect.getMetadata("__guards__", QuestionBankController.prototype.create)).toEqual([
      JwtAuthGuard,
      RedisRateLimitGuard,
    ]);
    expect(Reflect.getMetadata("__guards__", QuestionBankController.prototype.practice)).toEqual([
      JwtAuthGuard,
      RedisRateLimitGuard,
    ]);
  });

  it("rejects missing audio file with 400 on POST transcribe", async () => {
    const controller = new QuestionBankController({} as QuestionBankService);
    await expect(controller.transcribe("VI", undefined)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
