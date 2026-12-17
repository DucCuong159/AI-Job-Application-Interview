-- CreateEnum
CREATE TYPE "InterviewFeedbackMode" AS ENUM ('END_OF_SESSION', 'AFTER_EACH_TURN');

-- AlterTable
ALTER TABLE "interview_messages" ADD COLUMN     "feedbackJson" JSONB;

-- AlterTable
ALTER TABLE "interview_sessions" ADD COLUMN     "feedbackMode" "InterviewFeedbackMode" NOT NULL DEFAULT 'END_OF_SESSION';
