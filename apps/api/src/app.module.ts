import { Module } from "@nestjs/common";
import { AuthModule } from "./modules/auth/auth.module";
import { DebriefModule } from "./modules/debrief/debrief.module";
import { GuidesModule } from "./modules/guides/guides.module";
import { HealthModule } from "./modules/health/health.module";
import { InterviewModule } from "./modules/interview/interview.module";
import { PrismaModule } from "./modules/prisma/prisma.module";
import { QueueModule } from "./modules/queue/queue.module";
import { RedisModule } from "./modules/redis/redis.module";
import { ScansModule } from "./modules/scans/scans.module";
import { SpeechModule } from "./modules/speech/speech.module";

@Module({
  imports: [
    PrismaModule,
    RedisModule,
    QueueModule,
    SpeechModule,
    HealthModule,
    AuthModule,
    ScansModule,
    InterviewModule,
    DebriefModule,
    GuidesModule
  ]
})
export class AppModule {}
