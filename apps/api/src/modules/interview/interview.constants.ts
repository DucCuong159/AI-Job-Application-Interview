export const INTERVIEW_SCORING_QUEUE = "interview-scoring";
export const INTERVIEW_SCORING_JOB_NAME = "score-interview";

export const INTERVIEW_DB_TOKEN = Symbol("INTERVIEW_DB_TOKEN");
export const INTERVIEW_AI_PROVIDER_TOKEN = Symbol("INTERVIEW_AI_PROVIDER_TOKEN");
export const INTERVIEW_SERVICE_TOKEN = Symbol("INTERVIEW_SERVICE_TOKEN");

export interface InterviewScoringJobData {
  sessionId: string;
  userId: string;
}

export function getInterviewScoreChannel(sessionId: string): string {
  return `interview:score:${sessionId}`;
}
