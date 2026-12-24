import { ApplicationStatus, Prisma, type PrismaClient } from "@prisma/client";
import {
  generatedCoverLettersMapSchema,
  generatedEmailsMapSchema,
  type ApplicationListItem,
  type GeneratedCoverLettersMap,
  type GeneratedEmailsMap,
  type JobApplicationWithScan,
  type ScanResultRecord,
  type XyzSuggestion,
} from "@career-os/shared";
import {
  ScannerServiceError,
  type CreateApplicationWithScanInput,
  type MergeGeneratedCoverLetterInput,
  type MergeGeneratedEmailInput,
  type ScannerDb,
  type ScannerTx,
  type UpdateApplicationDraftInput,
  type UpdateApplicationScanInput,
} from "./scanner-db";

const scanResultSelect = {
  id: true,
  jobApplicationId: true,
  matchScore: true,
  jdKeywords: true,
  jobTitleAliases: true,
  keyCompetencies: true,
  missingKeywords: true,
  xyzSuggestions: true,
  summary: true,
  provider: true,
  generatedEmails: true,
  generatedCoverLetters: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ScanResultSelect;

const applicationWithScanSelect = {
  id: true,
  userId: true,
  companyName: true,
  jobTitle: true,
  industryGroup: true,
  discipline: true,
  role: true,
  language: true,
  jdText: true,
  scannedCvText: true,
  cvTextSnapshot: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  scanResult: {
    select: scanResultSelect,
  },
} satisfies Prisma.JobApplicationSelect;

function toStringArray(value: Prisma.JsonValue): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function toXyzSuggestions(value: Prisma.JsonValue): XyzSuggestion[] {
  if (!Array.isArray(value)) return [];
  const items: XyzSuggestion[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (
      typeof record.original === "string" &&
      typeof record.rewritten === "string" &&
      typeof record.reason === "string"
    ) {
      items.push({
        ...(typeof record.sectionContext === "string" ||
        record.sectionContext === null
          ? { sectionContext: record.sectionContext }
          : {}),
        original: record.original,
        rewritten: record.rewritten,
        reason: record.reason,
      });
    }
  }
  return items;
}

function parseJsonMap<T>(
  value: Prisma.JsonValue | null,
  schema: {
    safeParse: (
      input: unknown,
    ) => { success: true; data: T } | { success: false };
  },
): T | null {
  if (!value || typeof value !== "object") return null;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function toGeneratedEmails(
  value: Prisma.JsonValue | null,
): GeneratedEmailsMap | null {
  return parseJsonMap(value, generatedEmailsMapSchema);
}

function toGeneratedCoverLetters(
  value: Prisma.JsonValue | null,
): GeneratedCoverLettersMap | null {
  return parseJsonMap(value, generatedCoverLettersMapSchema);
}

function mapScanResult(
  raw: Prisma.ScanResultGetPayload<{ select: typeof scanResultSelect }>,
): ScanResultRecord {
  return {
    id: raw.id,
    jobApplicationId: raw.jobApplicationId,
    matchScore: raw.matchScore,
    jdKeywords: toStringArray(raw.jdKeywords),
    jobTitleAliases: toStringArray(raw.jobTitleAliases),
    keyCompetencies: toStringArray(raw.keyCompetencies),
    missingKeywords: toStringArray(raw.missingKeywords),
    xyzSuggestions: toXyzSuggestions(raw.xyzSuggestions),
    summary: raw.summary,
    provider: raw.provider,
    generatedEmails: toGeneratedEmails(raw.generatedEmails),
    generatedCoverLetters: toGeneratedCoverLetters(raw.generatedCoverLetters),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function mapApplicationWithScan(
  raw: Prisma.JobApplicationGetPayload<{
    select: typeof applicationWithScanSelect;
  }>,
): JobApplicationWithScan {
  return {
    ...raw,
    scanResult: raw.scanResult ? mapScanResult(raw.scanResult) : null,
  };
}

async function mergeOutreachJsonKey(
  tx: Prisma.TransactionClient,
  column: "generatedEmails" | "generatedCoverLetters",
  applicationId: string,
  userId: string,
  key: string,
  entry: unknown,
): Promise<JobApplicationWithScan> {
  const colSql = Prisma.raw(`"${column}"`);
  const affected = await tx.$executeRaw`
    UPDATE "scan_results" AS sr
    SET ${colSql} = jsonb_set(
      COALESCE(sr.${colSql}, '{}'::jsonb),
      ARRAY[${key}]::text[],
      ${JSON.stringify(entry)}::jsonb,
      true
    ),
    "updatedAt" = NOW()
    FROM "job_applications" AS ja
    WHERE sr."jobApplicationId" = ja."id"
      AND ja."id" = ${applicationId}
      AND ja."userId" = ${userId}
  `;
  if (affected === 0) {
    throw new ScannerServiceError(
      "Job application not found",
      404,
      "APPLICATION_NOT_FOUND",
    );
  }

  const updated = await tx.jobApplication.findFirst({
    relationLoadStrategy: "join",
    where: { id: applicationId, userId },
    select: applicationWithScanSelect,
  });
  if (!updated) {
    throw new ScannerServiceError(
      "Job application not found",
      404,
      "APPLICATION_NOT_FOUND",
    );
  }
  return mapApplicationWithScan(updated);
}

function createScannerTx(tx: Prisma.TransactionClient): ScannerTx {
  return {
    async createApplicationWithScan(
      input: CreateApplicationWithScanInput,
    ): Promise<JobApplicationWithScan> {
      const created = await tx.jobApplication.create({
        data: {
          userId: input.userId,
          companyName: input.companyName,
          jobTitle: input.jobTitle,
          industryGroup: input.industryGroup,
          discipline: input.discipline,
          role: input.role,
          language: input.language,
          jdText: input.jdText,
          scannedCvText: input.scannedCvText,
          cvTextSnapshot: input.cvTextSnapshot,
          status: ApplicationStatus.SCANNED,
          scanResult: {
            create: {
              matchScore: input.scanResult.matchScore,
              jdKeywords: input.scanResult.jdKeywords,
              jobTitleAliases: input.scanResult.jobTitleAliases,
              keyCompetencies: input.scanResult.keyCompetencies,
              missingKeywords: input.scanResult.missingKeywords,
              xyzSuggestions: input.scanResult.xyzSuggestions,
              summary: input.scanResult.summary,
              provider: input.scanResult.provider,
            },
          },
        },
        select: applicationWithScanSelect,
      });
      return mapApplicationWithScan(created);
    },

    async updateApplicationScan(
      input: UpdateApplicationScanInput,
    ): Promise<JobApplicationWithScan> {
      const updated = await tx.jobApplication.update({
        where: {
          id: input.applicationId,
          userId: input.userId,
        },
        data: {
          scannedCvText: input.scannedCvText,
          cvTextSnapshot: input.cvTextSnapshot,
          scanResult: {
            upsert: {
              create: {
                matchScore: input.scanResult.matchScore,
                jdKeywords: input.scanResult.jdKeywords,
                jobTitleAliases: input.scanResult.jobTitleAliases,
                keyCompetencies: input.scanResult.keyCompetencies,
                missingKeywords: input.scanResult.missingKeywords,
                xyzSuggestions: input.scanResult.xyzSuggestions,
                summary: input.scanResult.summary,
                provider: input.scanResult.provider,
              },
              update: {
                matchScore: input.scanResult.matchScore,
                jdKeywords: input.scanResult.jdKeywords,
                jobTitleAliases: input.scanResult.jobTitleAliases,
                keyCompetencies: input.scanResult.keyCompetencies,
                missingKeywords: input.scanResult.missingKeywords,
                xyzSuggestions: input.scanResult.xyzSuggestions,
                summary: input.scanResult.summary,
                provider: input.scanResult.provider,
              },
            },
          },
        },
        select: applicationWithScanSelect,
      });
      return mapApplicationWithScan(updated);
    },

    async updateApplicationDraft(
      input: UpdateApplicationDraftInput,
    ): Promise<JobApplicationWithScan> {
      const updated = await tx.jobApplication.update({
        where: {
          id: input.applicationId,
          userId: input.userId,
        },
        data: {
          cvTextSnapshot: input.cvTextSnapshot,
          scanResult: {
            update: {
              matchScore: input.matchScore,
              keyCompetencies: input.keyCompetencies,
              missingKeywords: input.missingKeywords,
            },
          },
        },
        select: applicationWithScanSelect,
      });
      return mapApplicationWithScan(updated);
    },

    async mergeGeneratedEmailEntry(
      input: MergeGeneratedEmailInput,
    ): Promise<JobApplicationWithScan> {
      return mergeOutreachJsonKey(
        tx,
        "generatedEmails",
        input.applicationId,
        input.userId,
        input.key,
        input.entry,
      );
    },

    async mergeGeneratedCoverLetterEntry(
      input: MergeGeneratedCoverLetterInput,
    ): Promise<JobApplicationWithScan> {
      return mergeOutreachJsonKey(
        tx,
        "generatedCoverLetters",
        input.applicationId,
        input.userId,
        input.key,
        input.entry,
      );
    },
  };
}

export function createPrismaScannerDb(client: PrismaClient): ScannerDb {
  return {
    async findApplicationByIdForUser(
      id: string,
      userId: string,
    ): Promise<JobApplicationWithScan | null> {
      const record = await client.jobApplication.findFirst({
        relationLoadStrategy: "join",
        where: { id, userId },
        select: applicationWithScanSelect,
      });
      return record ? mapApplicationWithScan(record) : null;
    },

    async deleteApplicationForUser(
      id: string,
      userId: string,
    ): Promise<boolean> {
      const result = await client.jobApplication.deleteMany({
        where: { id, userId },
      });
      return result.count > 0;
    },

    async listApplicationsForUser(
      userId: string,
    ): Promise<ApplicationListItem[]> {
      const rows = await client.jobApplication.findMany({
        relationLoadStrategy: "join",
        where: { userId },
        orderBy: { updatedAt: "desc" },
        take: 50,
        select: {
          id: true,
          companyName: true,
          jobTitle: true,
          industryGroup: true,
          discipline: true,
          role: true,
          language: true,
          jdText: true,
          scannedCvText: true,
          cvTextSnapshot: true,
          status: true,
          createdAt: true,
          updatedAt: true,
          scanResult: {
            select: {
              matchScore: true,
              jdKeywords: true,
              missingKeywords: true,
              provider: true,
            },
          },
        },
      });

      return rows.map((row) => {
        const cleanJd = row.jdText.replace(/\s+/g, " ").trim();
        const jdPreview =
          cleanJd.length > 180 ? `${cleanJd.slice(0, 177)}...` : cleanJd;
        return {
          id: row.id,
          companyName: row.companyName,
          jobTitle: row.jobTitle,
          industryGroup: row.industryGroup,
          discipline: row.discipline,
          role: row.role,
          language: row.language,
          jdPreview,
          isEdited: row.cvTextSnapshot !== row.scannedCvText,
          status: row.status,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
          scanResult: row.scanResult
            ? {
                matchScore: row.scanResult.matchScore,
                jdKeywords: toStringArray(row.scanResult.jdKeywords),
                missingKeywords: toStringArray(row.scanResult.missingKeywords),
                provider: row.scanResult.provider,
              }
            : null,
        };
      });
    },

    async transaction<T>(fn: (tx: ScannerTx) => Promise<T>): Promise<T> {
      return client.$transaction((tx) => fn(createScannerTx(tx)));
    },
  };
}
