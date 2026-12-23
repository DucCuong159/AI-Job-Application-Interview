import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Delete,
  GatewayTimeoutException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Logger,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { memoryStorage } from "multer";
import {
  createDebriefSchema,
  INTERVIEW_AUDIO_MAX_BYTES,
  interviewLanguageSchema,
  vaultQuerySchema,
  type CreateDebriefInput,
  type VaultQueryInput,
} from "@career-os/shared";
import {
  CurrentUser,
  type AuthenticatedUserContext,
} from "../../common/decorators/current-user.decorator";
import { RateLimit } from "../../common/decorators/rate-limit.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RedisRateLimitGuard } from "../../common/guards/redis-rate-limit.guard";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { SpeechServiceError } from "../speech/speech.service";
import { DebriefService, DebriefServiceError } from "./debrief.service";

function isDomainOrHttpError(error: unknown): boolean {
  return (
    error instanceof HttpException ||
    error instanceof DebriefServiceError ||
    error instanceof SpeechServiceError
  );
}

function isAbortOrTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === "AbortError" ||
    error.name === "TimeoutError" ||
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

function writeSseEvent(res: Response, eventName: string, payload: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

@Controller("debriefs")
@UseGuards(JwtAuthGuard, RedisRateLimitGuard)
export class DebriefController {
  private readonly logger = new Logger(DebriefController.name);

  constructor(
    @Inject(DebriefService)
    private readonly debriefService: DebriefService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit({ limit: 20, windowSec: 3600, prefix: "debriefs-create" })
  async create(
    @CurrentUser() user: AuthenticatedUserContext,
    @Body(new ZodValidationPipe(createDebriefSchema, "Invalid debrief input"))
    body: CreateDebriefInput,
  ) {
    const debrief = await this.debriefService.create(user.userId, body);
    return { debrief };
  }

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUserContext,
    @Query("jobApplicationId") jobApplicationId?: string,
  ) {
    const cleanAppId = jobApplicationId?.trim();
    if (!cleanAppId) {
      throw new BadRequestException({
        error: {
          code: "JOB_APPLICATION_ID_REQUIRED",
          message: "jobApplicationId query parameter is required.",
        },
      });
    }
    const debriefs = await this.debriefService.listByApplication(user.userId, cleanAppId);
    return { debriefs };
  }

  @Get("vault")
  async getVault(
    @CurrentUser() user: AuthenticatedUserContext,
    @Query(new ZodValidationPipe(vaultQuerySchema, "Invalid vault query"))
    query: VaultQueryInput,
  ) {
    const vault = await this.debriefService.getVault(user.userId, query);
    return { vault };
  }

  @Post("transcribe")
  @HttpCode(HttpStatus.OK)
  @RateLimit({ limit: 30, windowSec: 600, prefix: "debriefs-transcribe" })
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      limits: { fileSize: INTERVIEW_AUDIO_MAX_BYTES },
    }),
  )
  async transcribe(
    @Body("language") rawLanguage?: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException({
        error: {
          code: "AUDIO_FILE_REQUIRED",
          message: "Audio recording file is required.",
        },
      });
    }
    const parsedLang = interviewLanguageSchema.safeParse(
      (rawLanguage ?? "EN").trim().toUpperCase(),
    );
    const language = parsedLang.success ? parsedLang.data : "EN";

    try {
      return await this.debriefService.transcribeAudio({
        buffer: file.buffer,
        mimeType: file.mimetype,
        language,
      });
    } catch (error) {
      if (isDomainOrHttpError(error)) {
        if (error instanceof SpeechServiceError) {
          throw new HttpException(
            { error: { code: error.code, message: error.message } },
            error.statusCode,
          );
        }
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Debrief audio transcription failed: ${message}`);
      if (isAbortOrTimeoutError(error)) {
        throw new GatewayTimeoutException({
          error: {
            code: "AI_PROVIDER_TIMEOUT",
            message: "AI transcriber timed out while converting speech to text.",
          },
        });
      }
      throw new BadGatewayException({
        error: {
          code: "AI_PROVIDER_ERROR",
          message: "Failed to transcribe debrief audio.",
        },
      });
    }
  }

  @Get(":id")
  async getById(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
  ) {
    const debrief = await this.debriefService.getById(user.userId, id);
    return { debrief };
  }

  @Get(":id/stream")
  async stream(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Res() res: Response,
  ): Promise<void> {
    const controller = new AbortController();
    const onClose = () => controller.abort();
    res.on("close", onClose);

    try {
      await this.debriefService.subscribeDebriefEvents(
        user.userId,
        id,
        (event) => {
          writeSseEvent(res, event.type, event);
        },
        controller.signal,
        () => initSseHeaders(res),
      );
    } catch (error) {
      if (isDomainOrHttpError(error)) {
        if (!res.headersSent) {
          throw error;
        }
      } else {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Debrief stream error for ${id}: ${message}`);
      }
    } finally {
      res.off("close", onClose);
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
    }
  }

  @Post(":id/retry")
  @HttpCode(HttpStatus.ACCEPTED)
  @RateLimit({ limit: 20, windowSec: 3600, prefix: "debriefs-retry" })
  async retry(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
  ) {
    const debrief = await this.debriefService.retry(user.userId, id);
    return { debrief };
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
  ): Promise<void> {
    await this.debriefService.delete(user.userId, id);
  }
}
