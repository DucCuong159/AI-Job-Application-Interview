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
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import {
  type CreateQuestionInput,
  createQuestionSchema,
  INTERVIEW_AUDIO_MAX_BYTES,
  interviewLanguageSchema,
  type ListQuestionsQueryInput,
  listQuestionsQuerySchema,
  type PracticeQuestionInput,
  practiceQuestionSchema,
  type UpdateQuestionInput,
  updateQuestionSchema,
} from "@career-os/shared";
import {
  CurrentUser,
  OptionalCurrentUser,
  type AuthenticatedUserContext,
} from "../../common/decorators/current-user.decorator";
import { RateLimit } from "../../common/decorators/rate-limit.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { OptionalJwtAuthGuard } from "../../common/guards/optional-jwt-auth.guard";
import { RedisRateLimitGuard } from "../../common/guards/redis-rate-limit.guard";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { SpeechServiceError } from "../speech/speech.service";
import {
  QuestionBankService,
  QuestionBankServiceError,
} from "./question-bank.service";

function isTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === "AbortError" ||
    error.name === "TimeoutError" ||
    error.name === "RequestTimeoutError" ||
    error.name === "APIConnectionTimeoutError"
  );
}

function rethrowMapped(error: unknown, logger: Logger, fallbackMsg: string): never {
  if (error instanceof QuestionBankServiceError) {
    throw new HttpException(
      { error: { code: error.code, message: error.message } },
      error.statusCode,
    );
  }
  if (error instanceof SpeechServiceError) {
    throw new HttpException(
      { error: { code: error.code, message: error.message } },
      error.statusCode,
    );
  }
  if (error instanceof HttpException) {
    throw error;
  }
  const message = error instanceof Error ? error.message : String(error);
  logger.error(`${fallbackMsg}: ${message}`);
  if (isTimeoutError(error)) {
    throw new GatewayTimeoutException({
      error: {
        code: "AI_PROVIDER_TIMEOUT",
        message: "AI request timed out. Please try again.",
      },
    });
  }
  throw new BadGatewayException({
    error: { code: "AI_PROVIDER_ERROR", message: fallbackMsg },
  });
}

@Controller("questions")
export class QuestionBankController {
  private readonly logger = new Logger(QuestionBankController.name);

  constructor(
    @Inject(QuestionBankService)
    private readonly service: QuestionBankService,
  ) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard, RedisRateLimitGuard)
  @RateLimit({ limit: 120, windowSec: 60, prefix: "questions-list" })
  async list(
    @Query(new ZodValidationPipe(listQuestionsQuerySchema, "Invalid question query"))
    query: ListQuestionsQueryInput,
    @OptionalCurrentUser() user: AuthenticatedUserContext | undefined,
  ) {
    return this.service.list(query, user?.userId);
  }

  @Post("transcribe")
  @UseGuards(JwtAuthGuard, RedisRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @RateLimit({ limit: 30, windowSec: 600, prefix: "questions-transcribe" })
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
      (rawLanguage ?? "VI").trim().toUpperCase(),
    );
    const language = parsedLang.success ? parsedLang.data : "VI";

    try {
      return await this.service.transcribeAudio({
        buffer: file.buffer,
        mimeType: file.mimetype,
        language,
      });
    } catch (error) {
      rethrowMapped(error, this.logger, "Failed to transcribe practice audio.");
    }
  }

  @Post()
  @UseGuards(JwtAuthGuard, RedisRateLimitGuard)
  @HttpCode(HttpStatus.CREATED)
  @RateLimit({ limit: 20, windowSec: 3600, prefix: "questions-create" })
  async create(
    @CurrentUser() user: AuthenticatedUserContext,
    @Body(new ZodValidationPipe(createQuestionSchema, "Invalid question input"))
    body: CreateQuestionInput,
  ) {
    const question = await this.service.create(user.userId, body);
    return { question };
  }

  @Get(":id")
  @UseGuards(OptionalJwtAuthGuard, RedisRateLimitGuard)
  @RateLimit({ limit: 120, windowSec: 60, prefix: "questions-detail" })
  async getById(
    @Param("id") id: string,
    @OptionalCurrentUser() user: AuthenticatedUserContext | undefined,
  ) {
    try {
      const question = await this.service.getById(id, user?.userId);
      return { question };
    } catch (error) {
      rethrowMapped(error, this.logger, "Failed to load question.");
    }
  }

  @Patch(":id")
  @UseGuards(JwtAuthGuard, RedisRateLimitGuard)
  @RateLimit({ limit: 60, windowSec: 3600, prefix: "questions-update" })
  async update(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateQuestionSchema, "Invalid question update"))
    body: UpdateQuestionInput,
  ) {
    try {
      const question = await this.service.update(user.userId, id, body);
      return { question };
    } catch (error) {
      rethrowMapped(error, this.logger, "Failed to update question.");
    }
  }

  @Delete(":id")
  @UseGuards(JwtAuthGuard, RedisRateLimitGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @RateLimit({ limit: 60, windowSec: 3600, prefix: "questions-delete" })
  async remove(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
  ): Promise<void> {
    try {
      await this.service.delete(user.userId, id);
    } catch (error) {
      rethrowMapped(error, this.logger, "Failed to delete question.");
    }
  }

  @Get(":id/attempts")
  @UseGuards(JwtAuthGuard, RedisRateLimitGuard)
  @RateLimit({ limit: 120, windowSec: 60, prefix: "questions-attempts" })
  async listAttempts(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
  ) {
    const attempts = await this.service.listAttempts(user.userId, id);
    return { attempts };
  }

  @Post(":id/practice")
  @UseGuards(JwtAuthGuard, RedisRateLimitGuard)
  @HttpCode(HttpStatus.OK)
  @RateLimit({ limit: 30, windowSec: 3600, prefix: "questions-practice" })
  async practice(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(practiceQuestionSchema, "Invalid practice answer"))
    body: PracticeQuestionInput,
  ) {
    try {
      return await this.service.practice(user.userId, id, body);
    } catch (error) {
      rethrowMapped(error, this.logger, "Failed to evaluate practice answer.");
    }
  }
}
