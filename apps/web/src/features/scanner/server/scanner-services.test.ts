import { describe, expect, it, vi } from "vitest";
import { ApplicationStatus, Industry, JobLanguage } from "@prisma/client";
import { createInMemoryRateLimiter } from "./rate-limiter";
import { createScanService } from "./scan-service";
import type { AiScanOutput, ScanAnalyzer } from "./scanner-analyzer";
import {
  ScannerServiceError,
  type ApplicationListItem,
  type CreateApplicationWithScanInput,
  type JobApplicationWithScan,
  type MergeGeneratedCoverLetterInput,
  type MergeGeneratedEmailInput,
  type ScannerDb,
  type ScannerTx,
  type UpdateApplicationDraftInput,
  type UpdateApplicationScanInput
} from "./scanner-db";

function createFakeScannerDb(): {
  db: ScannerDb;
  apps: Map<string, JobApplicationWithScan>;
  txCount: () => number;
} {
  let apps = new Map<string, JobApplicationWithScan>();
  let idSeq = 1;
  let transactions = 0;

  function makeTx(txApps: Map<string, JobApplicationWithScan>): ScannerTx {
    return {
      async createApplicationWithScan(
        input: CreateApplicationWithScanInput
      ): Promise<JobApplicationWithScan> {
        const now = new Date();
        const appId = `app-${idSeq++}`;
        const scanId = `scan-${idSeq++}`;
        const record: JobApplicationWithScan = {
          id: appId,
          userId: input.userId,
          companyName: input.companyName,
          jobTitle: input.jobTitle,
          industry: input.industry,
          language: input.language,
          jdText: input.jdText,
          scannedCvText: input.scannedCvText,
          cvTextSnapshot: input.cvTextSnapshot,
          status: ApplicationStatus.SCANNED,
          createdAt: now,
          updatedAt: now,
          scanResult: {
            id: scanId,
            jobApplicationId: appId,
            matchScore: input.scanResult.matchScore,
            jdKeywords: [...input.scanResult.jdKeywords],
            jobTitleAliases: [...input.scanResult.jobTitleAliases],
            keyCompetencies: [...input.scanResult.keyCompetencies],
            missingKeywords: [...input.scanResult.missingKeywords],
            xyzSuggestions: [...input.scanResult.xyzSuggestions],
            summary: input.scanResult.summary,
            provider: input.scanResult.provider,
            generatedEmails: null,
            generatedCoverLetters: null,
            createdAt: now,
            updatedAt: now
          }
        };
        txApps.set(appId, record);
        return structuredClone(record);
      },

      async updateApplicationScan(
        input: UpdateApplicationScanInput
      ): Promise<JobApplicationWithScan> {
        const existing = txApps.get(input.applicationId);
        if (!existing || existing.userId !== input.userId) {
          throw new Error("Application not found in tx");
        }
        const now = new Date();
        const updated: JobApplicationWithScan = {
          ...existing,
          scannedCvText: input.scannedCvText,
          cvTextSnapshot: input.cvTextSnapshot,
          updatedAt: now,
          scanResult: {
            id: existing.scanResult?.id ?? `scan-${idSeq++}`,
            jobApplicationId: existing.id,
            matchScore: input.scanResult.matchScore,
            jdKeywords: [...input.scanResult.jdKeywords],
            jobTitleAliases: [...input.scanResult.jobTitleAliases],
            keyCompetencies: [...input.scanResult.keyCompetencies],
            missingKeywords: [...input.scanResult.missingKeywords],
            xyzSuggestions: [...input.scanResult.xyzSuggestions],
            summary: input.scanResult.summary,
            provider: input.scanResult.provider,
            generatedEmails: existing.scanResult?.generatedEmails ?? null,
            generatedCoverLetters: existing.scanResult?.generatedCoverLetters ?? null,
            createdAt: existing.scanResult?.createdAt ?? now,
            updatedAt: now
          }
        };
        txApps.set(existing.id, updated);
        return structuredClone(updated);
      },

      async updateApplicationDraft(
        input: UpdateApplicationDraftInput
      ): Promise<JobApplicationWithScan> {
        const existing = txApps.get(input.applicationId);
        if (!existing || existing.userId !== input.userId || !existing.scanResult) {
          throw new Error("Application not found in tx");
        }
        const now = new Date();
        const updated: JobApplicationWithScan = {
          ...existing,
          cvTextSnapshot: input.cvTextSnapshot,
          updatedAt: now,
          scanResult: {
            ...existing.scanResult,
            matchScore: input.matchScore,
            keyCompetencies: [...input.keyCompetencies],
            missingKeywords: [...input.missingKeywords],
            updatedAt: now
          }
        };
        txApps.set(existing.id, updated);
        return structuredClone(updated);
      },

      async mergeGeneratedEmailEntry(
        input: MergeGeneratedEmailInput
      ): Promise<JobApplicationWithScan> {
        const existing = txApps.get(input.applicationId);
        if (!existing || existing.userId !== input.userId || !existing.scanResult) {
          throw new Error("Application not found in tx");
        }
        const now = new Date();
        const updated: JobApplicationWithScan = {
          ...existing,
          scanResult: {
            ...existing.scanResult,
            generatedEmails: {
              ...(existing.scanResult.generatedEmails ?? {}),
              [input.key]: structuredClone(input.entry)
            },
            updatedAt: now
          }
        };
        txApps.set(existing.id, updated);
        return structuredClone(updated);
      },

      async mergeGeneratedCoverLetterEntry(
        input: MergeGeneratedCoverLetterInput
      ): Promise<JobApplicationWithScan> {
        const existing = txApps.get(input.applicationId);
        if (!existing || existing.userId !== input.userId || !existing.scanResult) {
          throw new Error("Application not found in tx");
        }
        const now = new Date();
        const updated: JobApplicationWithScan = {
          ...existing,
          scanResult: {
            ...existing.scanResult,
            generatedCoverLetters: {
              ...(existing.scanResult.generatedCoverLetters ?? {}),
              [input.key]: structuredClone(input.entry)
            },
            updatedAt: now
          }
        };
        txApps.set(existing.id, updated);
        return structuredClone(updated);
      }
    };
  }

  const db: ScannerDb = {
    async findApplicationByIdForUser(
      id: string,
      userId: string
    ): Promise<JobApplicationWithScan | null> {
      const app = apps.get(id);
      if (!app || app.userId !== userId) return null;
      return structuredClone(app);
    },

    async deleteApplicationForUser(id: string, userId: string): Promise<boolean> {
      const app = apps.get(id);
      if (!app || app.userId !== userId) return false;
      apps.delete(id);
      return true;
    },

    async listApplicationsForUser(userId: string): Promise<ApplicationListItem[]> {
      return Array.from(apps.values())
        .filter((app) => app.userId === userId)
        .map((app) => ({
          id: app.id,
          companyName: app.companyName,
          jobTitle: app.jobTitle,
          industry: app.industry,
          language: app.language,
          jdPreview: app.jdText.slice(0, 180),
          isEdited: app.cvTextSnapshot !== app.scannedCvText,
          status: app.status,
          createdAt: app.createdAt,
          updatedAt: app.updatedAt,
          scanResult: app.scanResult
            ? {
                matchScore: app.scanResult.matchScore,
                missingKeywords: [...app.scanResult.missingKeywords],
                provider: app.scanResult.provider
              }
            : null
        }));
    },

    async transaction<T>(fn: (tx: ScannerTx) => Promise<T>): Promise<T> {
      transactions += 1;
      const snapshotApps = structuredClone(apps);
      try {
        const result = await fn(makeTx(snapshotApps));
        apps = snapshotApps;
        return result;
      } catch (err) {
        throw err;
      }
    }
  };

  return {
    db,
    get apps() {
      return apps;
    },
    txCount: () => transactions
  };
}

function createStubAnalyzer(output?: Partial<AiScanOutput>): ScanAnalyzer {
  return {
    async analyze(): Promise<AiScanOutput> {
      return {
        language: JobLanguage.EN,
        industry: Industry.MARKETING,
        companyName: "Acme Corp",
        jobTitle: "Growth Lead",
        jdKeywords: ["HubSpot", "GA4", "Mixpanel", "SQL"],
        xyzSuggestions: [
          {
            original: "Managed ads",
            rewritten: "Scaled paid ads by 30% using GA4 attribution",
            reason: "Adds measurable impact"
          }
        ],
        summary: "Strong match overall.",
        ...output
      };
    }
  };
}

describe("Scanner Services (Direct Scan + Draft Auto-Save)", () => {
  it("runs analyzer + Markdown converter in parallel and persists identical scannedCvText and cvTextSnapshot", async () => {
    const fake = createFakeScannerDb();
    const expectedMd =
      "# Growth Candidate\n[candidate@example.com](mailto:candidate@example.com)\n\n## SKILLS\nHubSpot, SQL analytics across enterprise SaaS.";
    const convertCvToMarkdown = vi.fn(async () => expectedMd);

    const scanService = createScanService({
      db: fake.db,
      analyzer: createStubAnalyzer({ jdKeywords: ["HubSpot", "GA4", "Mixpanel", "SQL"] }),
      convertCvToMarkdown,
      rateLimiter: createInMemoryRateLimiter()
    });

    const app = await scanService.createScan("user-1", {
      cvText:
        "Growth Candidate candidate@example.com Skilled in HubSpot CRM and SQL analytics across B2B acquisition funnels and growth.",
      jdText: "Need HubSpot, GA4, Mixpanel, SQL for our APAC growth marketing team."
    });

    expect(convertCvToMarkdown).toHaveBeenCalledTimes(1);
    expect(app.scannedCvText).toBe(expectedMd);
    expect(app.cvTextSnapshot).toBe(expectedMd);
    expect(app.companyName).toBe("Acme Corp");
    expect(app.jobTitle).toBe("Growth Lead");
    expect(app.scanResult?.keyCompetencies).toEqual(["HubSpot", "SQL"]);
    expect(app.scanResult?.missingKeywords).toEqual(["GA4", "Mixpanel"]);
  });

  it("saves Markdown draft deterministically without calling AI or consuming rate limit, keeping scannedCvText baseline", async () => {
    const fake = createFakeScannerDb();
    const analyzeSpy = vi.fn(async () => ({
      language: JobLanguage.EN,
      industry: Industry.MARKETING,
      companyName: "Acme Corp",
      jobTitle: "Growth Lead",
      jdKeywords: ["HubSpot", "GA4", "Mixpanel", "SQL"],
      xyzSuggestions: [],
      summary: "Strong match."
    }));
    const rateLimiter = createInMemoryRateLimiter({ maxRequests: 1, windowMs: 60_000 });

    const scanService = createScanService({
      db: fake.db,
      analyzer: { analyze: analyzeSpy },
      convertCvToMarkdown: async (text) => text,
      rateLimiter
    });

    const initialCv =
      "# Minh Tran\n## SKILLS\nSkilled in HubSpot and SQL analytics with 4 years scaling B2B SaaS funnels across APAC markets.";
    const created = await scanService.createScan("user-1", {
      cvText: initialCv,
      jdText: "Need HubSpot, GA4, Mixpanel, SQL for senior growth marketing."
    });

    expect(analyzeSpy).toHaveBeenCalledTimes(1);

    // Exhausted the 1 req limit, yet saveDraft must still succeed without calling AI
    const editedCv = `${initialCv}\n- Implemented GA4 and Mixpanel cohorts lifting conversion by 25%.`;
    const updated = await scanService.saveDraft("user-1", created.id, {
      cvText: editedCv
    });

    expect(analyzeSpy).toHaveBeenCalledTimes(1);
    expect(updated.scannedCvText).toBe(initialCv);
    expect(updated.cvTextSnapshot).toBe(editedCv);
    expect(updated.scanResult?.missingKeywords).toEqual([]);
    expect(updated.scanResult?.keyCompetencies).toEqual(["HubSpot", "GA4", "Mixpanel", "SQL"]);

    const list = await scanService.listApplications("user-1");
    expect(list[0]?.isEdited).toBe(true);
  });

  it("enforces IDOR protection across get, saveDraft, rescan, and delete", async () => {
    const fake = createFakeScannerDb();
    const scanService = createScanService({
      db: fake.db,
      analyzer: createStubAnalyzer(),
      rateLimiter: createInMemoryRateLimiter()
    });

    const userBApp = await scanService.createScan("user-b", {
      cvText: "Experienced Growth Marketing Manager with HubSpot, GA4, SQL, and Mixpanel expertise.",
      jdText: "Looking for HubSpot and Mixpanel expertise."
    });

    await expect(scanService.getScanDetail("user-a", userBApp.id)).rejects.toMatchObject({
      statusCode: 404,
      code: "APPLICATION_NOT_FOUND"
    });
    await expect(
      scanService.saveDraft("user-a", userBApp.id, { cvText: "B".repeat(120) })
    ).rejects.toMatchObject({
      statusCode: 404,
      code: "APPLICATION_NOT_FOUND"
    });
    await expect(
      scanService.rescanApplication("user-a", userBApp.id, { cvText: "B".repeat(120) })
    ).rejects.toMatchObject({
      statusCode: 404,
      code: "APPLICATION_NOT_FOUND"
    });
    await expect(scanService.deleteApplication("user-a", userBApp.id)).rejects.toMatchObject({
      statusCode: 404,
      code: "APPLICATION_NOT_FOUND"
    });
  });

  it("leaves DB untouched when AI analyzer fails and updates scannedCvText on rescan", async () => {
    const fake = createFakeScannerDb();
    const failingAnalyzer: ScanAnalyzer = {
      async analyze() {
        throw new Error("Gemini upstream 503");
      }
    };
    const scanService = createScanService({
      db: fake.db,
      analyzer: failingAnalyzer,
      rateLimiter: createInMemoryRateLimiter()
    });

    await expect(
      scanService.createScan("user-1", {
        cvText: "Experienced TypeScript and Node.js engineer building scalable systems.",
        jdText: "Need TypeScript."
      })
    ).rejects.toThrow("Gemini upstream 503");
    expect(fake.txCount()).toBe(0);
    expect(fake.apps.size).toBe(0);

    const workingService = createScanService({
      db: fake.db,
      analyzer: createStubAnalyzer({ jdKeywords: ["HubSpot", "Mixpanel"] }),
      convertCvToMarkdown: async (text) => text,
      rateLimiter: createInMemoryRateLimiter()
    });
    const created = await workingService.createScan("user-1", {
      cvText: "HubSpot specialist building acquisition campaigns and CRM automation.",
      jdText: "Need HubSpot and Mixpanel."
    });
    const rescanned = await workingService.rescanApplication("user-1", created.id, {
      cvText: "HubSpot and Mixpanel specialist building acquisition campaigns."
    });
    expect(rescanned.scannedCvText).toBe(
      "HubSpot and Mixpanel specialist building acquisition campaigns."
    );
    expect(rescanned.cvTextSnapshot).toBe(rescanned.scannedCvText);
  });

  it("enforces 20 requests/hour/user rate limit on createScan with injectable clock", async () => {
    let nowMs = 1_000_000;
    const rateLimiter = createInMemoryRateLimiter({
      maxRequests: 20,
      windowMs: 60 * 60 * 1000,
      now: () => nowMs
    });
    const fake = createFakeScannerDb();
    const scanService = createScanService({
      db: fake.db,
      analyzer: createStubAnalyzer(),
      convertCvToMarkdown: async (text) => text,
      rateLimiter
    });

    for (let i = 0; i < 20; i++) {
      await scanService.createScan("user-1", {
        cvText: "HubSpot specialist with extensive CRM and growth analytics experience across SaaS.",
        jdText: "Need HubSpot."
      });
    }

    await expect(
      scanService.createScan("user-1", {
        cvText: "HubSpot specialist with extensive CRM and growth analytics experience across SaaS.",
        jdText: "Need HubSpot."
      })
    ).rejects.toBeInstanceOf(ScannerServiceError);

    nowMs += 60 * 60 * 1000 + 1;

    const allowedAgain = await scanService.createScan("user-1", {
      cvText: "HubSpot specialist with extensive CRM and growth analytics experience across SaaS.",
      jdText: "Need HubSpot."
    });
    expect(allowedAgain.id).toBeTruthy();
  });

  it("generates and persists EN and VI cover letters independently with ownership check", async () => {
    const { db } = createFakeScannerDb();
    const generateCoverLetter = vi.fn(async ({ language, companyName }) => ({
      content:
        language === "VI"
          ? `Kính gửi ${companyName},\n\nTôi ứng tuyển.\n\nTrân trọng,\nMinh`
          : `Dear ${companyName},\n\nI am applying.\n\nSincerely,\nMinh`,
      generatedAt: "2026-01-01T00:00:00.000Z"
    }));
    const scanService = createScanService({
      db,
      analyzer: createStubAnalyzer(),
      rateLimiter: createInMemoryRateLimiter({ maxRequests: 20, windowMs: 3600_000 }),
      generateCoverLetter
    });

    const created = await scanService.createScan("user-1", {
      cvText: "Senior Engineer experienced with TypeScript and Next.js enterprise platforms.",
      jdText: "Looking for Senior Engineer at Fox AI.",
      companyName: "Fox AI",
      jobTitle: "Frontend Developer"
    });

    const enResult = await scanService.generateCoverLetter("user-1", created.id, "EN");
    expect(enResult.coverLetter.content).toContain("Dear Fox AI");
    expect(enResult.generatedCoverLetters.cover_letter_en?.content).toContain("Dear Fox AI");

    const viResult = await scanService.generateCoverLetter("user-1", created.id, "VI");
    expect(viResult.coverLetter.content).toContain("Kính gửi Fox AI");
    expect(viResult.generatedCoverLetters.cover_letter_en?.content).toContain("Dear Fox AI");
    expect(viResult.generatedCoverLetters.cover_letter_vi?.content).toContain("Kính gửi Fox AI");

    const [parallelEn, parallelVi] = await Promise.all([
      scanService.generateCoverLetter("user-1", created.id, "EN"),
      scanService.generateCoverLetter("user-1", created.id, "VI")
    ]);
    expect(parallelEn.coverLetter.content).toContain("Dear Fox AI");
    expect(parallelVi.generatedCoverLetters.cover_letter_en?.content).toContain("Dear Fox AI");
    expect(parallelVi.generatedCoverLetters.cover_letter_vi?.content).toContain("Kính gửi Fox AI");

    await expect(
      scanService.generateCoverLetter("other-user", created.id, "EN")
    ).rejects.toMatchObject({ statusCode: 404, code: "APPLICATION_NOT_FOUND" });
  });

  it("auto-saves manual email and cover letter draft edits per language without overwriting other tabs", async () => {
    const { db } = createFakeScannerDb();
    const scanService = createScanService({
      db,
      analyzer: createStubAnalyzer(),
      rateLimiter: createInMemoryRateLimiter({ maxRequests: 20, windowMs: 3600_000 })
    });

    const created = await scanService.createScan("user-1", {
      cvText: "Senior Engineer experienced with TypeScript and Next.js enterprise platforms.",
      jdText: "Looking for Senior Engineer at Fox AI.",
      companyName: "Fox AI",
      jobTitle: "Frontend Developer"
    });

    const enSaved = await scanService.saveEmailDraft("user-1", created.id, {
      language: "EN",
      subject: "Edited Subject EN",
      body: "Edited Body EN"
    });
    expect(enSaved.email.subject).toBe("Edited Subject EN");
    expect(enSaved.generatedEmails.application_en?.body).toBe("Edited Body EN");

    const viSaved = await scanService.saveEmailDraft("user-1", created.id, {
      language: "VI",
      subject: "Tiêu đề VI",
      body: "Nội dung VI"
    });
    expect(viSaved.generatedEmails.application_en?.body).toBe("Edited Body EN");
    expect(viSaved.generatedEmails.application_vi?.body).toBe("Nội dung VI");

    const clEnSaved = await scanService.saveCoverLetterDraft("user-1", created.id, {
      language: "EN",
      content: "Edited Cover Letter EN"
    });
    expect(clEnSaved.coverLetter.content).toBe("Edited Cover Letter EN");

    await expect(
      scanService.saveCoverLetterDraft("other-user", created.id, {
        language: "EN",
        content: "Unauthorized"
      })
    ).rejects.toMatchObject({ statusCode: 404, code: "APPLICATION_NOT_FOUND" });
  });
});
