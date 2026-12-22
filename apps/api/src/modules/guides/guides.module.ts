import { Module } from "@nestjs/common";
import { RedisRateLimitGuard } from "../../common/guards/redis-rate-limit.guard";
import { GuidesController } from "./guides.controller";
import { GuidesService } from "./guides.service";

@Module({
  controllers: [GuidesController],
  providers: [GuidesService, RedisRateLimitGuard],
  exports: [GuidesService],
})
export class GuidesModule {}
