-- CreateEnum
CREATE TYPE "InterviewRoundType" AS ENUM ('HR_SCREENING', 'SPECIALIST_TECHNICAL', 'CEO_EXECUTIVE', 'OFFER_NEGOTIATION');

-- CreateEnum
CREATE TYPE "InterviewSessionStatus" AS ENUM ('IN_PROGRESS', 'SCORING', 'COMPLETED', 'FAILED', 'ABORTED');

-- CreateEnum
CREATE TYPE "InterviewMessageRole" AS ENUM ('INTERVIEWER', 'CANDIDATE', 'SYSTEM');

-- CreateEnum
CREATE TYPE "InterviewTurnKind" AS ENUM ('MAIN', 'FOLLOW_UP', 'HINT_REQUEST', 'TRANSITION');

-- CreateEnum
CREATE TYPE "ScorecardStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "HireVerdict" AS ENUM ('STRONG_HIRE', 'HIRE', 'LEAN_HIRE', 'NO_HIRE');

-- AlterTable
ALTER TABLE "scan_results" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateTable
CREATE TABLE "interview_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobApplicationId" TEXT NOT NULL,
    "roundType" "InterviewRoundType" NOT NULL,
    "language" "JobLanguage" NOT NULL DEFAULT 'EN',
    "status" "InterviewSessionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "currentStage" INTEGER NOT NULL DEFAULT 1,
    "totalStages" INTEGER NOT NULL,
    "salaryContext" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "interview_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interview_messages" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "role" "InterviewMessageRole" NOT NULL,
    "turnKind" "InterviewTurnKind" NOT NULL DEFAULT 'MAIN',
    "stageOrder" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "hintUsed" BOOLEAN NOT NULL DEFAULT false,
    "hintJson" JSONB,
    "sequenceNo" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interview_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interview_scorecards" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "status" "ScorecardStatus" NOT NULL DEFAULT 'PENDING',
    "overallScore" INTEGER,
    "hireVerdict" "HireVerdict",
    "payload" JSONB,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "interview_scorecards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "interview_sessions_userId_status_idx" ON "interview_sessions"("userId", "status");

-- CreateIndex
CREATE INDEX "interview_sessions_jobApplicationId_roundType_idx" ON "interview_sessions"("jobApplicationId", "roundType");

-- CreateIndex
CREATE INDEX "interview_messages_sessionId_stageOrder_idx" ON "interview_messages"("sessionId", "stageOrder");

-- CreateIndex
CREATE UNIQUE INDEX "interview_messages_sessionId_sequenceNo_key" ON "interview_messages"("sessionId", "sequenceNo");

-- CreateIndex
CREATE UNIQUE INDEX "interview_scorecards_sessionId_key" ON "interview_scorecards"("sessionId");

-- CreateIndex
CREATE INDEX "interview_scorecards_status_idx" ON "interview_scorecards"("status");

-- AddForeignKey
ALTER TABLE "interview_sessions" ADD CONSTRAINT "interview_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interview_sessions" ADD CONSTRAINT "interview_sessions_jobApplicationId_fkey" FOREIGN KEY ("jobApplicationId") REFERENCES "job_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interview_messages" ADD CONSTRAINT "interview_messages_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "interview_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interview_scorecards" ADD CONSTRAINT "interview_scorecards_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "interview_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
