import { Module } from "@nestjs/common";
import { OptionalJwtAuthGuard } from "../../common/guards/optional-jwt-auth.guard";
import { RedisRateLimitGuard } from "../../common/guards/redis-rate-limit.guard";
import { getApiEnv } from "../../config/env";
import { SpeechModule } from "../speech/speech.module";
import { QuestionBankController } from "./question-bank.controller";
import { QuestionBankService } from "./question-bank.service";
import {
  createQuestionPracticeAiProvider,
  QUESTION_PRACTICE_AI_PROVIDER_TOKEN,
} from "./question-practice-ai.provider";

@Module({
  imports: [SpeechModule],
  controllers: [QuestionBankController],
  providers: [
    {
      provide: QUESTION_PRACTICE_AI_PROVIDER_TOKEN,
      useFactory: () => createQuestionPracticeAiProvider(getApiEnv()),
    },
    OptionalJwtAuthGuard,
    RedisRateLimitGuard,
    QuestionBankService,
  ],
})
export class QuestionBankModule {}
