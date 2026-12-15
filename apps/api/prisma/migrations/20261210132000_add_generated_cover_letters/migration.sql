-- AlterTable: add generatedCoverLetters JSON snapshot to scan_results
ALTER TABLE "scan_results" ADD COLUMN "generatedCoverLetters" JSONB;
