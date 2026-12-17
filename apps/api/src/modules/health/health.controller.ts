import { Controller, Get, Inject, Res } from "@nestjs/common";
import type { Response } from "express";
import { PrismaService } from "../prisma/prisma.service";
import { RedisService } from "../redis/redis.service";

@Controller("health")
export class HealthController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  @Get()
  async check(@Res() res: Response): Promise<void> {
    let postgresStatus: "up" | "down" = "down";
    let redisStatus: "up" | "down" = "down";

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      postgresStatus = "up";
    } catch {
      postgresStatus = "down";
    }

    try {
      const pong = await this.redis.ping();
      redisStatus = pong === "PONG" ? "up" : "down";
    } catch {
      redisStatus = "down";
    }

    const healthy = postgresStatus === "up" && redisStatus === "up";
    res.setHeader("Cache-Control", "no-store");
    res.status(healthy ? 200 : 503).json({
      status: healthy ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      services: {
        postgres: postgresStatus,
        redis: redisStatus,
      },
    });
  }
}
