import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject } from "@nestjs/common";
import { UnrecoverableError, type Job } from "bullmq";
import type { InterviewScoreStreamEvent } from "@career-os/shared";
import { RedisService } from "../redis/redis.service";
import type { InterviewAiProvider } from "./interview-ai.provider";
import {
  getInterviewScoreChannel,
  INTERVIEW_AI_PROVIDER_TOKEN,
  INTERVIEW_DB_TOKEN,
  INTERVIEW_SCORING_QUEUE,
  type InterviewScoringJobData
} from "./interview.constants";
import type { InterviewDb } from "./interview-db";

@Processor(INTERVIEW_SCORING_QUEUE)
export class InterviewScoringProcessor extends WorkerHost {
  constructor(
    @Inject(INTERVIEW_DB_TOKEN)
    private readonly db: InterviewDb,
    @Inject(INTERVIEW_AI_PROVIDER_TOKEN)
    private readonly aiProvider: InterviewAiProvider,
    @Inject(RedisService)
    private readonly redisService: RedisService
  ) {
    super();
  }

  private async publishScoreEvent(event: InterviewScoreStreamEvent): Promise<void> {
    try {
      await this.redisService
        .getClient()
        .publish(getInterviewScoreChannel(event.sessionId), JSON.stringify(event));
    } catch {
      // Publishing is best-effort for live subscribers; Postgres holds authoritative state.
    }
  }

  async process(job: Job<InterviewScoringJobData>): Promise<{ overallScore: number }> {
    const { sessionId } = job.data;
    let sessionMissing = false;

    try {
      const session = await this.db.findSessionForWorker(sessionId);
      if (!session) {
        sessionMissing = true;
        throw new UnrecoverableError(`Interview session ${sessionId} not found`);
      }

      await this.db.markScorecardProcessing(sessionId);
      await this.publishScoreEvent({
        type: "status",
        sessionId,
        scorecardStatus: "PROCESSING"
      });

      const payload = await this.aiProvider.evaluateSession({
        companyName: session.companyName,
        jobTitle: session.jobTitle,
        industry: session.industry,
        roundType: session.roundType,
        language: session.language,
        cvText: session.cvTextSnapshot,
        jdText: session.jdText,
        salaryContext: session.salaryContext,
        transcript: session.messages.map((msg) => ({
          role: msg.role,
          turnKind: msg.turnKind,
          stageOrder: msg.stageOrder,
          content: msg.content
        }))
      });

      const saved = await this.db.saveCompletedScorecard({
        sessionId,
        overallScore: payload.overallScore,
        hireVerdict: payload.hireVerdict,
        payload
      });

      await this.publishScoreEvent({
        type: "completed",
        sessionId,
        scorecardStatus: "COMPLETED",
        scorecard: saved
      });

      return { overallScore: payload.overallScore };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to evaluate interview session";
      const maxAttempts = job.opts.attempts ?? 1;
      const isFinalAttempt =
        error instanceof UnrecoverableError || job.attemptsMade + 1 >= maxAttempts;

      if (isFinalAttempt && !sessionMissing) {
        await this.db.markScorecardFailed(sessionId, message).catch(() => undefined);
        await this.publishScoreEvent({
          type: "failed",
          sessionId,
          scorecardStatus: "FAILED",
          errorMessage: message
        });
      }

      throw error;
    }
  }
}
