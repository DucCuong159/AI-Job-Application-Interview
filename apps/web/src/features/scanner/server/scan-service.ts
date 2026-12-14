import {
  CV_MIN_TEXT_CHARS,
  createAtsAnalyzer,
  type EmailLanguage,
  type GeneratedCoverLetterEntry,
  type GeneratedCoverLettersMap,
  type GeneratedEmailEntry,
  type GeneratedEmailsMap,
  type IndustryType,
  type UpdateCoverLetterDraftInput,
  type UpdateEmailDraftInput
} from "@career-os/shared";
import type { Industry, JobLanguage } from "@prisma/client";
import type { GenerateCoverLetterParams } from "./cover-letter-generator";
import { convertCvToMarkdownDeterministic } from "./cv-markdown-converter";
import type { GenerateEmailParams } from "./email-generator";
import type { RateLimiter } from "./rate-limiter";
import type { ScanAnalyzer } from "./scanner-analyzer";
import {
  ScannerServiceError,
  type ApplicationListItem,
  type JobApplicationWithScan,
  type ScannerDb
} from "./scanner-db";

const AI_SCAN_TIMEOUT_MS = 30_000;

export interface CreateScanServiceInput {
  cvText: string;
  jdText: string;
  companyName?: string;
  jobTitle?: string;
  industry?: IndustryType;
}

export interface SaveDraftServiceInput {
  cvText: string;
}

export interface RescanServiceInput {
  cvText: string;
}

export interface ScanServiceDeps {
  db: ScannerDb;
  analyzer: ScanAnalyzer;
  rateLimiter: RateLimiter;
  providerName?: string;
  convertCvToMarkdown?: (rawCvText: string, signal?: AbortSignal) => Promise<string>;
  generateOutreachEmail?: (
    params: GenerateEmailParams,
    signal?: AbortSignal
  ) => Promise<GeneratedEmailEntry>;
  generateCoverLetter?: (
    params: GenerateCoverLetterParams,
    signal?: AbortSignal
  ) => Promise<GeneratedCoverLetterEntry>;
}

export interface ScanService {
  createScan(
    userId: string,
    input: CreateScanServiceInput
  ): Promise<JobApplicationWithScan>;
  getScanDetail(
    userId: string,
    applicationId: string
  ): Promise<JobApplicationWithScan>;
  listApplications(userId: string): Promise<ApplicationListItem[]>;
  deleteApplication(userId: string, applicationId: string): Promise<void>;
  saveDraft(
    userId: string,
    applicationId: string,
    input: SaveDraftServiceInput
  ): Promise<JobApplicationWithScan>;
  rescanApplication(
    userId: string,
    applicationId: string,
    input: RescanServiceInput
  ): Promise<JobApplicationWithScan>;
  generateEmail(
    userId: string,
    applicationId: string,
    language?: EmailLanguage
  ): Promise<{ email: GeneratedEmailEntry; generatedEmails: GeneratedEmailsMap }>;
  generateCoverLetter(
    userId: string,
    applicationId: string,
    language?: EmailLanguage
  ): Promise<{
    coverLetter: GeneratedCoverLetterEntry;
    generatedCoverLetters: GeneratedCoverLettersMap;
  }>;
  saveEmailDraft(
    userId: string,
    applicationId: string,
    input: UpdateEmailDraftInput
  ): Promise<{ email: GeneratedEmailEntry; generatedEmails: GeneratedEmailsMap }>;
  saveCoverLetterDraft(
    userId: string,
    applicationId: string,
    input: UpdateCoverLetterDraftInput
  ): Promise<{
    coverLetter: GeneratedCoverLetterEntry;
    generatedCoverLetters: GeneratedCoverLettersMap;
  }>;
}

/**
 * Orchestrates direct CV-JD scanning (running analysis + Markdown conversion in parallel),
 * deterministic draft auto-saving, rate limiting, and atomic persistence.
 */
export function createScanService(deps: ScanServiceDeps): ScanService {
  const providerName = deps.providerName ?? "mock";

  function assertRateLimit(userId: string): void {
    const result = deps.rateLimiter.checkAndConsume(userId);
    if (!result.allowed) {
      throw new ScannerServiceError(
        "Rate limit exceeded. Maximum 20 scans per hour.",
        429,
        "RATE_LIMIT_EXCEEDED"
      );
    }
  }

  async function requireScannedApplicationForOutreach(userId: string, applicationId: string) {
    assertRateLimit(userId);
    const existing = await deps.db.findApplicationByIdForUser(applicationId, userId);
    if (!existing || !existing.scanResult) {
      throw new ScannerServiceError(
        "Job application not found",
        404,
        "APPLICATION_NOT_FOUND"
      );
    }
    return { existing, scanResult: existing.scanResult };
  }

  return {
    async createScan(
      userId: string,
      input: CreateScanServiceInput
    ): Promise<JobApplicationWithScan> {
      assertRateLimit(userId);

      const cleanCv = input.cvText.trim();
      const deterministicMarkdown = convertCvToMarkdownDeterministic(cleanCv);
      const scanSignal = AbortSignal.timeout(AI_SCAN_TIMEOUT_MS);

      // Run AI analysis and Markdown conversion in parallel outside any database transaction.
      const markdownPromise = deps.convertCvToMarkdown
        ? deps.convertCvToMarkdown(cleanCv, scanSignal).catch(() => deterministicMarkdown)
        : Promise.resolve(deterministicMarkdown);

      const [aiOutput, convertedMarkdown] = await Promise.all([
        deps.analyzer.analyze({
          cvText: cleanCv,
          jdText: input.jdText,
          signal: scanSignal
        }),
        markdownPromise
      ]);

      const markdownCandidate = convertedMarkdown.trim();
      const snapshotText =
        markdownCandidate.length >= CV_MIN_TEXT_CHARS
          ? markdownCandidate
          : deterministicMarkdown.length >= CV_MIN_TEXT_CHARS
            ? deterministicMarkdown
            : cleanCv;

      const atsAnalysis = createAtsAnalyzer(aiOutput.jdKeywords, input.jdText)(snapshotText);

      const companyName =
        input.companyName?.trim() || aiOutput.companyName?.trim() || "Target Company";
      const jobTitle =
        input.jobTitle?.trim() || aiOutput.jobTitle?.trim() || "Target Role";
      const industry = (input.industry ?? aiOutput.industry) as Industry;

      return deps.db.transaction((tx) =>
        tx.createApplicationWithScan({
          userId,
          companyName,
          jobTitle,
          industry,
          language: aiOutput.language as JobLanguage,
          jdText: input.jdText,
          scannedCvText: snapshotText,
          cvTextSnapshot: snapshotText,
          scanResult: {
            matchScore: atsAnalysis.score,
            jdKeywords: aiOutput.jdKeywords,
            jobTitleAliases: aiOutput.jobTitleAliases ?? [],
            keyCompetencies: atsAnalysis.matchedKeywords,
            missingKeywords: atsAnalysis.missingKeywords,
            xyzSuggestions: aiOutput.xyzSuggestions,
            summary: aiOutput.summary,
            provider: providerName
          }
        })
      );
    },

    async getScanDetail(
      userId: string,
      applicationId: string
    ): Promise<JobApplicationWithScan> {
      const application = await deps.db.findApplicationByIdForUser(
        applicationId,
        userId
      );
      if (!application) {
        throw new ScannerServiceError(
          "Job application not found",
          404,
          "APPLICATION_NOT_FOUND"
        );
      }
      return application;
    },

    async listApplications(userId: string): Promise<ApplicationListItem[]> {
      return deps.db.listApplicationsForUser(userId);
    },

    async deleteApplication(userId: string, applicationId: string): Promise<void> {
      const deleted = await deps.db.deleteApplicationForUser(applicationId, userId);
      if (!deleted) {
        throw new ScannerServiceError(
          "Job application not found",
          404,
          "APPLICATION_NOT_FOUND"
        );
      }
    },

    async saveDraft(
      userId: string,
      applicationId: string,
      input: SaveDraftServiceInput
    ): Promise<JobApplicationWithScan> {
      const existing = await deps.db.findApplicationByIdForUser(
        applicationId,
        userId
      );
      if (!existing || !existing.scanResult) {
        throw new ScannerServiceError(
          "Job application not found",
          404,
          "APPLICATION_NOT_FOUND"
        );
      }

      const atsAnalysis = createAtsAnalyzer(
        existing.scanResult.jdKeywords,
        existing.jdText
      )(input.cvText);

      return deps.db.transaction((tx) =>
        tx.updateApplicationDraft({
          applicationId: existing.id,
          userId,
          cvTextSnapshot: input.cvText,
          matchScore: atsAnalysis.score,
          keyCompetencies: atsAnalysis.matchedKeywords,
          missingKeywords: atsAnalysis.missingKeywords
        })
      );
    },

    async rescanApplication(
      userId: string,
      applicationId: string,
      input: RescanServiceInput
    ): Promise<JobApplicationWithScan> {
      assertRateLimit(userId);

      const existing = await deps.db.findApplicationByIdForUser(
        applicationId,
        userId
      );
      if (!existing) {
        throw new ScannerServiceError(
          "Job application not found",
          404,
          "APPLICATION_NOT_FOUND"
        );
      }

      // Run AI analysis outside any database transaction.
      const aiOutput = await deps.analyzer.analyze({
        cvText: input.cvText,
        jdText: existing.jdText,
        signal: AbortSignal.timeout(AI_SCAN_TIMEOUT_MS)
      });

      const atsAnalysis = createAtsAnalyzer(aiOutput.jdKeywords, existing.jdText)(input.cvText);

      return deps.db.transaction((tx) =>
        tx.updateApplicationScan({
          applicationId: existing.id,
          userId,
          scannedCvText: input.cvText,
          cvTextSnapshot: input.cvText,
          scanResult: {
            matchScore: atsAnalysis.score,
            jdKeywords: aiOutput.jdKeywords,
            jobTitleAliases: aiOutput.jobTitleAliases ?? [],
            keyCompetencies: atsAnalysis.matchedKeywords,
            missingKeywords: atsAnalysis.missingKeywords,
            xyzSuggestions: aiOutput.xyzSuggestions,
            summary: aiOutput.summary,
            provider: providerName
          }
        })
      );
    },

    async generateEmail(
      userId: string,
      applicationId: string,
      language?: EmailLanguage
    ): Promise<{ email: GeneratedEmailEntry; generatedEmails: GeneratedEmailsMap }> {
      const { existing } = await requireScannedApplicationForOutreach(
        userId,
        applicationId
      );

      if (!deps.generateOutreachEmail) {
        throw new ScannerServiceError(
          "Email generator is not configured",
          500,
          "EMAIL_GENERATOR_UNAVAILABLE"
        );
      }

      const targetLanguage: EmailLanguage = language ?? existing.language;
      const email = await deps.generateOutreachEmail(
        {
          cvText: existing.cvTextSnapshot,
          jdText: existing.jdText,
          companyName: existing.companyName,
          jobTitle: existing.jobTitle,
          language: targetLanguage
        },
        AbortSignal.timeout(AI_SCAN_TIMEOUT_MS)
      );

      const key = targetLanguage === "VI" ? "application_vi" : "application_en";
      const updated = await deps.db.transaction((tx) =>
        tx.mergeGeneratedEmailEntry({
          applicationId: existing.id,
          userId,
          key,
          entry: email
        })
      );

      return {
        email,
        generatedEmails: updated.scanResult?.generatedEmails ?? { [key]: email }
      };
    },

    async generateCoverLetter(
      userId: string,
      applicationId: string,
      language?: EmailLanguage
    ): Promise<{
      coverLetter: GeneratedCoverLetterEntry;
      generatedCoverLetters: GeneratedCoverLettersMap;
    }> {
      const { existing } = await requireScannedApplicationForOutreach(
        userId,
        applicationId
      );

      if (!deps.generateCoverLetter) {
        throw new ScannerServiceError(
          "Cover letter generator is not configured",
          500,
          "COVER_LETTER_GENERATOR_UNAVAILABLE"
        );
      }

      const targetLanguage: EmailLanguage = language ?? existing.language;
      const coverLetter = await deps.generateCoverLetter(
        {
          cvText: existing.cvTextSnapshot,
          jdText: existing.jdText,
          companyName: existing.companyName,
          jobTitle: existing.jobTitle,
          language: targetLanguage
        },
        AbortSignal.timeout(AI_SCAN_TIMEOUT_MS)
      );

      const key = targetLanguage === "VI" ? "cover_letter_vi" : "cover_letter_en";
      const updated = await deps.db.transaction((tx) =>
        tx.mergeGeneratedCoverLetterEntry({
          applicationId: existing.id,
          userId,
          key,
          entry: coverLetter
        })
      );

      return {
        coverLetter,
        generatedCoverLetters: updated.scanResult?.generatedCoverLetters ?? {
          [key]: coverLetter
        }
      };
    },

    async saveEmailDraft(
      userId: string,
      applicationId: string,
      input: UpdateEmailDraftInput
    ): Promise<{ email: GeneratedEmailEntry; generatedEmails: GeneratedEmailsMap }> {
      const existing = await deps.db.findApplicationByIdForUser(applicationId, userId);
      if (!existing || !existing.scanResult) {
        throw new ScannerServiceError(
          "Job application not found",
          404,
          "APPLICATION_NOT_FOUND"
        );
      }

      const key = input.language === "VI" ? "application_vi" : "application_en";
      const previous =
        existing.scanResult.generatedEmails?.[key] ??
        (input.language === "EN" ? existing.scanResult.generatedEmails?.application : undefined);

      const email: GeneratedEmailEntry = {
        ...(input.recipientEmail ? { recipientEmail: input.recipientEmail } : {}),
        subject: input.subject,
        body: input.body,
        generatedAt: previous?.generatedAt ?? new Date().toISOString()
      };

      const updated = await deps.db.transaction((tx) =>
        tx.mergeGeneratedEmailEntry({
          applicationId: existing.id,
          userId,
          key,
          entry: email
        })
      );

      return {
        email,
        generatedEmails: updated.scanResult?.generatedEmails ?? { [key]: email }
      };
    },

    async saveCoverLetterDraft(
      userId: string,
      applicationId: string,
      input: UpdateCoverLetterDraftInput
    ): Promise<{
      coverLetter: GeneratedCoverLetterEntry;
      generatedCoverLetters: GeneratedCoverLettersMap;
    }> {
      const existing = await deps.db.findApplicationByIdForUser(applicationId, userId);
      if (!existing || !existing.scanResult) {
        throw new ScannerServiceError(
          "Job application not found",
          404,
          "APPLICATION_NOT_FOUND"
        );
      }

      const key = input.language === "VI" ? "cover_letter_vi" : "cover_letter_en";
      const previous = existing.scanResult.generatedCoverLetters?.[key];
      const coverLetter: GeneratedCoverLetterEntry = {
        content: input.content,
        generatedAt: previous?.generatedAt ?? new Date().toISOString()
      };

      const updated = await deps.db.transaction((tx) =>
        tx.mergeGeneratedCoverLetterEntry({
          applicationId: existing.id,
          userId,
          key,
          entry: coverLetter
        })
      );

      return {
        coverLetter,
        generatedCoverLetters: updated.scanResult?.generatedCoverLetters ?? {
          [key]: coverLetter
        }
      };
    }
  };
}
