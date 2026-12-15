-- AlterTable: add jobTitleAliases to scan_results
ALTER TABLE "scan_results"
  ADD COLUMN "jobTitleAliases" JSONB NOT NULL DEFAULT '[]';
