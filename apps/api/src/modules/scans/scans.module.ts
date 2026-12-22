import { Module } from "@nestjs/common";
import { getApiEnv } from "../../config/env";
import { PrismaService } from "../prisma/prisma.service";
import { generateCoverLetter } from "./cover-letter-generator";
import { convertCvToMarkdown } from "./cv-markdown-converter";
import { generateOutreachEmail } from "./email-generator";
import { createPrismaScannerDb } from "./prisma-scanner-db";
import { createScanService } from "./scan-service";
import { createScanAnalyzer } from "./scanner-analyzer";
import { SCAN_SERVICE_TOKEN, ScansController } from "./scans.controller";

@Module({
  controllers: [ScansController],
  providers: [
    {
      provide: SCAN_SERVICE_TOKEN,
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => {
        const env = getApiEnv();
        return createScanService({
          db: createPrismaScannerDb(prisma),
          analyzer: createScanAnalyzer(env),
          providerName: env.AI_PROVIDER_MODE,
          aiTimeoutMs: env.AI_REQUEST_TIMEOUT_MS,
          convertCvToMarkdown: (rawCvText, signal) =>
            convertCvToMarkdown(rawCvText, {
              mode: env.AI_PROVIDER_MODE,
              apiKey: env.GEMINI_API_KEY,
              timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
              signal
            }),
          generateOutreachEmail: (params, signal) =>
            generateOutreachEmail(params, {
              mode: env.AI_PROVIDER_MODE,
              apiKey: env.GEMINI_API_KEY,
              timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
              signal
            }),
          generateCoverLetter: (params, signal) =>
            generateCoverLetter(params, {
              mode: env.AI_PROVIDER_MODE,
              apiKey: env.GEMINI_API_KEY,
              timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
              signal
            })
        });
      }
    }
  ]
})
export class ScansModule {}
