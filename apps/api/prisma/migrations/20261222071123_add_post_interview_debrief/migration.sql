-- CreateEnum
CREATE TYPE "AssessedLevel" AS ENUM ('JUNIOR', 'MID', 'SENIOR', 'LEAD');

-- CreateEnum
CREATE TYPE "DebriefStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "interview_debriefs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobApplicationId" TEXT NOT NULL,
    "roundType" "InterviewRoundType" NOT NULL,
    "language" "JobLanguage" NOT NULL DEFAULT 'EN',
    "interviewDate" TIMESTAMP(3),
    "status" "DebriefStatus" NOT NULL DEFAULT 'PENDING',
    "overallScore" INTEGER,
    "assessedLevel" "AssessedLevel",
    "summary" TEXT,
    "errorMessage" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'mock',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "interview_debriefs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "debrief_items" (
    "id" TEXT NOT NULL,
    "debriefId" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "candidateAnswer" TEXT NOT NULL,
    "interviewerReaction" TEXT,
    "score" INTEGER,
    "assessedLevel" "AssessedLevel",
    "critique" TEXT,
    "redFlagsJson" JSONB,
    "missingPointsJson" JSONB,
    "goldenAnswer" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "debrief_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "interview_debriefs_userId_jobApplicationId_idx" ON "interview_debriefs"("userId", "jobApplicationId");

-- CreateIndex
CREATE INDEX "interview_debriefs_jobApplicationId_status_idx" ON "interview_debriefs"("jobApplicationId", "status");

-- CreateIndex
CREATE INDEX "debrief_items_debriefId_score_idx" ON "debrief_items"("debriefId", "score");

-- CreateIndex
CREATE UNIQUE INDEX "debrief_items_debriefId_orderIndex_key" ON "debrief_items"("debriefId", "orderIndex");

-- AddForeignKey
ALTER TABLE "interview_debriefs" ADD CONSTRAINT "interview_debriefs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interview_debriefs" ADD CONSTRAINT "interview_debriefs_jobApplicationId_fkey" FOREIGN KEY ("jobApplicationId") REFERENCES "job_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debrief_items" ADD CONSTRAINT "debrief_items_debriefId_fkey" FOREIGN KEY ("debriefId") REFERENCES "interview_debriefs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
