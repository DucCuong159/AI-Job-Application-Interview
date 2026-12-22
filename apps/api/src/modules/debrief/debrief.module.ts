import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { getApiEnv } from "../../config/env";
import { SpeechModule } from "../speech/speech.module";
import {
  createDebriefAiProvider,
  DEBRIEF_AI_PROVIDER_TOKEN,
} from "./debrief-ai.provider";
import { DebriefController } from "./debrief.controller";
import { DebriefProcessor } from "./debrief.processor";
import { DEBRIEF_EVALUATION_QUEUE, DebriefService } from "./debrief.service";

@Module({
  imports: [
    SpeechModule,
    BullModule.registerQueue({
      name: DEBRIEF_EVALUATION_QUEUE,
    }),
  ],
  controllers: [DebriefController],
  providers: [
    {
      provide: DEBRIEF_AI_PROVIDER_TOKEN,
      useFactory: () => createDebriefAiProvider(getApiEnv()),
    },
    DebriefService,
    DebriefProcessor,
  ],
})
export class DebriefModule {}
