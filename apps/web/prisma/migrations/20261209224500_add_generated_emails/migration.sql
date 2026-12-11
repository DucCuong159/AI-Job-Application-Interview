-- AlterTable: add generatedEmails JSON snapshot to scan_results
ALTER TABLE "scan_results" ADD COLUMN "generatedEmails" JSONB;
