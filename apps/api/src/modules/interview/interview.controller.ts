import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  GatewayTimeoutException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Logger,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import type { Response } from "express";
import {
  INTERVIEW_AUDIO_ALLOWED_MIME_TYPES,
  INTERVIEW_AUDIO_MAX_BYTES,
  createInterviewSchema,
  respondInterviewSchema,
  updateInterviewStageLimitsSchema,
  type CreateInterviewInput,
  type RespondInterviewInput,
  type UpdateInterviewStageLimitsInput
} from "@career-os/shared";
import {
  CurrentUser,
  type AuthenticatedUserContext
} from "../../common/decorators/current-user.decorator";
import { Idempotent } from "../../common/decorators/idempotent.decorator";
import { RateLimit } from "../../common/decorators/rate-limit.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RedisRateLimitGuard } from "../../common/guards/redis-rate-limit.guard";
import { IdempotencyInterceptor } from "../../common/interceptors/idempotency.interceptor";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { stripNullBytes } from "../scans/cv-parser";
import { INTERVIEW_SERVICE_TOKEN } from "./interview.constants";
import { InterviewServiceError } from "./interview-db";
import type { InterviewService } from "./interview.service";

function isDomainOrHttpError(error: unknown): boolean {
  if (error instanceof HttpException || error instanceof InterviewServiceError) {
    return true;
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return code === "P2003" || code === "P2025";
  }
  return false;
}

function isAbortOrTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  return (
    error.name === "AbortError" ||
    error.name === "TimeoutError" ||
    error.name === "ContinuationTimeoutError" ||
    error.name === "RequestTimeoutError" ||
    error.name === "APIConnectionTimeoutError"
  );
}

function initSseHeaders(res: Response): void {
  res.status(HttpStatus.OK);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
}

function writeSseEvent(res: Response, payload: unknown, eventName?: string): void {
  if (res.writableEnded || res.destroyed) {
    return;
  }
  if (eventName) {
    res.write(`event: ${eventName}\n`);
  }
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

@Controller("interviews")
@UseGuards(JwtAuthGuard, RedisRateLimitGuard)
export class InterviewController {
  private readonly logger = new Logger(InterviewController.name);

  constructor(
    @Inject(INTERVIEW_SERVICE_TOKEN)
    private readonly interviewService: InterviewService
  ) {}

  @Get("model-status")
  getModelStatus() {
    return { models: this.interviewService.getModelStatuses() };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RateLimit({ limit: 20, windowSec: 3600, prefix: "interviews-create" })
  @Idempotent({ scope: "create-interview" })
  @UseInterceptors(IdempotencyInterceptor)
  async create(
    @CurrentUser() user: AuthenticatedUserContext,
    @Body(new ZodValidationPipe(createInterviewSchema, "Invalid interview creation input"))
    body: CreateInterviewInput
  ) {
    try {
      const session = await this.interviewService.createSession(user.userId, body);
      return { session };
    } catch (error) {
      if (isDomainOrHttpError(error)) {
        throw error;
      }
      if (isAbortOrTimeoutError(error)) {
        throw new GatewayTimeoutException({
          error: {
            code: "AI_PROVIDER_TIMEOUT",
            message: "AI interviewer timed out while initializing interview session."
          }
        });
      }
      throw new BadGatewayException({
        error: {
          code: "AI_PROVIDER_ERROR",
          message: "Failed to initialize interview session with AI interviewer."
        }
      });
    }
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUserContext,
    @Query("jobApplicationId") jobApplicationId?: string,
    @Query("jobApplicationIds") jobApplicationIdsRaw?: string
  ) {
    const cleanAppId = jobApplicationId?.trim();
    const cleanAppIds = jobApplicationIdsRaw
      ?.split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
      .slice(0, 100);
    const sessions =
      cleanAppIds && cleanAppIds.length > 0
        ? await this.interviewService.listSessions(
            user.userId,
            cleanAppId ? cleanAppId : undefined,
            cleanAppIds
          )
        : await this.interviewService.listSessions(
            user.userId,
            cleanAppId ? cleanAppId : undefined
          );
    return { sessions };
  }

  @Get(":id")
  async detail(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string
  ) {
    const session = await this.interviewService.getSession(user.userId, id);
    return { session };
  }

  @Patch(":id/stage-limits")
  @RateLimit({ limit: 60, windowSec: 600, prefix: "interviews-stage-limits" })
  async updateStageLimits(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Body(
      new ZodValidationPipe(
        updateInterviewStageLimitsSchema,
        "Invalid stage turn limits payload"
      )
    )
    body: UpdateInterviewStageLimitsInput
  ) {
    const session = await this.interviewService.updateStageLimits(
      user.userId,
      id,
      body
    );
    return { session };
  }

  @Post(":id/respond")
  @RateLimit({ limit: 60, windowSec: 600, prefix: "interviews-respond" })
  async respond(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(respondInterviewSchema, "Invalid interview response payload"))
    body: RespondInterviewInput,
    @Res() res: Response
  ): Promise<void> {
    const controller = new AbortController();
    let sseStarted = false;

    const handleClose = () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    };
    res.on("close", handleClose);

    const sanitizedInput: RespondInterviewInput = {
      action: body.action,
      ...(body.preferredNextTurnKind
        ? { preferredNextTurnKind: body.preferredNextTurnKind }
        : {}),
      ...(typeof body.content === "string"
        ? { content: stripNullBytes(body.content).trim() }
        : {})
    };

    try {
      await this.interviewService.streamTurn({
        userId: user.userId,
        sessionId: id,
        input: sanitizedInput,
        signal: controller.signal,
        onEvent: (event) => {
          if (!sseStarted) {
            sseStarted = true;
            initSseHeaders(res);
          }
          writeSseEvent(res, event, event.type);
        }
      });

      if (sseStarted && !res.writableEnded) {
        res.end();
      }
    } catch (error) {
      if (controller.signal.aborted) {
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }

      if (!sseStarted) {
        res.off("close", handleClose);
        if (isDomainOrHttpError(error)) {
          throw error;
        }
        if (isAbortOrTimeoutError(error)) {
          throw new GatewayTimeoutException({
            error: {
              code: "AI_PROVIDER_TIMEOUT",
              message: "AI interviewer timed out while generating the next turn."
            }
          });
        }
        throw new BadGatewayException({
          error: {
            code: "AI_PROVIDER_ERROR",
            message: "AI interviewer failed to generate the next turn."
          }
        });
      }

      const code = isAbortOrTimeoutError(error)
        ? "AI_PROVIDER_TIMEOUT"
        : error instanceof InterviewServiceError
          ? error.code
          : "INTERVIEW_STREAM_ERROR";
      const message =
        error instanceof Error ? error.message : "Failed while streaming interview turn.";
      writeSseEvent(res, { type: "error", code, message }, "error");
      if (!res.writableEnded) {
        res.end();
      }
    } finally {
      res.off("close", handleClose);
    }
  }

  @Post(":id/messages/:messageId/hint")
  @HttpCode(HttpStatus.OK)
  @RateLimit({ limit: 30, windowSec: 3600, prefix: "interviews-hint" })
  async requestHint(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Param("messageId") messageId: string
  ) {
    try {
      const message = await this.interviewService.requestHint({
        userId: user.userId,
        sessionId: id,
        messageId
      });
      return { message };
    } catch (error) {
      if (isDomainOrHttpError(error)) {
        throw error;
      }
      if (isAbortOrTimeoutError(error)) {
        throw new GatewayTimeoutException({
          error: {
            code: "AI_PROVIDER_TIMEOUT",
            message: "AI interviewer timed out while generating coaching hint."
          }
        });
      }
      throw new BadGatewayException({
        error: {
          code: "AI_PROVIDER_ERROR",
          message: "Failed to generate interview coaching hint."
        }
      });
    }
  }

  @Post(":id/finish")
  @HttpCode(HttpStatus.ACCEPTED)
  @Idempotent({ scope: "finish-interview" })
  @UseInterceptors(IdempotencyInterceptor)
  async finish(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Body() body?: { rescore?: boolean }
  ) {
    const session = await this.interviewService.finishSession(
      user.userId,
      id,
      Boolean(body?.rescore)
    );
    return { session };
  }

  @Get(":id/score-stream")
  async scoreStream(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Res() res: Response
  ): Promise<void> {
    const controller = new AbortController();
    let sseStarted = false;

    const handleClose = () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    };
    res.on("close", handleClose);

    try {
      await this.interviewService.subscribeScoreEvents({
        userId: user.userId,
        sessionId: id,
        signal: controller.signal,
        onEvent: (event) => {
          if (!sseStarted) {
            sseStarted = true;
            initSseHeaders(res);
          }
          writeSseEvent(res, event, event.type);
        }
      });

      if (sseStarted && !res.writableEnded) {
        res.end();
      }
    } catch (error) {
      if (controller.signal.aborted) {
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }
      if (!sseStarted) {
        res.off("close", handleClose);
        throw error;
      }
      writeSseEvent(
        res,
        {
          type: "failed",
          sessionId: id,
          scorecardStatus: "FAILED",
          errorMessage: error instanceof Error ? error.message : "Score stream failed"
        },
        "failed"
      );
      if (!res.writableEnded) {
        res.end();
      }
    } finally {
      res.off("close", handleClose);
    }
  }

  @Post(":id/transcribe")
  @HttpCode(HttpStatus.OK)
  @RateLimit({ limit: 30, windowSec: 600, prefix: "interviews-transcribe" })
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      limits: { fileSize: INTERVIEW_AUDIO_MAX_BYTES }
    })
  )
  async transcribe(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @UploadedFile() file?: Express.Multer.File
  ) {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        error: {
          code: "AUDIO_FILE_REQUIRED",
          message: "Audio recording file is required."
        }
      });
    }

    const normalizedMime = (file.mimetype.split(";")[0] ?? "").trim().toLowerCase();
    const allowedMimeSet = new Set<string>(INTERVIEW_AUDIO_ALLOWED_MIME_TYPES);
    if (!allowedMimeSet.has(normalizedMime)) {
      throw new BadRequestException({
        error: {
          code: "AUDIO_UNSUPPORTED_MIME",
          message: `Unsupported audio format (${normalizedMime || "unknown"}).`
        }
      });
    }

    try {
      return await this.interviewService.transcribeAudio({
        userId: user.userId,
        sessionId: id,
        buffer: file.buffer,
        mimeType: normalizedMime
      });
    } catch (error) {
      if (isDomainOrHttpError(error)) {
        throw error;
      }
      const errorMessage = error instanceof Error ? error.message : String(error);
      this.logger.error(`Audio transcription failed for session ${id}: ${errorMessage}`);
      if (isAbortOrTimeoutError(error)) {
        throw new GatewayTimeoutException({
          error: {
            code: "AI_PROVIDER_TIMEOUT",
            message: "AI transcriber timed out while converting speech to text."
          }
        });
      }
      throw new BadGatewayException({
        error: {
          code: "AI_PROVIDER_ERROR",
          message: "Failed to transcribe interview audio."
        }
      });
    }
  }

  @Post(":id/abort")
  @HttpCode(HttpStatus.OK)
  async abort(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string
  ) {
    const session = await this.interviewService.abortSession(user.userId, id);
    return { session };
  }
}
