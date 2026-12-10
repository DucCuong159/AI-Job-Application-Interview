import type { ApplicationStatus, Industry, JobLanguage } from "@prisma/client";
import type {
  GeneratedCoverLetterEntry,
  GeneratedCoverLettersMap,
  GeneratedEmailEntry,
  GeneratedEmailsMap
} from "@career-os/shared";
import type { XyzSuggestion } from "./scanner-analyzer";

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

export interface ScanResultRecord {
  id: string;
  jobApplicationId: string;
  matchScore: number;
  jdKeywords: string[];
  jobTitleAliases: string[];
  keyCompetencies: string[];
  missingKeywords: string[];
  xyzSuggestions: XyzSuggestion[];
  summary: string;
  provider: string;
  generatedEmails: GeneratedEmailsMap | null;
  generatedCoverLetters: GeneratedCoverLettersMap | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface JobApplicationWithScan {
  id: string;
  userId: string;
  companyName: string;
  jobTitle: string;
  industry: Industry;
  language: JobLanguage;
  jdText: string;
  scannedCvText: string;
  cvTextSnapshot: string;
  status: ApplicationStatus;
  createdAt: Date;
  updatedAt: Date;
  scanResult: ScanResultRecord | null;
}

export interface ApplicationListItem {
  id: string;
  companyName: string;
  jobTitle: string;
  industry: Industry;
  language: JobLanguage;
  jdPreview: string;
  isEdited: boolean;
  status: ApplicationStatus;
  createdAt: Date;
  updatedAt: Date;
  scanResult: {
    matchScore: number;
    missingKeywords: string[];
    provider: string;
  } | null;
}

export interface CreateApplicationWithScanInput {
  userId: string;
  companyName: string;
  jobTitle: string;
  industry: Industry;
  language: JobLanguage;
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
