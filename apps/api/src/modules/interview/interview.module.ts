import { BullModule, getQueueToken } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import type { Queue } from "bullmq";
import { getApiEnv } from "../../config/env";
import { PrismaService } from "../prisma/prisma.service";
import { RedisService } from "../redis/redis.service";
import { SpeechModule } from "../speech/speech.module";
import { SpeechService } from "../speech/speech.service";
import { createInterviewAiProvider, type InterviewAiProvider } from "./interview-ai.provider";
import {
  INTERVIEW_AI_PROVIDER_TOKEN,
  INTERVIEW_DB_TOKEN,
  INTERVIEW_SCORING_QUEUE,
  INTERVIEW_SERVICE_TOKEN,
  type InterviewScoringJobData
} from "./interview.constants";
import { InterviewController } from "./interview.controller";
import type { InterviewDb } from "./interview-db";
import { InterviewScoringProcessor } from "./interview-scoring.processor";
import { createInterviewService } from "./interview.service";
import { createPrismaInterviewDb } from "./prisma-interview-db";

@Module({
  imports: [
    SpeechModule,
    BullModule.registerQueue({
      name: INTERVIEW_SCORING_QUEUE
    })
  ],
  controllers: [InterviewController],
  providers: [
    {
      provide: INTERVIEW_DB_TOKEN,
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => createPrismaInterviewDb(prisma)
    },
    {
      provide: INTERVIEW_AI_PROVIDER_TOKEN,
      useFactory: () => createInterviewAiProvider(getApiEnv())
    },
    {
      provide: INTERVIEW_SERVICE_TOKEN,
      inject: [
        INTERVIEW_DB_TOKEN,
        INTERVIEW_AI_PROVIDER_TOKEN,
        getQueueToken(INTERVIEW_SCORING_QUEUE),
        RedisService,
        SpeechService
      ],
      useFactory: (
        db: InterviewDb,
        aiProvider: InterviewAiProvider,
        scoringQueue: Queue<InterviewScoringJobData>,
        redisService: RedisService,
        speechService: SpeechService
      ) =>
        createInterviewService({
          db,
          aiProvider,
          scoringQueue,
          redisService,
          speechService
        })
    },
    InterviewScoringProcessor
  ]
})
export class InterviewModule {}
