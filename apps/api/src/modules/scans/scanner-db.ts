import type {
  ApplicationListItem,
  ApplicationStatusType,
  GeneratedCoverLetterEntry,
  GeneratedEmailEntry,
  JobApplicationWithScan,
  JobLanguageType,
  ScanResultRecord,
  XyzSuggestion
} from "@career-os/shared";

export class ScannerServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = "ScannerServiceError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export type {
  ApplicationListItem,
  ApplicationStatusType,
  JobApplicationWithScan,
  JobLanguageType,
  ScanResultRecord
};

export interface CreateApplicationWithScanInput {
  userId: string;
  companyName: string;
  jobTitle: string;
  industryGroup: string | null;
  discipline: string | null;
  role: string | null;
  language: JobLanguageType;
  jdText: string;
  scannedCvText: string;
  cvTextSnapshot: string;
  scanResult: {
    matchScore: number;
    jdKeywords: string[];
    jobTitleAliases: string[];
    keyCompetencies: string[];
    missingKeywords: string[];
    xyzSuggestions: XyzSuggestion[];
    summary: string;
    provider: string;
  };
}

export interface UpdateApplicationScanInput {
  applicationId: string;
  userId: string;
  scannedCvText: string;
  cvTextSnapshot: string;
  scanResult: {
    matchScore: number;
    jdKeywords: string[];
    jobTitleAliases: string[];
    keyCompetencies: string[];
    missingKeywords: string[];
    xyzSuggestions: XyzSuggestion[];
    summary: string;
    provider: string;
  };
}

export interface UpdateApplicationDraftInput {
  applicationId: string;
  userId: string;
  cvTextSnapshot: string;
  matchScore: number;
  keyCompetencies: string[];
  missingKeywords: string[];
}

export interface MergeGeneratedEmailInput {
  applicationId: string;
  userId: string;
  key: "application_en" | "application_vi";
  entry: GeneratedEmailEntry;
}

export interface MergeGeneratedCoverLetterInput {
  applicationId: string;
  userId: string;
  key: "cover_letter_en" | "cover_letter_vi";
  entry: GeneratedCoverLetterEntry;
}

export interface ScannerTx {
  createApplicationWithScan(
    input: CreateApplicationWithScanInput
  ): Promise<JobApplicationWithScan>;
  updateApplicationScan(
    input: UpdateApplicationScanInput
  ): Promise<JobApplicationWithScan>;
  updateApplicationDraft(
    input: UpdateApplicationDraftInput
  ): Promise<JobApplicationWithScan>;
  mergeGeneratedEmailEntry(
    input: MergeGeneratedEmailInput
  ): Promise<JobApplicationWithScan>;
  mergeGeneratedCoverLetterEntry(
    input: MergeGeneratedCoverLetterInput
  ): Promise<JobApplicationWithScan>;
}

export interface ScannerDb {
  findApplicationByIdForUser(
    id: string,
    userId: string
  ): Promise<JobApplicationWithScan | null>;
  deleteApplicationForUser(id: string, userId: string): Promise<boolean>;
  listApplicationsForUser(userId: string): Promise<ApplicationListItem[]>;
  transaction<T>(fn: (tx: ScannerTx) => Promise<T>): Promise<T>;
}
