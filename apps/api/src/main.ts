import "reflect-metadata";
import { existsSync } from "node:fs";
import path from "node:path";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import express from "express";
import { AppModule } from "./app.module";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { getApiEnv } from "./config/env";

const envCandidates = [
  path.resolve(process.cwd(), "../../.env"),
  path.resolve(process.cwd(), ".env"),
  path.resolve(import.meta.dirname, "../../.env"),
  path.resolve(import.meta.dirname, "../../../.env"),
];

const explicitEnvOverrides = { ...process.env };
for (const candidate of envCandidates) {
  if (existsSync(candidate)) {
    process.loadEnvFile(candidate);
  }
}
Object.assign(process.env, explicitEnvOverrides);

async function bootstrap(): Promise<void> {
  const env = getApiEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  app.set("trust proxy", 1);

  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));
  app.use(
    (
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      res.setHeader("Cache-Control", "no-store");
      next();
    },
  );

  app.setGlobalPrefix("api");
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableCors({
    origin: env.NEXT_PUBLIC_APP_URL,
    credentials: true,
  });
  app.enableShutdownHooks();

  await app.listen(env.API_PORT);
  console.log(
    `[apps/api] NestJS listening on http://localhost:${env.API_PORT}/api`,
  );
}

bootstrap().catch((error: unknown) => {
  console.error("[apps/api] Fatal bootstrap error", error);
  process.exit(1);
});
