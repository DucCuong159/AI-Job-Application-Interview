-- AlterTable
ALTER TABLE "job_applications" DROP COLUMN "industry",
ADD COLUMN     "discipline" TEXT,
ADD COLUMN     "industryGroup" TEXT,
ADD COLUMN     "role" TEXT;

-- DropEnum
DROP TYPE "Industry";

-- CreateIndex
CREATE INDEX "job_applications_userId_industryGroup_idx" ON "job_applications"("userId", "industryGroup");
