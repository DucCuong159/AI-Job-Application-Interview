import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { UnrecoverableError, type Job } from "bullmq";
import {
  resolveBroadIndustryFromTaxonomy,
  type DebriefDetailDto,
  type DebriefStreamEvent,
} from "@career-os/shared";
import { PrismaService } from "../prisma/prisma.service";
import { RedisService } from "../redis/redis.service";
import {
  DEBRIEF_AI_PROVIDER_TOKEN,
  type DebriefAiProvider,
} from "./debrief-ai.provider";
import {
  DEBRIEF_DETAIL_SELECT,
  DEBRIEF_EVALUATION_QUEUE,
  getDebriefEventsChannel,
  mapDebriefDetail,
  type DebriefJobData,
} from "./debrief.service";

function isRecordNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2025"
  );
}

@Processor(DEBRIEF_EVALUATION_QUEUE)
export class DebriefProcessor extends WorkerHost {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @Inject(DEBRIEF_AI_PROVIDER_TOKEN)
    private readonly aiProvider: DebriefAiProvider,
    @Inject(RedisService)
    private readonly redisService: RedisService,
  ) {
    super();
  }

  private async publishEvent(event: DebriefStreamEvent): Promise<void> {
    try {
      await this.redisService
        .getClient()
        .publish(getDebriefEventsChannel(event.debriefId), JSON.stringify(event));
    } catch {
      // Best-effort live notification; PostgreSQL holds authoritative state.
    }
  }

  async process(job: Job<DebriefJobData>): Promise<{ overallScore: number }> {
    const { debriefId } = job.data;
    let deletedOrMissing = false;

    try {
      const record = await this.prisma.interviewDebrief.findUnique({
        relationLoadStrategy: "join",
        where: { id: debriefId },
        select: {
          ...DEBRIEF_DETAIL_SELECT,
          jobApplication: {
            select: {
              companyName: true,
              jobTitle: true,
              industryGroup: true,
              discipline: true,
              jdText: true,
              scannedCvText: true,
              cvTextSnapshot: true,
            },
          },
        },
      });

      if (!record) {
        deletedOrMissing = true;
        return { overallScore: 0 };
      }

      if (record.status === "COMPLETED") {
        return { overallScore: record.overallScore ?? 0 };
      }

      await this.prisma.interviewDebrief.update({
        where: { id: debriefId, status: { in: ["PENDING", "PROCESSING", "FAILED"] } },
        data: { status: "PROCESSING", errorMessage: null },
      });
      await this.publishEvent({
        type: "status",
        debriefId,
        status: "PROCESSING",
      });

      const cvText =
        record.jobApplication.cvTextSnapshot.trim().length > 0
          ? record.jobApplication.cvTextSnapshot
          : record.jobApplication.scannedCvText;

      const aiOutput = await this.aiProvider.evaluate({
        companyName: record.jobApplication.companyName,
        jobTitle: record.jobApplication.jobTitle,
        industry: resolveBroadIndustryFromTaxonomy(
          record.jobApplication.industryGroup,
          record.jobApplication.discipline,
        ),
        roundType: record.roundType,
        language: record.language,
        cvText,
        jdText: record.jobApplication.jdText,
        items: record.items.map((item) => ({
          orderIndex: item.orderIndex,
          question: item.question,
          candidateAnswer: item.candidateAnswer,
        })),
      });

      const evalByOrderIndex = new Map(aiOutput.items.map((item) => [item.orderIndex, item]));
      const scoredItems = record.items.map((item) => {
        const evaluated = evalByOrderIndex.get(item.orderIndex);
        if (!evaluated) {
          throw new Error(`AI debrief output missing evaluation for item index ${item.orderIndex}`);
        }
        return { dbItem: item, evaluated };
      });

      const overallScore =
        scoredItems.length > 0
          ? Math.round(
              scoredItems.reduce((sum, pair) => sum + pair.evaluated.score, 0) /
                scoredItems.length,
            )
          : 0;

      const updatedRow = await this.prisma.$transaction(async (tx) => {
        for (const pair of scoredItems) {
          await tx.debriefItem.update({
            where: { id: pair.dbItem.id },
            data: {
              score: pair.evaluated.score,
              assessedLevel: pair.evaluated.assessedLevel,
              critique: pair.evaluated.critique,
              redFlagsJson: pair.evaluated.redFlags as unknown as Prisma.InputJsonValue,
              missingPointsJson: pair.evaluated.missingPoints as unknown as Prisma.InputJsonValue,
              goldenAnswer: pair.evaluated.goldenAnswer,
            },
          });
        }

        return tx.interviewDebrief.update({
          relationLoadStrategy: "join",
          where: { id: debriefId },
          data: {
            status: "COMPLETED",
            overallScore,
            assessedLevel: aiOutput.assessedLevel,
            summary: aiOutput.summary,
            errorMessage: null,
            provider: this.aiProvider.mode,
          },
          select: DEBRIEF_DETAIL_SELECT,
        });
      });

      const detail: DebriefDetailDto = mapDebriefDetail(updatedRow);
      await this.publishEvent({
        type: "completed",
        debriefId,
        status: "COMPLETED",
        debrief: detail,
      });

      return { overallScore };
    } catch (error) {
      if (isRecordNotFoundError(error)) {
        // User deleted the debrief while the worker was evaluating; stop cleanly.
        return { overallScore: 0 };
      }

      const message =
        error instanceof Error ? error.message : "Failed to evaluate interview debrief";
      const maxAttempts = job.opts.attempts ?? 1;
      const isFinalAttempt =
        error instanceof UnrecoverableError || job.attemptsMade + 1 >= maxAttempts;

      if (isFinalAttempt && !deletedOrMissing) {
        await this.prisma.interviewDebrief
          .update({
            where: { id: debriefId },
            data: { status: "FAILED", errorMessage: message },
          })
          .catch(() => undefined);
        await this.publishEvent({
          type: "failed",
          debriefId,
          status: "FAILED",
          errorMessage: message,
        });
      }

      throw error;
    }
  }
}
