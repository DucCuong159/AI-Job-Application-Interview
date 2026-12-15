import { Module } from "@nestjs/common";
import { AuthModule } from "./modules/auth/auth.module";
import { HealthModule } from "./modules/health/health.module";
import { InterviewModule } from "./modules/interview/interview.module";
import { PrismaModule } from "./modules/prisma/prisma.module";
import { QueueModule } from "./modules/queue/queue.module";
import { RedisModule } from "./modules/redis/redis.module";
import { ScansModule } from "./modules/scans/scans.module";

@Module({
  imports: [
    PrismaModule,
    RedisModule,
    QueueModule,
    HealthModule,
    AuthModule,
    ScansModule,
    InterviewModule
  ]
})
export class AppModule {}
