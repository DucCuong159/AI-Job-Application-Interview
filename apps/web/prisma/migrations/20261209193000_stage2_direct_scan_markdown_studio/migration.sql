-- AlterTable: add scannedCvText baseline and backfill from cvTextSnapshot
ALTER TABLE "job_applications" ADD COLUMN "scannedCvText" TEXT;
UPDATE "job_applications" SET "scannedCvText" = "cvTextSnapshot" WHERE "scannedCvText" IS NULL;
ALTER TABLE "job_applications" ALTER COLUMN "scannedCvText" SET NOT NULL;

-- DropForeignKey & DropIndex & DropColumn: remove cvDocumentId from job_applications
ALTER TABLE "job_applications" DROP CONSTRAINT IF EXISTS "job_applications_cvDocumentId_fkey";
DROP INDEX IF EXISTS "job_applications_cvDocumentId_idx";
ALTER TABLE "job_applications" DROP COLUMN IF EXISTS "cvDocumentId";

-- DropTable: remove cv_documents (CV Vault)
DROP TABLE IF EXISTS "cv_documents";
