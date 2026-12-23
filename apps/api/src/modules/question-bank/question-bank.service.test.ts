import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import type { PrismaService } from "../prisma/prisma.service";
import type { SpeechServicePort } from "../speech/speech.service";
import type { QuestionPracticeAiProvider } from "./question-practice-ai.provider";
import { QuestionBankService } from "./question-bank.service";

function makeRow(overrides: Record<string, unknown> = {}) {
  const now = new Date("2026-12-23T00:00:00.000Z");
  return {
    id: "q_1",
    slug: "q-react-1",
    questionTextVi: "Cơ chế reconciliation trong React hoạt động như thế nào?",
    questionTextEn: "How does React reconciliation work?",
    roundType: "SPECIALIST_TECHNICAL" as const,
    level: "MID" as const,
    difficulty: "MEDIUM" as const,
    isGeneral: false,
    industryGroup: "it",
    discipline: "software_engineering",
    role: "frontend_developer",
    companyName: "Viettel IDC",
    tagsJson: ["React"],
    practiceCount: 10,
    createdById: "user_1",
    createdBy: { name: "Cuong Pham" },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeAiMock(overrides: Partial<QuestionPracticeAiProvider> = {}): QuestionPracticeAiProvider {
  return {
    mode: "mock",
    evaluate: vi.fn(),
    translateQuestion: vi.fn(async ({ text, targetLanguage }) =>
      `${targetLanguage === "EN" ? "[EN]" : "[VI]"} ${text}`,
    ),
    ...overrides,
  };
}

describe("QuestionBankService", () => {
  it("lists paginated questions with isOwner flag", async () => {
    const prisma = {
      interviewQuestion: {
        findMany: vi.fn().mockResolvedValue([makeRow({ createdById: "user_1" }), makeRow({ id: "q_2", createdById: null })]),
        count: vi.fn().mockResolvedValue(2),
      },
    } as unknown as PrismaService;
    const ai = makeAiMock();
    const speech: SpeechServicePort = { transcribeAudio: vi.fn() };

    const service = new QuestionBankService(prisma, ai, speech);
    const result = await service.list(
      { includeGeneral: false, sort: "popular", page: 1, limit: 20 },
      "user_1",
    );

    expect(result.total).toBe(2);
    expect(result.totalPages).toBe(1);
    expect(result.items[0]?.isOwner).toBe(true);
    expect(result.items[1]?.isOwner).toBe(false);
  });

  it("auto-translates the missing language on create, skips AI when both provided, and falls back gracefully on translation error", async () => {
    const createMock = vi.fn().mockImplementation(async ({ data }) =>
      makeRow({
        questionTextVi: data.questionTextVi,
        questionTextEn: data.questionTextEn,
      }),
    );
    const prisma = {
      interviewQuestion: { create: createMock },
    } as unknown as PrismaService;
    const translateMock = vi.fn(async ({ targetLanguage }: { text: string; targetLanguage: string }) =>
      targetLanguage === "EN" ? "Translated EN question?" : "Câu hỏi VI đã dịch?",
    );
    const service = new QuestionBankService(
      prisma,
      makeAiMock({ translateQuestion: translateMock }),
      { transcribeAudio: vi.fn() },
    );

    // 1. VI-only -> auto-translates EN
    await service.create("user_1", {
      questionTextVi: "Bạn tối ưu React như thế nào?",
      roundType: "SPECIALIST_TECHNICAL",
      level: "MID",
      difficulty: "MEDIUM",
      isGeneral: true,
      industryGroup: null,
      discipline: null,
      role: null,
      companyName: null,
      tags: [],
    });
    expect(translateMock).toHaveBeenCalledWith({
      text: "Bạn tối ưu React như thế nào?",
      sourceLanguage: "VI",
      targetLanguage: "EN",
    });
    expect(createMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          questionTextVi: "Bạn tối ưu React như thế nào?",
          questionTextEn: "Translated EN question?",
        }),
      }),
    );

    // 2. EN-only -> auto-translates VI
    await service.create("user_1", {
      questionTextEn: "How do you optimize React rendering?",
      roundType: "HR_SCREENING",
      level: "MID",
      difficulty: "MEDIUM",
      isGeneral: true,
      industryGroup: null,
      discipline: null,
      role: null,
      companyName: null,
      tags: [],
    });
    expect(translateMock).toHaveBeenCalledWith({
      text: "How do you optimize React rendering?",
      sourceLanguage: "EN",
      targetLanguage: "VI",
    });

    // 3. Both provided -> skips AI completely
    translateMock.mockClear();
    await service.create("user_1", {
      questionTextVi: "Câu hỏi tiếng Việt đầy đủ?",
      questionTextEn: "Full English question text?",
      roundType: "CEO_EXECUTIVE",
      level: "MID",
      difficulty: "MEDIUM",
      isGeneral: true,
      industryGroup: null,
      discipline: null,
      role: null,
      companyName: null,
      tags: [],
    });
    expect(translateMock).not.toHaveBeenCalled();

    // 4. Translation error -> graceful fallback to source text
    translateMock.mockRejectedValueOnce(new Error("Gemini timeout"));
    await service.create("user_1", {
      questionTextVi: "Câu hỏi dự phòng khi AI lỗi?",
      roundType: "OFFER_NEGOTIATION",
      level: "MID",
      difficulty: "MEDIUM",
      isGeneral: true,
      industryGroup: null,
      discipline: null,
      role: null,
      companyName: null,
      tags: [],
    });
    expect(createMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          questionTextVi: "Câu hỏi dự phòng khi AI lỗi?",
          questionTextEn: "Câu hỏi dự phòng khi AI lỗi?",
        }),
      }),
    );
  });

  it("forbids updating or deleting another user's or seeded question", async () => {
    const prisma = {
      interviewQuestion: {
        findUnique: vi.fn().mockResolvedValue(makeRow({ createdById: "other_user" })),
      },
    } as unknown as PrismaService;
    const service = new QuestionBankService(prisma, makeAiMock(), { transcribeAudio: vi.fn() });
    await expect(service.delete("user_1", "q_1")).rejects.toMatchObject({
      code: "QUESTION_FORBIDDEN",
      statusCode: 403,
    });
    await expect(
      service.update("user_1", "q_1", {
        questionTextVi: "Updated VI question text here?",
      }),
    ).rejects.toMatchObject({
      code: "QUESTION_FORBIDDEN",
      statusCode: 403,
    });
  });

  it("saves practice attempt in requested language and increments practiceCount atomically inside $transaction", async () => {
    const now = new Date("2026-12-23T01:00:00.000Z");
    const tx = {
      questionPracticeAttempt: {
        create: vi.fn().mockResolvedValue({
          id: "att_1",
          questionId: "q_1",
          language: "EN",
          jobApplicationId: "app_1",
          jobApplication: { companyName: "Takumi", jobTitle: "FE" },
          answerText: "I profile rendering first then virtualize.",
          scoreOutOf10: 8,
          feedbackJson: {
            scoreOutOf10: 8,
            strengths: ["Measured first"],
            blindSpots: ["Mention keys"],
            optimalAnswer: "Profile, virtualize, measure.",
            followUpTip: "Discuss memoization trade-offs.",
          },
          provider: "mock",
          createdAt: now,
        }),
      },
      interviewQuestion: {
        update: vi.fn().mockResolvedValue({ practiceCount: 11 }),
      },
    };
    const prisma = {
      interviewQuestion: {
        findUnique: vi.fn().mockResolvedValue(makeRow()),
      },
      jobApplication: {
        findFirst: vi.fn().mockResolvedValue({
          id: "app_1",
          companyName: "Takumi",
          jobTitle: "FE",
          cvTextSnapshot: "CV text",
          scannedCvText: "CV text",
          jdText: "JD text",
        }),
      },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    } as unknown as PrismaService;
    const evaluateMock = vi.fn().mockResolvedValue({
      scoreOutOf10: 8,
      strengths: ["Measured first"],
      blindSpots: ["Mention keys"],
      optimalAnswer: "Profile, virtualize, measure.",
      followUpTip: "Discuss memoization trade-offs.",
    });
    const service = new QuestionBankService(
      prisma,
      makeAiMock({ evaluate: evaluateMock }),
      { transcribeAudio: vi.fn() },
    );

    const result = await service.practice("user_1", "q_1", {
      answerText: "I profile rendering first then virtualize.",
      language: "EN",
      jobApplicationId: "app_1",
    });

    expect(evaluateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        questionText: "How does React reconciliation work?",
        language: "EN",
      }),
    );
    expect(tx.questionPracticeAttempt.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ language: "EN" }),
      }),
    );
    expect(tx.interviewQuestion.update).toHaveBeenCalledWith({
      where: { id: "q_1" },
      data: { practiceCount: { increment: 1 } },
      select: { practiceCount: true },
    });
    expect(result.practiceCount).toBe(11);
    expect(result.attempt.language).toBe("EN");
    expect(result.attempt.scoreOutOf10).toBe(8);
  });

  it("forbids editing or deleting seeded questions (createdById: null)", async () => {
    const prisma = {
      interviewQuestion: {
        findUnique: vi.fn().mockResolvedValue(makeRow({ createdById: null })),
      },
    } as unknown as PrismaService;
    const service = new QuestionBankService(prisma, makeAiMock(), { transcribeAudio: vi.fn() });
    await expect(service.delete("user_1", "q_1")).rejects.toMatchObject({
      code: "QUESTION_FORBIDDEN",
      statusCode: 403,
    });
  });

  it("maps foreign jobApplicationId and concurrent P2003 deletion to 404 (never 401)", async () => {
    const prismaForeign = {
      interviewQuestion: { findUnique: vi.fn().mockResolvedValue(makeRow()) },
      jobApplication: { findFirst: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const svcForeign = new QuestionBankService(prismaForeign, makeAiMock(), { transcribeAudio: vi.fn() });
    await expect(
      svcForeign.practice("user_1", "q_1", {
        answerText: "Valid answer with sufficient length.",
        language: "VI",
        jobApplicationId: "foreign_app",
      }),
    ).rejects.toMatchObject({
      code: "JOB_APPLICATION_NOT_FOUND",
      statusCode: 404,
    });

    const p2003 = new Prisma.PrismaClientKnownRequestError("FK violation", {
      code: "P2003",
      clientVersion: "6.19.3",
      meta: { field_name: "questionId" },
    });
    const prismaRace = {
      interviewQuestion: { findUnique: vi.fn().mockResolvedValue(makeRow()) },
      $transaction: vi.fn().mockRejectedValue(p2003),
    } as unknown as PrismaService;
    const svcRace = new QuestionBankService(
      prismaRace,
      makeAiMock({
        evaluate: vi.fn().mockResolvedValue({
          scoreOutOf10: 7,
          strengths: ["Good"],
          blindSpots: ["Add metric"],
          optimalAnswer: "Optimal answer.",
          followUpTip: "Tip.",
        }),
      }),
      { transcribeAudio: vi.fn() },
    );
    await expect(
      svcRace.practice("user_1", "q_1", {
        answerText: "Valid answer with sufficient length.",
        language: "VI",
      }),
    ).rejects.toMatchObject({
      code: "QUESTION_NOT_FOUND",
      statusCode: 404,
    });
  });

  it("supports partial PATCH update preserving omitted fields and validates merged taxonomy", async () => {
    const updateMock = vi.fn().mockResolvedValue(makeRow({ questionTextVi: "Updated VI question text?" }));
    const prisma = {
      interviewQuestion: {
        findUnique: vi.fn().mockResolvedValue({
          id: "q_1",
          createdById: "user_1",
          isGeneral: false,
          industryGroup: "it",
          discipline: "software_engineering",
          role: "frontend_developer",
        }),
        update: updateMock,
      },
    } as unknown as PrismaService;
    const service = new QuestionBankService(prisma, makeAiMock(), { transcribeAudio: vi.fn() });

    await service.update("user_1", "q_1", { questionTextVi: "Updated VI question text?" });
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "q_1" },
        data: { questionTextVi: "Updated VI question text?" },
      }),
    );

    await expect(
      service.update("user_1", "q_1", { industryGroup: "sales" }),
    ).rejects.toMatchObject({
      code: "INVALID_TAXONOMY",
      statusCode: 400,
    });
  });
});
