import type {
  HireVerdict,
  IndustryType,
  InterviewFeedbackMode,
  InterviewHint,
  InterviewLanguage,
  InterviewMessageDto,
  InterviewMessageRole,
  InterviewRoundType,
  InterviewScorecardDto,
  InterviewScorecardPayload,
  InterviewSessionDetailDto,
  InterviewSessionStatus,
  InterviewSessionSummaryDto,
  InterviewTurnFeedback,
  InterviewTurnKind,
  SalaryContext,
  ScorecardStatus,
  StageTurnLimitsMap
} from "@career-os/shared";
import { buildStageInfoDto } from "./interview-state-machine";

export class InterviewServiceError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode: number) {
    super(message);
    this.name = "InterviewServiceError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface JobApplicationInterviewContext {
  id: string;
  companyName: string;
  jobTitle: string;
  industry: IndustryType;
  language: InterviewLanguage;
  jdText: string;
  cvTextSnapshot: string;
}

export interface InterviewSessionWithContext {
  id: string;
  userId: string;
  jobApplicationId: string;
  companyName: string;
  jobTitle: string;
  industry: IndustryType;
  jdText: string;
  cvTextSnapshot: string;
  roundType: InterviewRoundType;
  language: InterviewLanguage;
  feedbackMode: InterviewFeedbackMode;
  status: InterviewSessionStatus;
  currentStage: number;
  totalStages: number;
  stageTurnLimits?: StageTurnLimitsMap | null;
  salaryContext: SalaryContext | null;
  startedAt: Date;
  endedAt: Date | null;
  updatedAt: Date;
  messages: InterviewMessageDto[];
  scorecard: InterviewScorecardDto | null;
}

export interface AppendTurnInput {
  sessionId: string;
  userId: string;
  nextStageOrder: number;
  expectedLastSequenceNo?: number;
  candidateTurn?: {
    role: InterviewMessageRole;
    turnKind: InterviewTurnKind;
    stageOrder: number;
    content: string;
    feedback?: InterviewTurnFeedback | null;
  };
  interviewerTurn?: {
    role: InterviewMessageRole;
    turnKind: InterviewTurnKind;
    stageOrder: number;
    content: string;
  };
}

export interface MarkScoringResult {
  session: InterviewSessionWithContext;
  alreadyQueued: boolean;
}

export interface InterviewDb {
  findJobApplicationForUser(
    userId: string,
    jobApplicationId: string
  ): Promise<JobApplicationInterviewContext | null>;

  createSessionWithOpeningMessage(input: {
    userId: string;
    jobApplicationId: string;
    roundType: InterviewRoundType;
    language: InterviewLanguage;
    feedbackMode: InterviewFeedbackMode;
    totalStages: number;
    stageTurnLimits?: StageTurnLimitsMap | null;
    salaryContext: SalaryContext | null;
    openingContent: string;
  }): Promise<InterviewSessionWithContext>;

  listSessionsForUser(
    userId: string,
    jobApplicationId?: string,
    jobApplicationIds?: readonly string[]
  ): Promise<InterviewSessionSummaryDto[]>;

  findSessionForUser(
    userId: string,
    sessionId: string
  ): Promise<InterviewSessionWithContext | null>;

  findSessionForWorker(sessionId: string): Promise<InterviewSessionWithContext | null>;

  appendTurnMessages(input: AppendTurnInput): Promise<InterviewSessionWithContext>;

  cacheMessageHint(input: {
    userId: string;
    sessionId: string;
    messageId: string;
    hint: InterviewHint;
  }): Promise<InterviewMessageDto>;

  markSessionScoring(input: {
    userId: string;
    sessionId: string;
    forceRescore?: boolean;
  }): Promise<MarkScoringResult>;

  markScorecardProcessing(sessionId: string): Promise<void>;

  saveCompletedScorecard(input: {
    sessionId: string;
    overallScore: number;
    hireVerdict: HireVerdict;
    payload: InterviewScorecardPayload;
  }): Promise<InterviewScorecardDto>;

  markScorecardFailed(sessionId: string, errorMessage: string): Promise<InterviewScorecardDto>;

  abortSessionForUser(
    userId: string,
    sessionId: string
  ): Promise<InterviewSessionWithContext>;

  updateStageTurnLimits(input: {
    userId: string;
    sessionId: string;
    stageOrder: number;
    maxMainQuestions: number;
    maxFollowUps: number;
  }): Promise<InterviewSessionWithContext>;
}

export function toSessionSummaryDto(input: {
  id: string;
  jobApplicationId: string;
  companyName: string;
  jobTitle: string;
  industry: IndustryType;
  roundType: InterviewRoundType;
  language: InterviewLanguage;
  feedbackMode: InterviewFeedbackMode;
  status: InterviewSessionStatus;
  currentStage: number;
  totalStages: number;
  salaryContext: SalaryContext | null;
  scorecardStatus: ScorecardStatus | null;
  overallScore: number | null;
  hireVerdict: HireVerdict | null;
  startedAt: Date;
  endedAt: Date | null;
  updatedAt: Date;
}): InterviewSessionSummaryDto {
  return {
    id: input.id,
    jobApplicationId: input.jobApplicationId,
    companyName: input.companyName,
    jobTitle: input.jobTitle,
    industry: input.industry,
    roundType: input.roundType,
    language: input.language,
    feedbackMode: input.feedbackMode,
    status: input.status,
    currentStage: input.currentStage,
    totalStages: input.totalStages,
    salaryContext: input.salaryContext,
    scorecardStatus: input.scorecardStatus,
    overallScore: input.overallScore,
    hireVerdict: input.hireVerdict,
    startedAt: input.startedAt.toISOString(),
    endedAt: input.endedAt ? input.endedAt.toISOString() : null,
    updatedAt: input.updatedAt.toISOString()
  };
}

export function toSessionDetailDto(
  record: InterviewSessionWithContext
): InterviewSessionDetailDto {
  return {
    ...toSessionSummaryDto({
      id: record.id,
      jobApplicationId: record.jobApplicationId,
      companyName: record.companyName,
      jobTitle: record.jobTitle,
      industry: record.industry,
      roundType: record.roundType,
      language: record.language,
      feedbackMode: record.feedbackMode,
      status: record.status,
      currentStage: record.currentStage,
      totalStages: record.totalStages,
      salaryContext: record.salaryContext,
      scorecardStatus: record.scorecard?.status ?? null,
      overallScore: record.scorecard?.overallScore ?? null,
      hireVerdict: record.scorecard?.hireVerdict ?? null,
      startedAt: record.startedAt,
      endedAt: record.endedAt,
      updatedAt: record.updatedAt
    }),
    stageInfo: buildStageInfoDto({
      roundType: record.roundType,
      language: record.language,
      currentStage: record.currentStage,
      messages: record.messages,
      stageLimits: record.stageTurnLimits
    }),
    messages: record.messages,
    scorecard: record.scorecard
  };
}
