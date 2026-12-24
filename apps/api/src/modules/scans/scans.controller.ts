import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Param,
  Patch,
  PayloadTooLargeException,
  Post,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileFieldsInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import type { Request } from "express";
import { z } from "zod";
import {
  CV_MAX_FILE_BYTES,
  JD_MAX_CHARS,
  JD_MIN_CHARS,
  RATE_LIMIT_MAX_SCANS_PER_HOUR,
  createScanSchema,
  generateCoverLetterSchema,
  generateEmailSchema,
  updateCoverLetterDraftSchema,
  updateEmailDraftSchema,
  updateScanDraftSchema,
  validateTaxonomyPath,
  type GenerateCoverLetterInput,
  type GenerateEmailInput,
  type UpdateCoverLetterDraftInput,
  type UpdateEmailDraftInput,
  type UpdateScanDraftInput,
} from "@career-os/shared";
import {
  CurrentUser,
  type AuthenticatedUserContext,
} from "../../common/decorators/current-user.decorator";
import { Idempotent } from "../../common/decorators/idempotent.decorator";
import { RateLimit } from "../../common/decorators/rate-limit.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RedisRateLimitGuard } from "../../common/guards/redis-rate-limit.guard";
import { IdempotencyInterceptor } from "../../common/interceptors/idempotency.interceptor";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { CvParseError, parseCvInput, stripNullBytes } from "./cv-parser";
import type { CreateScanServiceInput, ScanService } from "./scan-service";
import { ScannerServiceError } from "./scanner-db";

export const SCAN_SERVICE_TOKEN = Symbol("SCAN_SERVICE_TOKEN");

const jdTextSchema = z
  .string()
  .trim()
  .min(
    JD_MIN_CHARS,
    `Job description must be at least ${JD_MIN_CHARS} characters`,
  )
  .max(
    JD_MAX_CHARS,
    `Job description must not exceed ${JD_MAX_CHARS} characters`,
  );

const multipartScanMetaSchema = z
  .object({
    companyName: z
      .string()
      .trim()
      .max(120, "Company name is too long")
      .optional(),
    jobTitle: z.string().trim().max(120, "Job title is too long").optional(),
    industryGroup: z.string().trim().max(80).optional(),
    discipline: z.string().trim().max(80).optional(),
    role: z.string().trim().max(80).optional(),
  })
  .superRefine((data, ctx) => {
    const hasAny = Boolean(data.industryGroup || data.discipline || data.role);
    if (!hasAny) return;
    if (!data.industryGroup) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["industryGroup"],
        message: "industryGroup is required when discipline or role is specified",
      });
      return;
    }
    if (!validateTaxonomyPath(data.industryGroup, data.discipline, data.role)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["role"],
        message: "Invalid taxonomy path (industryGroup / discipline / role)",
      });
    }
  });

interface UploadedScanFiles {
  file?: Express.Multer.File[];
  jdFile?: Express.Multer.File[];
}

function optionalFormString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const clean = stripNullBytes(value).trim();
  return clean.length > 0 ? clean : undefined;
}

function isDomainOrHttpError(error: unknown): boolean {
  if (
    error instanceof HttpException ||
    error instanceof CvParseError ||
    error instanceof ScannerServiceError
  ) {
    return true;
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return code === "P2003" || code === "P2025";
  }
  return false;
}

async function runAiStep<T>(fn: () => Promise<T>, message: string): Promise<T> {
  try {
    return await fn();
  } catch (error: unknown) {
    if (isDomainOrHttpError(error)) {
      throw error;
    }
    throw new BadGatewayException({
      error: { code: "AI_PROVIDER_ERROR", message },
    });
  }
}

async function parsePdfFileEntry(
  file: Express.Multer.File,
  fallbackName: string,
): Promise<string> {
  const parsed = await parseCvInput({
    buffer: file.buffer,
    fileName: stripNullBytes(file.originalname).trim() || fallbackName,
    mimeType: file.mimetype,
  });
  return stripNullBytes(parsed.text);
}

async function parseMultipartScanInput(
  req: Request,
  rawBody: Record<string, unknown>,
  files?: UploadedScanFiles,
): Promise<CreateScanServiceInput> {
  const contentLength = Number(req.headers["content-length"]);
  if (
    req.headers["content-length"] !== undefined &&
    Number.isFinite(contentLength) &&
    contentLength > CV_MAX_FILE_BYTES * 2 + 524_288
  ) {
    throw new PayloadTooLargeException({
      error: {
        code: "FILE_TOO_LARGE",
        message: "Uploaded payload exceeds the 10MB combined limit",
      },
    });
  }

  const meta = multipartScanMetaSchema.safeParse({
    companyName: optionalFormString(rawBody.companyName),
    jobTitle: optionalFormString(rawBody.jobTitle),
    industryGroup: optionalFormString(rawBody.industryGroup),
    discipline: optionalFormString(rawBody.discipline),
    role: optionalFormString(rawBody.role),
  });
  if (!meta.success) {
    throw new BadRequestException({
      error: {
        code: "VALIDATION_ERROR",
        message: meta.error.issues[0]?.message ?? "Invalid scan input",
      },
    });
  }

  const cvFile = files?.file?.[0];
  let resolvedCvText: string;
  if (cvFile) {
    resolvedCvText = await parsePdfFileEntry(cvFile, "cv-upload.pdf");
  } else if (
    typeof rawBody.cvText === "string" &&
    rawBody.cvText.trim().length > 0
  ) {
    const cvValidation = updateScanDraftSchema.safeParse({
      cvText: rawBody.cvText,
    });
    if (!cvValidation.success) {
      throw new BadRequestException({
        error: {
          code: "VALIDATION_ERROR",
          message:
            cvValidation.error.issues[0]?.message ?? "Invalid CV text input",
        },
      });
    }
    resolvedCvText = stripNullBytes(
      (await parseCvInput({ rawText: cvValidation.data.cvText })).text,
    );
  } else {
    throw new BadRequestException({
      error: {
        code: "MISSING_FILE",
        message: "A PDF CV file (.pdf) or CV text is required",
      },
    });
  }

  const jdFile = files?.jdFile?.[0];
  let rawJdText: string;
  if (jdFile) {
    rawJdText = await parsePdfFileEntry(jdFile, "jd-upload.pdf");
  } else if (
    typeof rawBody.jdText === "string" &&
    rawBody.jdText.trim().length > 0
  ) {
    rawJdText = stripNullBytes(rawBody.jdText);
  } else {
    throw new BadRequestException({
      error: {
        code: "VALIDATION_ERROR",
        message: "A Job Description text or PDF (.pdf) file is required",
      },
    });
  }

  const jdValidation = jdTextSchema.safeParse(rawJdText);
  if (!jdValidation.success) {
    throw new BadRequestException({
      error: {
        code: "VALIDATION_ERROR",
        message:
          jdValidation.error.issues[0]?.message ??
          "Invalid Job Description input",
      },
    });
  }

  return {
    cvText: resolvedCvText,
    jdText: jdValidation.data,
    companyName: meta.data.companyName,
    jobTitle: meta.data.jobTitle,
    industryGroup: meta.data.industryGroup ?? null,
    discipline: meta.data.discipline ?? null,
    role: meta.data.role ?? null,
  };
}

async function parseJsonScanInput(
  rawBody: Record<string, unknown>,
): Promise<CreateScanServiceInput> {
  const validated = createScanSchema.safeParse(rawBody);
  if (!validated.success) {
    throw new BadRequestException({
      error: {
        code: "VALIDATION_ERROR",
        message: validated.error.issues[0]?.message ?? "Invalid scan input",
      },
    });
  }

  const parsed = await parseCvInput({ rawText: validated.data.cvText });
  return {
    cvText: stripNullBytes(parsed.text),
    jdText: validated.data.jdText,
    companyName: validated.data.companyName || undefined,
    jobTitle: validated.data.jobTitle || undefined,
    industryGroup: validated.data.industryGroup ?? null,
    discipline: validated.data.discipline ?? null,
    role: validated.data.role ?? null,
  };
}

@Controller("scans")
@UseGuards(JwtAuthGuard, RedisRateLimitGuard)
export class ScansController {
  constructor(
    @Inject(SCAN_SERVICE_TOKEN) private readonly scanService: ScanService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthenticatedUserContext) {
    const applications = await this.scanService.listApplications(user.userId);
    return { applications };
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RateLimit({
    limit: RATE_LIMIT_MAX_SCANS_PER_HOUR,
    windowSec: 3600,
    prefix: "scans",
  })
  @Idempotent({ scope: "create-scan" })
  @UseInterceptors(
    IdempotencyInterceptor,
    FileFieldsInterceptor(
      [
        { name: "file", maxCount: 1 },
        { name: "jdFile", maxCount: 1 },
      ],
      {
        storage: memoryStorage(),
        limits: { fileSize: CV_MAX_FILE_BYTES },
      },
    ),
  )
  async create(
    @CurrentUser() user: AuthenticatedUserContext,
    @Req() req: Request,
    @UploadedFiles() files?: UploadedScanFiles,
  ) {
    const contentType = String(req.headers["content-type"] ?? "").toLowerCase();
    const rawBody = (req.body ?? {}) as Record<string, unknown>;
    const scanInput = contentType.includes("multipart/form-data")
      ? await parseMultipartScanInput(req, rawBody, files)
      : await parseJsonScanInput(rawBody);

    const application = await runAiStep(
      () => this.scanService.createScan(user.userId, scanInput),
      "AI analysis provider failed. Please try again.",
    );
    return { application };
  }

  @Get(":id")
  async detail(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
  ) {
    const application = await this.scanService.getScanDetail(user.userId, id);
    return { application };
  }

  @Patch(":id")
  async saveDraft(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateScanDraftSchema, "Invalid draft input"))
    body: UpdateScanDraftInput,
  ) {
    const application = await this.scanService.saveDraft(user.userId, id, {
      cvText: stripNullBytes(body.cvText),
    });
    return { application };
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
  ): Promise<void> {
    await this.scanService.deleteApplication(user.userId, id);
  }

  @Post(":id/rescan")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    limit: RATE_LIMIT_MAX_SCANS_PER_HOUR,
    windowSec: 3600,
    prefix: "scans",
  })
  async rescan(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateScanDraftSchema, "Invalid rescan input"))
    body: UpdateScanDraftInput,
  ) {
    const application = await runAiStep(
      () =>
        this.scanService.rescanApplication(user.userId, id, {
          cvText: stripNullBytes(body.cvText),
        }),
      "AI analysis provider failed. Please try again.",
    );
    return { application };
  }

  @Post(":id/email")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    limit: RATE_LIMIT_MAX_SCANS_PER_HOUR,
    windowSec: 3600,
    prefix: "scans",
  })
  async generateEmail(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Body(
      new ZodValidationPipe(
        generateEmailSchema,
        "Invalid email generation request",
      ),
    )
    body: GenerateEmailInput,
  ) {
    return runAiStep(
      () => this.scanService.generateEmail(user.userId, id, body.language),
      "AI email generator failed. Please try again.",
    );
  }

  @Patch(":id/email")
  async saveEmailDraft(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Body(
      new ZodValidationPipe(
        updateEmailDraftSchema,
        "Invalid email draft input",
      ),
    )
    body: UpdateEmailDraftInput,
  ) {
    return this.scanService.saveEmailDraft(user.userId, id, {
      ...body,
      recipientEmail: body.recipientEmail
        ? stripNullBytes(body.recipientEmail)
        : undefined,
      subject: stripNullBytes(body.subject),
      body: stripNullBytes(body.body),
    });
  }

  @Post(":id/cover-letter")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    limit: RATE_LIMIT_MAX_SCANS_PER_HOUR,
    windowSec: 3600,
    prefix: "scans",
  })
  async generateCoverLetter(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Body(
      new ZodValidationPipe(
        generateCoverLetterSchema,
        "Invalid cover letter generation request",
      ),
    )
    body: GenerateCoverLetterInput,
  ) {
    return runAiStep(
      () =>
        this.scanService.generateCoverLetter(user.userId, id, body.language),
      "AI cover letter generator failed. Please try again.",
    );
  }

  @Patch(":id/cover-letter")
  async saveCoverLetterDraft(
    @CurrentUser() user: AuthenticatedUserContext,
    @Param("id") id: string,
    @Body(
      new ZodValidationPipe(
        updateCoverLetterDraftSchema,
        "Invalid cover letter draft input",
      ),
    )
    body: UpdateCoverLetterDraftInput,
  ) {
    return this.scanService.saveCoverLetterDraft(user.userId, id, {
      ...body,
      content: stripNullBytes(body.content),
    });
  }
}
