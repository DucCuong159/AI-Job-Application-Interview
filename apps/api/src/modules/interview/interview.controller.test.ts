import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import type { Response } from "express";
import type { InterviewMessageDto, InterviewSessionDetailDto } from "@career-os/shared";
import { InterviewController } from "./interview.controller";
import { InterviewServiceError } from "./interview-db";
import type { InterviewService } from "./interview.service";

function makeSessionDto(): InterviewSessionDetailDto {
  const now = "2026-12-15T10:00:00.000Z";
  return {
    id: "sess_1",
    jobApplicationId: "app_1",
    companyName: "Viettel IDC",
    jobTitle: "Frontend Engineer",
    industry: "SOFTWARE_ENGINEERING",
    roundType: "SPECIALIST_TECHNICAL",
    language: "VI",
    feedbackMode: "END_OF_SESSION",
    status: "IN_PROGRESS",
    currentStage: 1,
    totalStages: 5,
    salaryContext: null,
    scorecardStatus: null,
    overallScore: null,
    hireVerdict: null,
    startedAt: now,
    endedAt: null,
    updatedAt: now,
    stageInfo: {
      stageOrder: 1,
      key: "tech_intro_positioning",
      title: "Mở đầu",
      focus: "Giới thiệu",
      targetDurationLabel: "3-5 min",
      mainQuestionsAsked: 1,
      followUpsAsked: 0,
      maxMainQuestions: 3,
      maxFollowUps: 3,
      canAskFollowUp: true,
      canAdvanceStage: true
    },
    messages: [],
    scorecard: null
  };
}

function makeMockSseResponse() {
  const emitter = new EventEmitter();
  const headers: Record<string, string> = {};
  const chunks: string[] = [];
  let statusCode = 200;
  let ended = false;

  const res = Object.assign(emitter, {
    status: vi.fn((code: number) => {
      statusCode = code;
      return res;
    }),
    setHeader: vi.fn((k: string, v: string) => {
      headers[k] = v;
    }),
    flushHeaders: vi.fn(),
    write: vi.fn((chunk: string) => {
      chunks.push(chunk);
      return true;
    }),
    end: vi.fn(() => {
      ended = true;
    }),
    get writableEnded() {
      return ended;
    },
    destroyed: false
  }) as unknown as Response;

  return { res, headers, chunks, getStatus: () => statusCode };
}

describe("InterviewController", () => {
  it("delegates create, list, detail, hint, finish, and abort cleanly", async () => {
    const sessionDto = makeSessionDto();
    const messageDto: InterviewMessageDto = {
      id: "msg_1",
      sessionId: "sess_1",
      role: "INTERVIEWER",
      turnKind: "MAIN",
      stageOrder: 1,
      content: "Question 1",
      hintUsed: true,
      hint: {
        outline: ["A", "B"],
        sampleAnswer: "Sample",
        keyEvidenceFromCv: ["CV item"]
      },
      feedback: null,
      sequenceNo: 1,
      createdAt: "2026-12-15T10:00:00.000Z"
    };

    const service = {
      getModelStatuses: vi.fn().mockReturnValue([]),
      createSession: vi.fn().mockResolvedValue(sessionDto),
      listSessions: vi.fn().mockResolvedValue([]),
      getSession: vi.fn().mockResolvedValue(sessionDto),
      requestHint: vi.fn().mockResolvedValue(messageDto),
      finishSession: vi.fn().mockResolvedValue({ ...sessionDto, status: "SCORING" }),
      abortSession: vi.fn().mockResolvedValue({ ...sessionDto, status: "ABORTED" }),
      updateStageLimits: vi.fn().mockResolvedValue({
        ...sessionDto,
        stageInfo: {
          ...sessionDto.stageInfo,
          maxMainQuestions: 4,
          maxFollowUps: 2
        }
      }),
      streamTurn: vi.fn(),
      subscribeScoreEvents: vi.fn()
    } as unknown as InterviewService;

    const controller = new InterviewController(service);
    const user = { userId: "user_1", email: "demo@careeros.dev", name: "Cuong Pham" };

    expect(
      await controller.create(user, { jobApplicationId: "app_1", roundType: "HR_SCREENING" })
    ).toEqual({ session: sessionDto });
    expect(await controller.list(user, " app_1 ")).toEqual({ sessions: [] });
    expect(service.listSessions).toHaveBeenCalledWith("user_1", "app_1");
    expect(await controller.list(user, undefined, "app_1, app_2")).toEqual({ sessions: [] });
    expect(service.listSessions).toHaveBeenCalledWith("user_1", undefined, ["app_1", "app_2"]);
    expect(await controller.requestHint(user, "sess_1", "msg_1")).toEqual({
      message: messageDto
    });
    expect(await controller.finish(user, "sess_1")).toEqual({
      session: { ...sessionDto, status: "SCORING" }
    });
    expect(await controller.abort(user, "sess_1")).toEqual({
      session: { ...sessionDto, status: "ABORTED" }
    });
    expect(
      await controller.updateStageLimits(user, "sess_1", {
        stageOrder: 1,
        maxMainQuestions: 4,
        maxFollowUps: 2
      })
    ).toEqual({
      session: {
        ...sessionDto,
        stageInfo: {
          ...sessionDto.stageInfo,
          maxMainQuestions: 4,
          maxFollowUps: 2
        }
      }
    });
    expect(service.updateStageLimits).toHaveBeenCalledWith("user_1", "sess_1", {
      stageOrder: 1,
      maxMainQuestions: 4,
      maxFollowUps: 2
    });
  });

  it("writes proper SSE headers and token events on POST respond", async () => {
    const sessionDto = makeSessionDto();
    const service = {
      streamTurn: vi.fn().mockImplementation(async ({ onEvent }) => {
        onEvent({
          type: "meta",
          sessionId: "sess_1",
          stageOrder: 1,
          turnKind: "FOLLOW_UP",
          readyToFinish: false
        });
        onEvent({ type: "token", delta: "Tell me more." });
        onEvent({
          type: "done",
          session: sessionDto,
          latestMessage: null,
          readyToFinish: false
        });
        return { session: sessionDto, latestMessage: null, readyToFinish: false };
      })
    } as unknown as InterviewService;

    const controller = new InterviewController(service);
    const { res, headers, chunks } = makeMockSseResponse();

    await controller.respond(
      { userId: "user_1", email: "demo@careeros.dev", name: "Cuong Pham" },
      "sess_1",
      { action: "answer", content: "I built the dynamic form engine." },
      res
    );

    expect(headers["Content-Type"]).toBe("text/event-stream; charset=utf-8");
    expect(headers["Cache-Control"]).toBe("no-cache, no-transform");
    expect(chunks.join("")).toContain("event: meta");
    expect(chunks.join("")).toContain("Tell me more.");
    expect(chunks.join("")).toContain("event: done");
    expect(res.end).toHaveBeenCalledTimes(1);
  });

  it("forwards preferredNextTurnKind from POST respond body to streamTurn", async () => {
    const sessionDto = makeSessionDto();
    const streamTurn = vi.fn().mockResolvedValue({
      session: sessionDto,
      latestMessage: null,
      readyToFinish: false
    });
    const controller = new InterviewController({ streamTurn } as unknown as InterviewService);
    const { res } = makeMockSseResponse();

    await controller.respond(
      { userId: "user_1", email: "demo@careeros.dev", name: "Cuong Pham" },
      "sess_1",
      {
        action: "answer",
        preferredNextTurnKind: "MAIN",
        content: "My architecture experience includes Next.js and NestJS."
      },
      res
    );

    expect(streamTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        input: {
          action: "answer",
          preferredNextTurnKind: "MAIN",
          content: "My architecture experience includes Next.js and NestJS."
        }
      })
    );
  });

  it("rethrows InterviewServiceError before SSE headers flush when session is missing", async () => {
    const service = {
      streamTurn: vi
        .fn()
        .mockRejectedValue(
          new InterviewServiceError("INTERVIEW_NOT_FOUND", "Interview session not found", 404)
        )
    } as unknown as InterviewService;

    const controller = new InterviewController(service);
    const { res } = makeMockSseResponse();

    await expect(
      controller.respond(
        { userId: "user_1", email: "demo@careeros.dev", name: "Cuong Pham" },
        "missing",
        { action: "skip" },
        res
      )
    ).rejects.toMatchObject({ code: "INTERVIEW_NOT_FOUND", statusCode: 404 });
    expect(res.flushHeaders).not.toHaveBeenCalled();
  });

  it("returns 504 GatewayTimeoutException on upstream TimeoutError when client is still connected", async () => {
    const service = {
      streamTurn: vi
        .fn()
        .mockRejectedValue(Object.assign(new Error("AI request timed out"), { name: "TimeoutError" }))
    } as unknown as InterviewService;

    const controller = new InterviewController(service);
    const { res } = makeMockSseResponse();

    await expect(
      controller.respond(
        { userId: "user_1", email: "demo@careeros.dev", name: "Cuong Pham" },
        "sess_1",
        { action: "skip" },
        res
      )
    ).rejects.toMatchObject({ status: 504 });
  });

  it("streams score-stream SSE status and completed events cleanly", async () => {
    const service = {
      subscribeScoreEvents: vi.fn().mockImplementation(async ({ onEvent }) => {
        onEvent({ type: "status", sessionId: "sess_1", scorecardStatus: "PROCESSING" });
        onEvent({
          type: "completed",
          sessionId: "sess_1",
          scorecardStatus: "COMPLETED"
        });
      })
    } as unknown as InterviewService;

    const controller = new InterviewController(service);
    const { res, headers, chunks } = makeMockSseResponse();

    await controller.scoreStream(
      { userId: "user_1", email: "demo@careeros.dev", name: "Cuong Pham" },
      "sess_1",
      res
    );

    expect(headers["Content-Type"]).toBe("text/event-stream; charset=utf-8");
    expect(chunks.join("")).toContain("event: status");
    expect(chunks.join("")).toContain("event: completed");
    expect(res.end).toHaveBeenCalledTimes(1);
  });

  it("transcribes valid uploaded audio via POST /interviews/:id/transcribe", async () => {
    const service = {
      transcribeAudio: vi.fn().mockResolvedValue({
        transcript: "Em dùng Prisma và Redis cho hệ thống này.",
        provider: "gemini"
      })
    } as unknown as InterviewService;

    const controller = new InterviewController(service);
    const user = { userId: "user_1", email: "demo@careeros.dev", name: "Cuong Pham" };
    const fakeFile = {
      buffer: Buffer.from("fake-webm-audio"),
      mimetype: "audio/webm;codecs=opus",
      size: 15
    } as Express.Multer.File;

    const result = await controller.transcribe(user, "sess_1", fakeFile);

    expect(result).toEqual({
      transcript: "Em dùng Prisma và Redis cho hệ thống này.",
      provider: "gemini"
    });
    expect(service.transcribeAudio).toHaveBeenCalledWith({
      userId: "user_1",
      sessionId: "sess_1",
      buffer: fakeFile.buffer,
      mimeType: "audio/webm"
    });
  });

  it("rejects missing or empty audio file with 400 AUDIO_FILE_REQUIRED", async () => {
    const service = {
      transcribeAudio: vi.fn()
    } as unknown as InterviewService;

    const controller = new InterviewController(service);
    const user = { userId: "user_1", email: "demo@careeros.dev", name: "Cuong Pham" };

    await expect(controller.transcribe(user, "sess_1", undefined)).rejects.toMatchObject({
      status: 400
    });
    expect(service.transcribeAudio).not.toHaveBeenCalled();
  });

  it("rejects unsupported audio MIME type with 400 AUDIO_UNSUPPORTED_MIME", async () => {
    const service = {
      transcribeAudio: vi.fn()
    } as unknown as InterviewService;

    const controller = new InterviewController(service);
    const user = { userId: "user_1", email: "demo@careeros.dev", name: "Cuong Pham" };
    const invalidFile = {
      buffer: Buffer.from("not-audio"),
      mimetype: "application/pdf",
      size: 9
    } as Express.Multer.File;

    await expect(controller.transcribe(user, "sess_1", invalidFile)).rejects.toMatchObject({
      status: 400
    });
    expect(service.transcribeAudio).not.toHaveBeenCalled();
  });

  it("returns 504 GatewayTimeoutException when audio transcription times out", async () => {
    const service = {
      transcribeAudio: vi
        .fn()
        .mockRejectedValue(Object.assign(new Error("AI request timed out"), { name: "TimeoutError" }))
    } as unknown as InterviewService;

    const controller = new InterviewController(service);
    const user = { userId: "user_1", email: "demo@careeros.dev", name: "Cuong Pham" };
    const fakeFile = {
      buffer: Buffer.from("fake-webm-audio"),
      mimetype: "audio/webm",
      size: 15
    } as Express.Multer.File;

    await expect(controller.transcribe(user, "sess_1", fakeFile)).rejects.toMatchObject({
      status: 504
    });
  });
});
