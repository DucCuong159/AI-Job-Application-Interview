ALTER TABLE "interview_sessions"
  DROP COLUMN "customMaxMain",
  DROP COLUMN "customMaxFollowUps",
  ADD COLUMN "stageTurnLimitsJson" JSONB;
