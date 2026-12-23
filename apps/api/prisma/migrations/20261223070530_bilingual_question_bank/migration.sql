-- Add bilingual columns as nullable first so existing rows can be backfilled safely
ALTER TABLE "interview_questions"
  ADD COLUMN "questionTextVi" TEXT,
  ADD COLUMN "questionTextEn" TEXT;

-- Backfill existing rows from legacy questionText column
UPDATE "interview_questions"
SET
  "questionTextVi" = "questionText",
  "questionTextEn" = "questionText";

-- Enforce NOT NULL once backfilled
ALTER TABLE "interview_questions"
  ALTER COLUMN "questionTextVi" SET NOT NULL,
  ALTER COLUMN "questionTextEn" SET NOT NULL;

-- Drop obsolete language-based indexes and legacy columns
DROP INDEX IF EXISTS "interview_questions_language_practiceCount_idx";
DROP INDEX IF EXISTS "interview_questions_language_createdAt_idx";

ALTER TABLE "interview_questions"
  DROP COLUMN "questionText",
  DROP COLUMN "language";

-- Track which language a user practiced in
ALTER TABLE "question_practice_attempts"
  ADD COLUMN "language" "JobLanguage" NOT NULL DEFAULT 'VI';
