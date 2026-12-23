-- CreateIndex
CREATE INDEX "interview_questions_practiceCount_createdAt_idx" ON "interview_questions"("practiceCount" DESC, "createdAt" DESC);

-- CreateIndex
CREATE INDEX "interview_questions_createdAt_idx" ON "interview_questions"("createdAt" DESC);

-- CreateIndex
CREATE INDEX "question_practice_attempts_questionId_idx" ON "question_practice_attempts"("questionId");

-- CreateIndex
CREATE INDEX "question_practice_attempts_jobApplicationId_idx" ON "question_practice_attempts"("jobApplicationId");
