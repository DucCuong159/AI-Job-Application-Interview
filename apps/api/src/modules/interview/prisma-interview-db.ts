import { Prisma, type PrismaClient } from "@prisma/client";
import {
  interviewHintSchema,
  interviewScorecardSchema,
  interviewTurnFeedbackSchema,
  resolveBroadIndustryFromTaxonomy,
  salaryContextSchema,
  stageTurnLimitsMapSchema,
  type InterviewHint,
  type InterviewMessageDto,
  type InterviewScorecardDto,
  type InterviewTurnFeedback,
  type SalaryContext,
  type StageTurnLimitsMap
} from "@career-os/shared";
import {
  InterviewServiceError,
  toSessionSummaryDto,
  type AppendTurnInput,
  type InterviewDb,
  type InterviewSessionWithContext,
  type JobApplicationInterviewContext
} from "./interview-db";
import { countStageTurns } from "./interview-state-machine";

const SESSION_DETAIL_SELECT = {
  id: true,
  userId: true,
  jobApplicationId: true,
  roundType: true,
  language: true,
  feedbackMode: true,
  status: true,
  currentStage: true,
  totalStages: true,
  stageTurnLimitsJson: true,
  salaryContext: true,
  startedAt: true,
  endedAt: true,
  updatedAt: true,
  jobApplication: {
    select: {
      companyName: true,
      jobTitle: true,
      industryGroup: true,
      discipline: true,
      role: true,
      jdText: true,
      cvTextSnapshot: true
    }
  },
  messages: {
    orderBy: { sequenceNo: "asc" as const },
    select: {
      id: true,
      sessionId: true,
      role: true,
      turnKind: true,
      stageOrder: true,
      content: true,
      hintUsed: true,
      hintJson: true,
      feedbackJson: true,
      sequenceNo: true,
      createdAt: true
    }
  },
  scorecard: {
    select: {
      id: true,
      sessionId: true,
      status: true,
      overallScore: true,
      hireVerdict: true,
      payload: true,
      errorMessage: true,
      createdAt: true,
      updatedAt: true
    }
  }
} as const;

type SelectedSessionRow = Prisma.InterviewSessionGetPayload<{
  select: typeof SESSION_DETAIL_SELECT;
}>;

function parseSalaryContextJson(raw: Prisma.JsonValue | null): SalaryContext | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const parsed = salaryContextSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function parseStageTurnLimitsJson(raw: Prisma.JsonValue | null): StageTurnLimitsMap | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const parsed = stageTurnLimitsMapSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function parseHintJson(raw: Prisma.JsonValue | null): InterviewHint | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const parsed = interviewHintSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function parseTurnFeedbackJson(raw: Prisma.JsonValue | null): InterviewTurnFeedback | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const parsed = interviewTurnFeedbackSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function mapMessageRow(row: SelectedSessionRow["messages"][number]): InterviewMessageDto {
  return {
    id: row.id,
    sessionId: row.sessionId,
    role: row.role,
    turnKind: row.turnKind,
    stageOrder: row.stageOrder,
    content: row.content,
    hintUsed: row.hintUsed,
    hint: parseHintJson(row.hintJson),
    feedback: parseTurnFeedbackJson(row.feedbackJson),
    sequenceNo: row.sequenceNo,
    createdAt: row.createdAt.toISOString()
  };
}

function mapScorecardRow(
  row: NonNullable<SelectedSessionRow["scorecard"]> | null
): InterviewScorecardDto | null {
  if (!row) {
    return null;
  }
  const parsedPayload = row.payload ? interviewScorecardSchema.safeParse(row.payload) : null;
  return {
    id: row.id,
    sessionId: row.sessionId,
    status: row.status,
    overallScore: row.overallScore,
    hireVerdict: row.hireVerdict,
    payload: parsedPayload && parsedPayload.success ? parsedPayload.data : null,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

function mapSessionDetailRow(row: SelectedSessionRow): InterviewSessionWithContext {
  return {
    id: row.id,
    userId: row.userId,
    jobApplicationId: row.jobApplicationId,
    companyName: row.jobApplication.companyName,
    jobTitle: row.jobApplication.jobTitle,
    industry: resolveBroadIndustryFromTaxonomy(
      row.jobApplication.industryGroup,
      row.jobApplication.discipline
    ),
    jdText: row.jobApplication.jdText,
    cvTextSnapshot: row.jobApplication.cvTextSnapshot,
    roundType: row.roundType,
    language: row.language,
    feedbackMode: row.feedbackMode,
    status: row.status,
    currentStage: row.currentStage,
    totalStages: row.totalStages,
    stageTurnLimits: parseStageTurnLimitsJson(row.stageTurnLimitsJson),
    salaryContext: parseSalaryContextJson(row.salaryContext),
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    updatedAt: row.updatedAt,
    messages: row.messages.map(mapMessageRow),
    scorecard: mapScorecardRow(row.scorecard)
  };
}

async function lockSessionRowForUpdate(
  tx: Prisma.TransactionClient,
  sessionId: string,
  userId: string
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "interview_sessions" WHERE id = ${sessionId} AND "userId" = ${userId} FOR UPDATE`;
}

export function createPrismaInterviewDb(prisma: PrismaClient): InterviewDb {
  return {
    async findJobApplicationForUser(
      userId,
      jobApplicationId
    ): Promise<JobApplicationInterviewContext | null> {
      const row = await prisma.jobApplication.findFirst({
        where: { id: jobApplicationId, userId },
        select: {
          id: true,
          companyName: true,
          jobTitle: true,
          industryGroup: true,
          discipline: true,
          role: true,
          language: true,
          jdText: true,
          cvTextSnapshot: true
        }
      });

      if (!row) return null;
      return {
        id: row.id,
        companyName: row.companyName,
        jobTitle: row.jobTitle,
        industry: resolveBroadIndustryFromTaxonomy(row.industryGroup, row.discipline),
        language: row.language,
        jdText: row.jdText,
        cvTextSnapshot: row.cvTextSnapshot
      };
    },

    async createSessionWithOpeningMessage(input) {
      const row = await prisma.$transaction(async (tx) => {
        await tx.jobApplication.updateMany({
          where: {
            id: input.jobApplicationId,
            userId: input.userId,
            status: { in: ["SCANNED", "IN_PROGRESS", "APPLIED"] }
          },
          data: { status: "INTERVIEWING" }
        });

        return tx.interviewSession.create({
          relationLoadStrategy: "join",
          data: {
            userId: input.userId,
            jobApplicationId: input.jobApplicationId,
            roundType: input.roundType,
            language: input.language,
            feedbackMode: input.feedbackMode,
            status: "IN_PROGRESS",
            currentStage: 1,
            totalStages: input.totalStages,
            stageTurnLimitsJson: input.stageTurnLimits
              ? (input.stageTurnLimits as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            salaryContext: input.salaryContext ?? Prisma.JsonNull,
            messages: {
              create: {
                role: "INTERVIEWER",
                turnKind: "MAIN",
                stageOrder: 1,
                content: input.openingContent,
                sequenceNo: 1
              }
            }
          },
          select: SESSION_DETAIL_SELECT
        });
      });

      return mapSessionDetailRow(row);
    },

    async listSessionsForUser(userId, jobApplicationId, jobApplicationIds) {
      const uniqueAppIds =
        jobApplicationIds && jobApplicationIds.length > 0
          ? Array.from(new Set(jobApplicationIds)).slice(0, 100)
          : undefined;
      const rows = await prisma.interviewSession.findMany({
        relationLoadStrategy: "join",
        where: {
          userId,
          ...(uniqueAppIds && uniqueAppIds.length > 0
            ? { jobApplicationId: { in: uniqueAppIds } }
            : jobApplicationId
              ? { jobApplicationId }
              : {})
        },
        orderBy: { updatedAt: "desc" },
        take: uniqueAppIds && uniqueAppIds.length > 0 ? 500 : 50,
        select: {
          id: true,
          jobApplicationId: true,
          roundType: true,
          language: true,
          feedbackMode: true,
          status: true,
          currentStage: true,
          totalStages: true,
          salaryContext: true,
          startedAt: true,
          endedAt: true,
          updatedAt: true,
          jobApplication: {
            select: {
              companyName: true,
              jobTitle: true,
              industryGroup: true,
              discipline: true
            }
          },
          scorecard: {
            select: {
              status: true,
              overallScore: true,
              hireVerdict: true
            }
          }
        }
      });

      return rows.map((row) =>
        toSessionSummaryDto({
          id: row.id,
          jobApplicationId: row.jobApplicationId,
          companyName: row.jobApplication.companyName,
          jobTitle: row.jobApplication.jobTitle,
          industry: resolveBroadIndustryFromTaxonomy(
      row.jobApplication.industryGroup,
      row.jobApplication.discipline
    ),
          roundType: row.roundType,
          language: row.language,
          feedbackMode: row.feedbackMode,
          status: row.status,
          currentStage: row.currentStage,
          totalStages: row.totalStages,
          salaryContext: parseSalaryContextJson(row.salaryContext),
          scorecardStatus: row.scorecard?.status ?? null,
          overallScore: row.scorecard?.overallScore ?? null,
          hireVerdict: row.scorecard?.hireVerdict ?? null,
          startedAt: row.startedAt,
          endedAt: row.endedAt,
          updatedAt: row.updatedAt
        })
      );
    },

    async findSessionForUser(userId, sessionId) {
      const row = await prisma.interviewSession.findFirst({
        relationLoadStrategy: "join",
        where: { id: sessionId, userId },
        select: SESSION_DETAIL_SELECT
      });
      return row ? mapSessionDetailRow(row) : null;
    },

    async findSessionForWorker(sessionId) {
      const row = await prisma.interviewSession.findUnique({
        relationLoadStrategy: "join",
        where: { id: sessionId },
        select: SESSION_DETAIL_SELECT
      });
      return row ? mapSessionDetailRow(row) : null;
    },

    async appendTurnMessages(input: AppendTurnInput) {
      const updated = await prisma.$transaction(async (tx) => {
        await lockSessionRowForUpdate(tx, input.sessionId, input.userId);
        const current = await tx.interviewSession.findFirst({
          where: { id: input.sessionId, userId: input.userId },
          select: {
            id: true,
            status: true,
            messages: {
              orderBy: { sequenceNo: "desc" },
              take: 1,
              select: { sequenceNo: true }
            }
          }
        });

        if (!current) {
          throw new InterviewServiceError("INTERVIEW_NOT_FOUND", "Interview session not found", 404);
        }
        if (current.status !== "IN_PROGRESS") {
          throw new InterviewServiceError(
            "INTERVIEW_NOT_IN_PROGRESS",
            `Cannot respond while session is ${current.status}`,
            409
          );
        }

        const currentLastSequenceNo = current.messages[0]?.sequenceNo ?? 0;
        if (
          typeof input.expectedLastSequenceNo === "number" &&
          currentLastSequenceNo !== input.expectedLastSequenceNo
        ) {
          throw new InterviewServiceError(
            "CONCURRENT_TURN_CONFLICT",
            "Another interview turn was recorded concurrently. Please refresh and retry.",
            409
          );
        }

        let nextSeq = currentLastSequenceNo + 1;
        const toCreate: Prisma.InterviewMessageCreateWithoutSessionInput[] = [];

        if (input.candidateTurn) {
          toCreate.push({
            role: input.candidateTurn.role,
            turnKind: input.candidateTurn.turnKind,
            stageOrder: input.candidateTurn.stageOrder,
            content: input.candidateTurn.content,
            ...(input.candidateTurn.feedback
              ? { feedbackJson: input.candidateTurn.feedback as unknown as Prisma.InputJsonValue }
              : {}),
            sequenceNo: nextSeq
          });
          nextSeq += 1;
        }

        if (input.interviewerTurn) {
          toCreate.push({
            role: input.interviewerTurn.role,
            turnKind: input.interviewerTurn.turnKind,
            stageOrder: input.interviewerTurn.stageOrder,
            content: input.interviewerTurn.content,
            sequenceNo: nextSeq
          });
        }

        return tx.interviewSession.update({
          relationLoadStrategy: "join",
          where: { id: input.sessionId },
          data: {
            currentStage: input.nextStageOrder,
            ...(toCreate.length > 0 ? { messages: { create: toCreate } } : {})
          },
          select: SESSION_DETAIL_SELECT
        });
      });

      return mapSessionDetailRow(updated);
    },

    async cacheMessageHint(input) {
      const updated = await prisma.$transaction(async (tx) => {
        const message = await tx.interviewMessage.findFirst({
          relationLoadStrategy: "join",
          where: {
            id: input.messageId,
            sessionId: input.sessionId,
            session: { userId: input.userId }
          },
          select: { id: true, role: true }
        });

        if (!message) {
          throw new InterviewServiceError(
            "INTERVIEW_MESSAGE_NOT_FOUND",
            "Interview message not found",
            404
          );
        }
        if (message.role !== "INTERVIEWER") {
          throw new InterviewServiceError(
            "INVALID_HINT_TARGET",
            "Hints can only be requested on interviewer questions",
            400
          );
        }

        return tx.interviewMessage.update({
          where: { id: message.id },
          data: {
            hintUsed: true,
            hintJson: input.hint as unknown as Prisma.InputJsonValue
          },
          select: {
            id: true,
            sessionId: true,
            role: true,
            turnKind: true,
            stageOrder: true,
            content: true,
            hintUsed: true,
            hintJson: true,
            feedbackJson: true,
            sequenceNo: true,
            createdAt: true
          }
        });
      });

      return mapMessageRow(updated);
    },

    async markSessionScoring(input) {
      return prisma.$transaction(async (tx) => {
        await lockSessionRowForUpdate(tx, input.sessionId, input.userId);
        const existing = await tx.interviewSession.findFirst({
          relationLoadStrategy: "join",
          where: { id: input.sessionId, userId: input.userId },
          select: SESSION_DETAIL_SELECT
        });

        if (!existing) {
          throw new InterviewServiceError("INTERVIEW_NOT_FOUND", "Interview session not found", 404);
        }

        if (existing.status === "SCORING") {
          return { session: mapSessionDetailRow(existing), alreadyQueued: true };
        }
        if (existing.status === "COMPLETED" && !input.forceRescore) {
          return { session: mapSessionDetailRow(existing), alreadyQueued: true };
        }
        if (existing.status === "ABORTED") {
          throw new InterviewServiceError(
            "INTERVIEW_ABORTED",
            "Cannot score an aborted interview session",
            409
          );
        }
        if (
          existing.status === "IN_PROGRESS" &&
          !existing.messages.some((msg) => msg.role === "CANDIDATE")
        ) {
          throw new InterviewServiceError(
            "INTERVIEW_NO_ANSWERS",
            "Submit at least one answer before finishing and scoring.",
            400
          );
        }

        const updated = await tx.interviewSession.update({
          relationLoadStrategy: "join",
          where: { id: existing.id },
          data: {
            status: "SCORING",
            endedAt: existing.endedAt ?? new Date(),
            scorecard: {
              upsert: {
                create: {
                  status: "PENDING"
                },
                update: input.forceRescore
                  ? {
                      status: "PENDING",
                      errorMessage: null
                    }
                  : {
                      status: "PENDING",
                      errorMessage: null,
                      overallScore: null,
                      hireVerdict: null,
                      payload: Prisma.JsonNull
                    }
              }
            }
          },
          select: SESSION_DETAIL_SELECT
        });

        return { session: mapSessionDetailRow(updated), alreadyQueued: false };
      });
    },

    async markScorecardProcessing(sessionId) {
      await prisma.interviewScorecard.update({
        where: { sessionId },
        data: { status: "PROCESSING", errorMessage: null }
      });
    },

    async saveCompletedScorecard(input) {
      const scorecardRow = await prisma.$transaction(async (tx) => {
        await tx.interviewSession.update({
          where: { id: input.sessionId },
          data: { status: "COMPLETED" }
        });

        return tx.interviewScorecard.update({
          where: { sessionId: input.sessionId },
          data: {
            status: "COMPLETED",
            overallScore: input.overallScore,
            hireVerdict: input.hireVerdict,
            payload: input.payload as unknown as Prisma.InputJsonValue,
            errorMessage: null
          },
          select: {
            id: true,
            sessionId: true,
            status: true,
            overallScore: true,
            hireVerdict: true,
            payload: true,
            errorMessage: true,
            createdAt: true,
            updatedAt: true
          }
        });
      });

      const mapped = mapScorecardRow(scorecardRow);
      if (!mapped) {
        throw new Error("Failed to map completed scorecard");
      }
      return mapped;
    },

    async markScorecardFailed(sessionId, errorMessage) {
      const scorecardRow = await prisma.$transaction(async (tx) => {
        await tx.interviewSession.update({
          where: { id: sessionId },
          data: { status: "FAILED" }
        });

        return tx.interviewScorecard.upsert({
          where: { sessionId },
          create: {
            sessionId,
            status: "FAILED",
            errorMessage
          },
          update: {
            status: "FAILED",
            errorMessage
          },
          select: {
            id: true,
            sessionId: true,
            status: true,
            overallScore: true,
            hireVerdict: true,
            payload: true,
            errorMessage: true,
            createdAt: true,
            updatedAt: true
          }
        });
      });

      const mapped = mapScorecardRow(scorecardRow);
      if (!mapped) {
        throw new Error("Failed to map failed scorecard");
      }
      return mapped;
    },

    async abortSessionForUser(userId, sessionId) {
      const updated = await prisma.$transaction(async (tx) => {
        await lockSessionRowForUpdate(tx, sessionId, userId);
        const existing = await tx.interviewSession.findFirst({
          relationLoadStrategy: "join",
          where: { id: sessionId, userId },
          select: SESSION_DETAIL_SELECT
        });

        if (!existing) {
          throw new InterviewServiceError("INTERVIEW_NOT_FOUND", "Interview session not found", 404);
        }
        if (existing.status === "ABORTED") {
          return existing;
        }
        if (existing.status === "SCORING" || existing.status === "COMPLETED") {
          throw new InterviewServiceError(
            "INTERVIEW_ALREADY_FINALIZED",
            `Cannot abort interview session in ${existing.status} state`,
            409
          );
        }

        return tx.interviewSession.update({
          relationLoadStrategy: "join",
          where: { id: existing.id },
          data: {
            status: "ABORTED",
            endedAt: existing.endedAt ?? new Date()
          },
          select: SESSION_DETAIL_SELECT
        });
      });

      return mapSessionDetailRow(updated);
    },

    async updateStageTurnLimits(input) {
      const updated = await prisma.$transaction(async (tx) => {
        await lockSessionRowForUpdate(tx, input.sessionId, input.userId);
        const existing = await tx.interviewSession.findFirst({
          where: { id: input.sessionId, userId: input.userId },
          select: {
            id: true,
            status: true,
            currentStage: true,
            totalStages: true,
            stageTurnLimitsJson: true,
            messages: {
              where: { stageOrder: input.stageOrder },
              select: {
                role: true,
                turnKind: true,
                stageOrder: true
              }
            }
          }
        });

        if (!existing) {
          throw new InterviewServiceError(
            "INTERVIEW_NOT_FOUND",
            "Interview session not found",
            404
          );
        }
        if (existing.status !== "IN_PROGRESS") {
          throw new InterviewServiceError(
            "INTERVIEW_NOT_IN_PROGRESS",
            `Cannot adjust stage limits while session is ${existing.status}`,
            409
          );
        }
        if (input.stageOrder < existing.currentStage || input.stageOrder > existing.totalStages) {
          throw new InterviewServiceError(
            "INVALID_STAGE_ORDER",
            `Stage ${input.stageOrder} cannot be updated (current: ${existing.currentStage}, total: ${existing.totalStages})`,
            400
          );
        }
        if (input.stageOrder === existing.currentStage) {
          const counters = countStageTurns(existing.messages, existing.currentStage);
          if (
            input.maxMainQuestions < counters.mainQuestionsAsked ||
            input.maxFollowUps < counters.followUpsAsked
          ) {
            throw new InterviewServiceError(
              "STAGE_LIMIT_BELOW_ASKED",
              `Limits cannot be below questions already asked (Main >= ${counters.mainQuestionsAsked}, Follow-up >= ${counters.followUpsAsked})`,
              400
            );
          }
        }

        const currentLimits = parseStageTurnLimitsJson(existing.stageTurnLimitsJson) ?? {};
        const nextStageLimits: StageTurnLimitsMap = {
          ...currentLimits,
          [String(input.stageOrder)]: {
            maxMainQuestions: input.maxMainQuestions,
            maxFollowUps: input.maxFollowUps
          }
        };

        return tx.interviewSession.update({
          relationLoadStrategy: "join",
          where: { id: existing.id },
          data: {
            stageTurnLimitsJson: nextStageLimits as Prisma.InputJsonValue
          },
          select: SESSION_DETAIL_SELECT
        });
      });

      return mapSessionDetailRow(updated);
    }
  };
}
