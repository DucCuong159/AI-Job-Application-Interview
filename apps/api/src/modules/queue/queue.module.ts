import { BullModule } from "@nestjs/bullmq";
import { Global, Module } from "@nestjs/common";
import { getApiEnv } from "../../config/env";

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      useFactory: () => {
        const env = getApiEnv();
        const url = new URL(env.REDIS_URL);
        return {
          connection: {
            host: url.hostname,
            port: Number(url.port || 6379),
            ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
            ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
            maxRetriesPerRequest: null
          }
        };
      }
    })
  ],
  exports: [BullModule]
})
export class QueueModule {}
