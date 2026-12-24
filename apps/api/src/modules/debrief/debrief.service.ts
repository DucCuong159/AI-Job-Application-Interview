import { InjectQueue } from "@nestjs/bullmq";
import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Queue } from "bullmq";
import {
  type CreateDebriefInput,
  DEBRIEF_WEAK_SCORE_THRESHOLD,
  type DebriefDetailDto,
  type DebriefItemDto,
  type DebriefStreamEvent,
  type DebriefSummaryDto,
  type InterviewLanguage,
  type InterviewVaultDto,
  type TranscribeInterviewResponse,
  VAULT_MAX_APPLICATIONS,
  type VaultApplicationOptionDto,
  type VaultQueryInput,
} from "@career-os/shared";
import { PrismaService } from "../prisma/prisma.service";
import { RedisService } from "../redis/redis.service";
import { SpeechService, type SpeechServicePort } from "../speech/speech.service";
import { buildInterviewVault } from "./debrief-vault";

export const DEBRIEF_EVALUATION_QUEUE = "debrief-evaluation";
export const DEBRIEF_JOB_NAME = "evaluate-debrief";
const DEBRIEF_HEARTBEAT_INTERVAL_MS = 15_000;
const SUBSCRIBER_CLEANUP_TIMEOUT_MS = 1_500;

export interface DebriefJobData {
  debriefId: string;
  userId: string;
}

export class DebriefServiceError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode: number) {
    super(message);
    this.name = "DebriefServiceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export function getDebriefEventsChannel(debriefId: string): string {
  return `debrief:events:${debriefId}`;
}

export const DEBRIEF_DETAIL_SELECT = {
  id: true,
  userId: true,
  jobApplicationId: true,
  roundType: true,
  language: true,
  interviewDate: true,
  status: true,
  overallScore: true,
  assessedLevel: true,
  summary: true,
  errorMessage: true,
  provider: true,
  createdAt: true,
  updatedAt: true,
  jobApplication: {
    select: {
      companyName: true,
      jobTitle: true,
    },
  },
  items: {
    orderBy: { orderIndex: "asc" as const },
    select: {
      id: true,
      debriefId: true,
      orderIndex: true,
      question: true,
      candidateAnswer: true,
      score: true,
      assessedLevel: true,
      critique: true,
      redFlagsJson: true,
      missingPointsJson: true,
      goldenAnswer: true,
      createdAt: true,
      updatedAt: true,
    },
  },
} as const;

type SelectedDebriefDetail = Prisma.InterviewDebriefGetPayload<{
  select: typeof DEBRIEF_DETAIL_SELECT;
}>;

function parseStringArray(raw: Prisma.JsonValue | null): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter((item): item is string => typeof item === "string");
}

function formatDateOnly(date: Date | null): string | null {
  if (!date) return null;
  return date.toISOString().slice(0, 10);
}

function mapDebriefItem(row: SelectedDebriefDetail["items"][number]): DebriefItemDto {
  return {
    id: row.id,
    debriefId: row.debriefId,
    orderIndex: row.orderIndex,
    question: row.question,
    candidateAnswer: row.candidateAnswer,
    score: row.score,
    assessedLevel: row.assessedLevel,
    critique: row.critique,
    redFlags: parseStringArray(row.redFlagsJson),
    missingPoints: parseStringArray(row.missingPointsJson),
    goldenAnswer: row.goldenAnswer,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapDebriefDetail(row: SelectedDebriefDetail): DebriefDetailDto {
  const weakItemCount = row.items.filter(
    (item) => typeof item.score === "number" && item.score < DEBRIEF_WEAK_SCORE_THRESHOLD,
  ).length;

  return {
    id: row.id,
    jobApplicationId: row.jobApplicationId,
    companyName: row.jobApplication.companyName,
    jobTitle: row.jobApplication.jobTitle,
    roundType: row.roundType,
    language: row.language,
    interviewDate: formatDateOnly(row.interviewDate),
    status: row.status,
    overallScore: row.overallScore,
    assessedLevel: row.assessedLevel,
    summary: row.summary,
    itemCount: row.items.length,
    weakItemCount,
    provider: row.provider,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    items: row.items.map(mapDebriefItem),
  };
}

@Injectable()
export class DebriefService {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @InjectQueue(DEBRIEF_EVALUATION_QUEUE)
    private readonly debriefQueue: Queue<DebriefJobData>,
    @Inject(RedisService)
    private readonly redisService: RedisService,
    @Inject(SpeechService)
    private readonly speechService: SpeechServicePort,
  ) {}

  private async enqueueDebriefJob(debriefId: string, userId: string): Promise<void> {
    const baseJobId = `debrief_${debriefId}`;
    const existing = await this.debriefQueue.getJob?.(baseJobId);
    const existingState = existing ? await existing.getState() : null;
    if (existingState === "failed" || existingState === "completed") {
      await existing?.remove();
    }
    const jobId =
      existingState === "waiting" ||
      existingState === "active" ||
      existingState === "delayed" ||
      existingState === "prioritized"
        ? `${baseJobId}_${Date.now()}`
        : baseJobId;

    await this.debriefQueue.add(
      DEBRIEF_JOB_NAME,
      { debriefId, userId },
      {
        jobId,
        attempts: 2,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    );
  }

  async create(userId: string, dto: CreateDebriefInput): Promise<DebriefDetailDto> {
    const application = await this.prisma.jobApplication.findFirst({
      where: { id: dto.jobApplicationId, userId },
      select: { id: true, language: true },
    });

    if (!application) {
      throw new DebriefServiceError("JOB_APPLICATION_NOT_FOUND", "Job application not found", 404);
    }

    const language = dto.language ?? application.language;
    const interviewDate = dto.interviewDate
      ? new Date(`${dto.interviewDate}T00:00:00.000Z`)
      : null;

    const created = await this.prisma.$transaction((tx) =>
      tx.interviewDebrief.create({
        relationLoadStrategy: "join",
        data: {
          userId,
          jobApplicationId: application.id,
          roundType: dto.roundType,
          language,
          interviewDate,
          status: "PENDING",
          items: {
            create: dto.items.map((item, idx) => ({
              orderIndex: idx,
              question: item.question,
              candidateAnswer: item.candidateAnswer,
            })),
          },
        },
        select: DEBRIEF_DETAIL_SELECT,
      }),
    );

    try {
      await this.enqueueDebriefJob(created.id, userId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to enqueue debrief job";
      await this.prisma.interviewDebrief
        .update({
          where: { id: created.id },
          data: { status: "FAILED", errorMessage: message },
        })
        .catch(() => undefined);
      throw error;
    }

    return mapDebriefDetail(created);
  }

  async listByApplication(userId: string, jobApplicationId: string): Promise<DebriefSummaryDto[]> {
    const rows = await this.prisma.interviewDebrief.findMany({
      relationLoadStrategy: "join",
      where: { userId, jobApplicationId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        jobApplicationId: true,
        roundType: true,
        language: true,
        interviewDate: true,
        status: true,
        overallScore: true,
        assessedLevel: true,
        errorMessage: true,
        provider: true,
        createdAt: true,
        updatedAt: true,
        jobApplication: {
          select: {
            companyName: true,
            jobTitle: true,
          },
        },
        items: {
          select: { score: true },
        },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      jobApplicationId: row.jobApplicationId,
      companyName: row.jobApplication.companyName,
      jobTitle: row.jobApplication.jobTitle,
      roundType: row.roundType,
      language: row.language,
      interviewDate: formatDateOnly(row.interviewDate),
      status: row.status,
      overallScore: row.overallScore,
      assessedLevel: row.assessedLevel,
      itemCount: row.items.length,
      weakItemCount: row.items.filter(
        (item) => typeof item.score === "number" && item.score < DEBRIEF_WEAK_SCORE_THRESHOLD,
      ).length,
      provider: row.provider,
      errorMessage: row.errorMessage,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));
  }

  async getById(userId: string, debriefId: string): Promise<DebriefDetailDto> {
    const row = await this.prisma.interviewDebrief.findFirst({
      relationLoadStrategy: "join",
      where: { id: debriefId, userId },
      select: DEBRIEF_DETAIL_SELECT,
    });
    if (!row) {
      throw new DebriefServiceError("DEBRIEF_NOT_FOUND", "Interview debrief not found", 404);
    }
    return mapDebriefDetail(row);
  }

  async getVault(userId: string, query: VaultQueryInput): Promise<InterviewVaultDto> {
    const optionRows = await this.prisma.jobApplication.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: {
        id: true,
        companyName: true,
        jobTitle: true,
        industryGroup: true,
        discipline: true,
        role: true,
        language: true,
        scanResult: { select: { matchScore: true } },
        _count: {
          select: {
            debriefs: { where: { status: "COMPLETED" } },
            interviewSessions: {
              where: {
                OR: [
                  { scorecard: { status: "COMPLETED" } },
                  {
                    messages: {
                      some: {
                        role: "CANDIDATE",
                        feedbackJson: { not: Prisma.DbNull },
                      },
                    },
                  },
                ],
              },
            },
          },
        },
      },
    });

    const availableApplications: VaultApplicationOptionDto[] = optionRows.map((row) => ({
      id: row.id,
      companyName: row.companyName,
      jobTitle: row.jobTitle,
      industryGroup: row.industryGroup,
      discipline: row.discipline,
      role: row.role,
      language: row.language,
      matchScore: row.scanResult?.matchScore ?? null,
      debriefCount: row._count.debriefs,
      mockCount: row._count.interviewSessions,
    }));

    const targetIds = query.applicationIds
      ? query.applicationIds
      : availableApplications.slice(0, VAULT_MAX_APPLICATIONS).map((app) => app.id);

    if (targetIds.length === 0) {
      return buildInterviewVault({
        scope: query.scope,
        selectedApplicationIds: [],
        availableApplications,
        applications: [],
      });
    }

    const applications = await this.prisma.jobApplication.findMany({
      relationLoadStrategy: "join",
      where: {
        userId,
        id: { in: targetIds },
      },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        companyName: true,
        jobTitle: true,
        language: true,
        cvTextSnapshot: true,
        scannedCvText: true,
        scanResult: {
          select: {
            jdKeywords: true,
            missingKeywords: true,
          },
        },
        debriefs: {
          where: { status: "COMPLETED" },
          orderBy: { createdAt: "desc" },
          select: {
            roundType: true,
            createdAt: true,
            items: {
              where:
                query.scope === "weak"
                  ? { score: { lt: DEBRIEF_WEAK_SCORE_THRESHOLD } }
                  : { score: { not: null } },
              orderBy: { orderIndex: "asc" },
              select: {
                id: true,
                question: true,
                candidateAnswer: true,
                score: true,
                critique: true,
                redFlagsJson: true,
                missingPointsJson: true,
                goldenAnswer: true,
                createdAt: true,
              },
            },
          },
        },
        interviewSessions: {
          orderBy: { updatedAt: "desc" },
          select: {
            id: true,
            roundType: true,
            updatedAt: true,
            messages: {
              where: { role: { in: ["INTERVIEWER", "CANDIDATE"] } },
              orderBy: { sequenceNo: "asc" },
              select: {
                role: true,
                stageOrder: true,
                content: true,
                feedbackJson: true,
                sequenceNo: true,
              },
            },
            scorecard: {
              select: {
                status: true,
                payload: true,
              },
            },
          },
        },
      },
    });

    const selectedApplicationIds = applications.map((app) => app.id);

    return buildInterviewVault({
      scope: query.scope,
      selectedApplicationIds,
      availableApplications,
      applications,
    });
  }

  async retry(userId: string, debriefId: string): Promise<DebriefDetailDto> {
    const claimed = await this.prisma.interviewDebrief.updateMany({
      where: { id: debriefId, userId, status: "FAILED" },
      data: { status: "PENDING", errorMessage: null },
    });

    if (claimed.count === 0) {
      const existing = await this.prisma.interviewDebrief.findFirst({
        where: { id: debriefId, userId },
        select: { id: true, status: true },
      });
      if (!existing) {
        throw new DebriefServiceError("DEBRIEF_NOT_FOUND", "Interview debrief not found", 404);
      }
      throw new DebriefServiceError(
        "DEBRIEF_NOT_RETRYABLE",
        `Cannot retry debrief while status is ${existing.status}`,
        409,
      );
    }

    try {
      await this.enqueueDebriefJob(debriefId, userId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.interviewDebrief
        .updateMany({
          where: { id: debriefId, userId, status: "PENDING" },
          data: { status: "FAILED", errorMessage: message },
        })
        .catch(() => undefined);
      throw error;
    }

    return this.getById(userId, debriefId);
  }

  async delete(userId: string, debriefId: string): Promise<void> {
    const result = await this.prisma.interviewDebrief.deleteMany({
      where: { id: debriefId, userId },
    });
    if (result.count === 0) {
      throw new DebriefServiceError("DEBRIEF_NOT_FOUND", "Interview debrief not found", 404);
    }
  }

  transcribeAudio(params: {
    buffer: Buffer;
    mimeType: string;
    language: InterviewLanguage;
    signal?: AbortSignal;
  }): Promise<TranscribeInterviewResponse> {
    return this.speechService.transcribeAudio(params);
  }

  async subscribeDebriefEvents(
    userId: string,
    debriefId: string,
    onEvent: (event: DebriefStreamEvent) => void,
    signal: AbortSignal,
    onReady?: () => void,
  ): Promise<void> {
    const initial = await this.getById(userId, debriefId);
    onReady?.();

    if (initial.status === "COMPLETED") {
      onEvent({
        type: "completed",
        debriefId,
        status: "COMPLETED",
        debrief: initial,
      });
      return;
    }

    if (initial.status === "FAILED") {
      onEvent({
        type: "failed",
        debriefId,
        status: "FAILED",
        errorMessage: initial.errorMessage ?? "Debrief evaluation failed.",
      });
      return;
    }

    onEvent({
      type: "status",
      debriefId,
      status: initial.status,
    });

    if (signal.aborted) {
      return;
    }

    const channel = getDebriefEventsChannel(debriefId);
    const subscriber = this.redisService.getClient().duplicate();

    await new Promise<void>((resolve) => {
      let finished = false;
      let reconciling = false;
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

      const cleanupAndResolve = () => {
        if (finished) return;
        finished = true;
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        signal.removeEventListener("abort", onAbort);
        subscriber.removeAllListeners("message");

        const gracefulClose = (async () => {
          await subscriber.unsubscribe(channel).catch(() => undefined);
          await subscriber.quit().catch(() => undefined);
        })();
        let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
        const timeout = new Promise<void>((done) => {
          cleanupTimer = setTimeout(() => {
            subscriber.disconnect();
            done();
          }, SUBSCRIBER_CLEANUP_TIMEOUT_MS);
        });

        void Promise.race([gracefulClose, timeout]).finally(() => {
          if (cleanupTimer) {
            clearTimeout(cleanupTimer);
            cleanupTimer = null;
          }
          subscriber.removeAllListeners("error");
          resolve();
        });
      };

      const onAbort = () => {
        cleanupAndResolve();
      };

      signal.addEventListener("abort", onAbort, { once: true });

      heartbeatTimer = setInterval(() => {
        if (finished || signal.aborted) {
          return;
        }
        onEvent({
          type: "heartbeat",
          debriefId,
          timestamp: new Date().toISOString(),
        });
        if (reconciling) {
          return;
        }
        reconciling = true;
        void this.getById(userId, debriefId)
          .then((latest) => {
            if (finished || signal.aborted) {
              return;
            }
            if (latest.status === "COMPLETED") {
              onEvent({
                type: "completed",
                debriefId,
                status: "COMPLETED",
                debrief: latest,
              });
              cleanupAndResolve();
            } else if (latest.status === "FAILED") {
              onEvent({
                type: "failed",
                debriefId,
                status: "FAILED",
                errorMessage: latest.errorMessage ?? "Debrief evaluation failed.",
              });
              cleanupAndResolve();
            }
          })
          .catch(() => undefined)
          .finally(() => {
            reconciling = false;
          });
      }, DEBRIEF_HEARTBEAT_INTERVAL_MS);

      subscriber.on("error", () => {
        cleanupAndResolve();
      });

      subscriber.on("message", (incomingChannel: string, rawMessage: string) => {
        if (incomingChannel !== channel || finished) return;
        try {
          const parsed = JSON.parse(rawMessage) as DebriefStreamEvent;
          onEvent(parsed);
          if (parsed.type === "completed" || parsed.type === "failed") {
            cleanupAndResolve();
          }
        } catch {
          // Ignore malformed pub/sub payloads.
        }
      });

      void subscriber
        .subscribe(channel)
        .then(async () => {
          if (finished) return;
          // Re-check DB after subscribing to avoid missing completion between pre-check and subscribe.
          const latest = await this.getById(userId, debriefId).catch(() => null);
          if (!latest || finished) return;
          if (latest.status === "COMPLETED") {
            onEvent({
              type: "completed",
              debriefId,
              status: "COMPLETED",
              debrief: latest,
            });
            cleanupAndResolve();
          } else if (latest.status === "FAILED") {
            onEvent({
              type: "failed",
              debriefId,
              status: "FAILED",
              errorMessage: latest.errorMessage ?? "Debrief evaluation failed.",
            });
            cleanupAndResolve();
          }
        })
        .catch(() => {
          cleanupAndResolve();
        });
    });
  }
}
