import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  type CreateQuestionInput,
  type InterviewLanguage,
  type ListQuestionsQueryInput,
  type PracticeQuestionInput,
  type QuestionBankItemDto,
  type QuestionBankListResponseDto,
  type QuestionPracticeAttemptDto,
  questionPracticeFeedbackSchema,
  type TranscribeInterviewResponse,
  type UpdateQuestionInput,
} from "@career-os/shared";
import { PrismaService } from "../prisma/prisma.service";
import { SpeechService, type SpeechServicePort } from "../speech/speech.service";
import { buildQuestionBankWhere } from "./question-bank-query";
import {
  QUESTION_PRACTICE_AI_PROVIDER_TOKEN,
  type QuestionPracticeAiProvider,
} from "./question-practice-ai.provider";

export class QuestionBankServiceError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode: number) {
    super(message);
    this.name = "QuestionBankServiceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

const QUESTION_SELECT = {
  id: true,
  slug: true,
  questionText: true,
  language: true,
  level: true,
  difficulty: true,
  isGeneral: true,
  industryGroup: true,
  discipline: true,
  role: true,
  companyName: true,
  tagsJson: true,
  practiceCount: true,
  createdById: true,
  createdBy: { select: { name: true } },
  createdAt: true,
  updatedAt: true,
} as const;

type SelectedQuestion = Prisma.InterviewQuestionGetPayload<{
  select: typeof QUESTION_SELECT;
}>;

const ATTEMPT_SELECT = {
  id: true,
  questionId: true,
  jobApplicationId: true,
  jobApplication: { select: { companyName: true, jobTitle: true } },
  answerText: true,
  scoreOutOf10: true,
  feedbackJson: true,
  provider: true,
  createdAt: true,
} as const;

type SelectedAttempt = Prisma.QuestionPracticeAttemptGetPayload<{
  select: typeof ATTEMPT_SELECT;
}>;

function parseStringArray(raw: Prisma.JsonValue | null): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string");
}

function mapQuestion(
  row: SelectedQuestion,
  viewerUserId?: string,
): QuestionBankItemDto {
  return {
    id: row.id,
    slug: row.slug,
    questionText: row.questionText,
    language: row.language,
    level: row.level,
    difficulty: row.difficulty,
    isGeneral: row.isGeneral,
    industryGroup: row.industryGroup,
    discipline: row.discipline,
    role: row.role,
    companyName: row.companyName,
    tags: parseStringArray(row.tagsJson),
    practiceCount: row.practiceCount,
    isOwner: Boolean(viewerUserId && row.createdById === viewerUserId),
    createdByName: row.createdBy?.name ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapAttempt(row: SelectedAttempt): QuestionPracticeAttemptDto {
  const parsedFeedback = questionPracticeFeedbackSchema.safeParse(row.feedbackJson);
  const feedback = parsedFeedback.success
    ? parsedFeedback.data
    : {
        scoreOutOf10: row.scoreOutOf10,
        strengths: [],
        blindSpots: [],
        optimalAnswer: "",
        followUpTip: "",
      };

  return {
    id: row.id,
    questionId: row.questionId,
    jobApplicationId: row.jobApplicationId,
    companyName: row.jobApplication?.companyName ?? null,
    jobTitle: row.jobApplication?.jobTitle ?? null,
    answerText: row.answerText,
    scoreOutOf10: row.scoreOutOf10,
    feedback,
    provider: row.provider,
    createdAt: row.createdAt.toISOString(),
  };
}

function buildQuestionSlug(text: string): string {
  const base = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return `${base || "question"}-${randomUUID().slice(0, 8)}`;
}

@Injectable()
export class QuestionBankService {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @Inject(QUESTION_PRACTICE_AI_PROVIDER_TOKEN)
    private readonly aiProvider: QuestionPracticeAiProvider,
    @Inject(SpeechService)
    private readonly speechService: SpeechServicePort,
  ) {}

  async list(
    query: ListQuestionsQueryInput,
    viewerUserId?: string,
  ): Promise<QuestionBankListResponseDto> {
    const where = buildQuestionBankWhere(query);
    const orderBy: Prisma.InterviewQuestionOrderByWithRelationInput[] =
      query.sort === "newest"
        ? [{ createdAt: "desc" }, { id: "desc" }]
        : [{ practiceCount: "desc" }, { createdAt: "desc" }, { id: "desc" }];

    const skip = (query.page - 1) * query.limit;

    const [rows, total] = await Promise.all([
      this.prisma.interviewQuestion.findMany({
        relationLoadStrategy: "join",
        where,
        orderBy,
        skip,
        take: query.limit,
        select: QUESTION_SELECT,
      }),
      this.prisma.interviewQuestion.count({ where }),
    ]);

    return {
      items: rows.map((row) => mapQuestion(row, viewerUserId)),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
    };
  }

  async getById(id: string, viewerUserId?: string): Promise<QuestionBankItemDto> {
    const row = await this.prisma.interviewQuestion.findUnique({
      relationLoadStrategy: "join",
      where: { id },
      select: QUESTION_SELECT,
    });
    if (!row) {
      throw new QuestionBankServiceError(
        "QUESTION_NOT_FOUND",
        "Question not found",
        404,
      );
    }
    return mapQuestion(row, viewerUserId);
  }

  async create(
    userId: string,
    dto: CreateQuestionInput,
  ): Promise<QuestionBankItemDto> {
    const created = await this.prisma.interviewQuestion.create({
      relationLoadStrategy: "join",
      data: {
        slug: buildQuestionSlug(dto.questionText),
        questionText: dto.questionText,
        language: dto.language,
        level: dto.level,
        difficulty: dto.difficulty,
        isGeneral: dto.isGeneral,
        industryGroup: dto.isGeneral ? null : dto.industryGroup,
        discipline: dto.isGeneral ? null : dto.discipline,
        role: dto.isGeneral ? null : dto.role,
        companyName: dto.companyName,
        tagsJson: dto.tags,
        createdById: userId,
      },
      select: QUESTION_SELECT,
    });
    return mapQuestion(created, userId);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateQuestionInput,
  ): Promise<QuestionBankItemDto> {
    const existing = await this.prisma.interviewQuestion.findUnique({
      where: { id },
      select: { id: true, createdById: true },
    });
    if (!existing) {
      throw new QuestionBankServiceError("QUESTION_NOT_FOUND", "Question not found", 404);
    }
    if (!existing.createdById || existing.createdById !== userId) {
      throw new QuestionBankServiceError(
        "QUESTION_FORBIDDEN",
        "Only the author can edit this question",
        403,
      );
    }

    const updated = await this.prisma.interviewQuestion.update({
      relationLoadStrategy: "join",
      where: { id },
      data: {
        questionText: dto.questionText,
        language: dto.language,
        level: dto.level,
        difficulty: dto.difficulty,
        isGeneral: dto.isGeneral,
        industryGroup: dto.isGeneral ? null : dto.industryGroup,
        discipline: dto.isGeneral ? null : dto.discipline,
        role: dto.isGeneral ? null : dto.role,
        companyName: dto.companyName,
        tagsJson: dto.tags,
      },
      select: QUESTION_SELECT,
    });
    return mapQuestion(updated, userId);
  }

  async delete(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.interviewQuestion.findUnique({
      where: { id },
      select: { id: true, createdById: true },
    });
    if (!existing) {
      throw new QuestionBankServiceError("QUESTION_NOT_FOUND", "Question not found", 404);
    }
    if (!existing.createdById || existing.createdById !== userId) {
      throw new QuestionBankServiceError(
        "QUESTION_FORBIDDEN",
        "Only the author can delete this question",
        403,
      );
    }
    try {
      await this.prisma.interviewQuestion.delete({ where: { id } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        throw new QuestionBankServiceError("QUESTION_NOT_FOUND", "Question not found", 404);
      }
      throw error;
    }
  }

  async listAttempts(
    userId: string,
    questionId: string,
  ): Promise<QuestionPracticeAttemptDto[]> {
    const rows = await this.prisma.questionPracticeAttempt.findMany({
      relationLoadStrategy: "join",
      where: { userId, questionId },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: ATTEMPT_SELECT,
    });
    return rows.map(mapAttempt);
  }

  async practice(
    userId: string,
    questionId: string,
    dto: PracticeQuestionInput,
  ): Promise<{ attempt: QuestionPracticeAttemptDto; practiceCount: number }> {
    const question = await this.prisma.interviewQuestion.findUnique({
      where: { id: questionId },
      select: {
        id: true,
        questionText: true,
        language: true,
        level: true,
      },
    });
    if (!question) {
      throw new QuestionBankServiceError("QUESTION_NOT_FOUND", "Question not found", 404);
    }

    let cvContext: string | undefined;
    let jdContext: string | undefined;
    let companyName: string | null = null;
    let jobTitle: string | null = null;
    let linkedAppId: string | null = null;

    if (dto.jobApplicationId) {
      const app = await this.prisma.jobApplication.findFirst({
        where: { id: dto.jobApplicationId, userId },
        select: {
          id: true,
          companyName: true,
          jobTitle: true,
          cvTextSnapshot: true,
          scannedCvText: true,
          jdText: true,
        },
      });
      if (!app) {
        throw new QuestionBankServiceError(
          "JOB_APPLICATION_NOT_FOUND",
          "Selected job application not found",
          404,
        );
      }
      linkedAppId = app.id;
      companyName = app.companyName;
      jobTitle = app.jobTitle;
      cvContext = app.cvTextSnapshot.trim() || app.scannedCvText.trim();
      jdContext = app.jdText.trim();
    }

    const feedback = await this.aiProvider.evaluate({
      questionText: question.questionText,
      language: question.language,
      level: question.level,
      answerText: dto.answerText,
      cvContext,
      jdContext,
      companyName,
      jobTitle,
    });

    try {
      const { createdAttempt, updatedQuestion } = await this.prisma.$transaction(
        async (tx) => {
          const createdAttempt = await tx.questionPracticeAttempt.create({
            relationLoadStrategy: "join",
            data: {
              questionId: question.id,
              userId,
              jobApplicationId: linkedAppId,
              answerText: dto.answerText,
              scoreOutOf10: feedback.scoreOutOf10,
              feedbackJson: feedback as unknown as Prisma.InputJsonValue,
              provider: this.aiProvider.mode,
            },
            select: ATTEMPT_SELECT,
          });

          const updatedQuestion = await tx.interviewQuestion.update({
            where: { id: question.id },
            data: { practiceCount: { increment: 1 } },
            select: { practiceCount: true },
          });

          return { createdAttempt, updatedQuestion };
        },
      );

      return {
        attempt: mapAttempt(createdAttempt),
        practiceCount: updatedQuestion.practiceCount,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2025") {
          throw new QuestionBankServiceError("QUESTION_NOT_FOUND", "Question not found", 404);
        }
        if (error.code === "P2003") {
          const field = String(error.meta?.field_name ?? "");
          if (field.includes("jobApplicationId")) {
            throw new QuestionBankServiceError(
              "JOB_APPLICATION_NOT_FOUND",
              "Selected job application not found",
              404,
            );
          }
          throw new QuestionBankServiceError("QUESTION_NOT_FOUND", "Question not found", 404);
        }
      }
      throw error;
    }
  }

  async transcribeAudio(params: {
    buffer: Buffer;
    mimeType: string;
    language: InterviewLanguage;
  }): Promise<TranscribeInterviewResponse> {
    return this.speechService.transcribeAudio(params);
  }
}
