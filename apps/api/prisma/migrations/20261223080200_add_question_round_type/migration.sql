ALTER TABLE "interview_questions"
  ADD COLUMN "roundType" "InterviewRoundType" NOT NULL DEFAULT 'SPECIALIST_TECHNICAL';

CREATE INDEX "interview_questions_roundType_practiceCount_idx"
  ON "interview_questions"("roundType", "practiceCount" DESC);

CREATE INDEX "interview_questions_roundType_createdAt_idx"
  ON "interview_questions"("roundType", "createdAt" DESC);
