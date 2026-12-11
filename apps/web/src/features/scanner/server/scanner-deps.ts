import { generateCoverLetter } from "@/features/scanner/server/cover-letter-generator";
import { convertCvToMarkdown } from "@/features/scanner/server/cv-markdown-converter";
import { generateOutreachEmail } from "@/features/scanner/server/email-generator";
import { createPrismaScannerDb } from "@/features/scanner/server/prisma-scanner-db";
import { createInMemoryRateLimiter } from "@/features/scanner/server/rate-limiter";
import { createScanService } from "@/features/scanner/server/scan-service";
import { createScanAnalyzer } from "@/features/scanner/server/scanner-analyzer";
import type { ScannerHandlerDeps } from "@/features/scanner/server/scanner-handlers";
import { getServerEnv } from "@/lib/env";

const globalRateLimiter = createInMemoryRateLimiter();
const prismaScannerDb = createPrismaScannerDb();

export function getScannerHandlerDeps(): ScannerHandlerDeps {
  const env = getServerEnv();
  return {
    scanService: createScanService({
      db: prismaScannerDb,
      analyzer: createScanAnalyzer(env),
      rateLimiter: globalRateLimiter,
      providerName: env.AI_PROVIDER_MODE,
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
    })
  };
}
