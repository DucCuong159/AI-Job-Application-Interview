-- CreateEnum
CREATE TYPE "QuestionLevel" AS ENUM ('FRESHER', 'JUNIOR', 'MID', 'SENIOR', 'LEAD');

-- CreateEnum
CREATE TYPE "QuestionDifficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');

-- CreateTable
CREATE TABLE "interview_questions" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "questionText" TEXT NOT NULL,
    "language" "JobLanguage" NOT NULL DEFAULT 'VI',
    "level" "QuestionLevel" NOT NULL,
    "difficulty" "QuestionDifficulty" NOT NULL DEFAULT 'MEDIUM',
    "isGeneral" BOOLEAN NOT NULL DEFAULT false,
    "industryGroup" TEXT,
    "discipline" TEXT,
    "role" TEXT,
    "companyName" TEXT,
    "tagsJson" JSONB NOT NULL DEFAULT '[]',
    "practiceCount" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "interview_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_practice_attempts" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "jobApplicationId" TEXT,
    "answerText" TEXT NOT NULL,
    "scoreOutOf10" INTEGER NOT NULL,
    "feedbackJson" JSONB NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'mock',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_practice_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "interview_questions_slug_key" ON "interview_questions"("slug");

-- CreateIndex
CREATE INDEX "interview_questions_language_practiceCount_idx" ON "interview_questions"("language", "practiceCount" DESC);

-- CreateIndex
CREATE INDEX "interview_questions_language_createdAt_idx" ON "interview_questions"("language", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "interview_questions_industryGroup_discipline_role_idx" ON "interview_questions"("industryGroup", "discipline", "role");

-- CreateIndex
CREATE INDEX "interview_questions_level_idx" ON "interview_questions"("level");

-- CreateIndex
CREATE INDEX "interview_questions_isGeneral_idx" ON "interview_questions"("isGeneral");

-- CreateIndex
CREATE INDEX "question_practice_attempts_userId_questionId_createdAt_idx" ON "question_practice_attempts"("userId", "questionId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "interview_questions" ADD CONSTRAINT "interview_questions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_practice_attempts" ADD CONSTRAINT "question_practice_attempts_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "interview_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_practice_attempts" ADD CONSTRAINT "question_practice_attempts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_practice_attempts" ADD CONSTRAINT "question_practice_attempts_jobApplicationId_fkey" FOREIGN KEY ("jobApplicationId") REFERENCES "job_applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;
