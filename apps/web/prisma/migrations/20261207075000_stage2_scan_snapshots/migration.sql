-- AlterTable: add cvTextSnapshot with backfill from cv_documents
ALTER TABLE "job_applications" ADD COLUMN "cvTextSnapshot" TEXT;

UPDATE "job_applications" AS ja
SET "cvTextSnapshot" = COALESCE(cd."contentText", '')
FROM "cv_documents" AS cd
WHERE ja."cvDocumentId" = cd."id"
  AND ja."cvTextSnapshot" IS NULL;

UPDATE "job_applications"
SET "cvTextSnapshot" = ''
WHERE "cvTextSnapshot" IS NULL;

ALTER TABLE "job_applications" ALTER COLUMN "cvTextSnapshot" SET NOT NULL;

-- AlterTable: add jdKeywords, provider, updatedAt to scan_results
ALTER TABLE "scan_results"
  ADD COLUMN "jdKeywords" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "provider" TEXT NOT NULL DEFAULT 'mock',
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
