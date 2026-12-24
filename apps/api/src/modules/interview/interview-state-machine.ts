import {
  getStageBlueprint,
  getStageTurnLimits,
  ROUND_STAGE_BLUEPRINTS,
  type InterviewAction,
  type InterviewLanguage,
  type InterviewMessageRole,
  type InterviewPreferredNextTurnKind,
  type InterviewRoundType,
  type InterviewStageInfoDto,
  type InterviewTurnKind,
  type StageTurnLimitOverrides
} from "@career-os/shared";

export interface StateMachineMessage {
  role: InterviewMessageRole;
  turnKind: InterviewTurnKind;
  stageOrder: number;
}

export interface StageTurnCounters {
  mainQuestionsAsked: number;
  followUpsAsked: number;
  consecutiveFollowUpsSinceLastMain: number;
}

export interface StageTransitionDecision {
  nextStageOrder: number;
  nextTurnKind: InterviewTurnKind;
  stageAdvanced: boolean;
  readyToFinish: boolean;
  shouldGenerateAiReply: boolean;
}

export function countStageTurns(
  messages: readonly StateMachineMessage[],
  stageOrder: number
): StageTurnCounters {
  const stageInterviewerMessages = messages.filter(
    (msg) => msg.role === "INTERVIEWER" && msg.stageOrder === stageOrder
  );

  let mainQuestionsAsked = 0;
  let followUpsAsked = 0;
  let consecutiveFollowUpsSinceLastMain = 0;

  for (const msg of stageInterviewerMessages) {
    if (msg.turnKind === "MAIN") {
      mainQuestionsAsked += 1;
      consecutiveFollowUpsSinceLastMain = 0;
    } else if (msg.turnKind === "FOLLOW_UP") {
      followUpsAsked += 1;
      consecutiveFollowUpsSinceLastMain += 1;
    } else if (msg.turnKind === "TRANSITION") {
      consecutiveFollowUpsSinceLastMain = 0;
    }
  }

  return {
    mainQuestionsAsked,
    followUpsAsked,
    consecutiveFollowUpsSinceLastMain
  };
}

export function buildStageInfoDto(input: {
  roundType: InterviewRoundType;
  language: InterviewLanguage;
  currentStage: number;
  messages: readonly StateMachineMessage[];
  customLimits?: StageTurnLimitOverrides;
}): InterviewStageInfoDto {
  const blueprints = ROUND_STAGE_BLUEPRINTS[input.roundType];
  const clampedStage = Math.min(Math.max(1, input.currentStage), blueprints.length);
  const blueprint = getStageBlueprint(input.roundType, clampedStage);
  const counters = countStageTurns(input.messages, clampedStage);
  const { maxMainQuestions, maxFollowUps } = getStageTurnLimits(
    input.roundType,
    clampedStage,
    input.customLimits
  );

  return {
    stageOrder: clampedStage,
    key: blueprint.key,
    title: input.language === "VI" ? blueprint.titleVi : blueprint.titleEn,
    focus: input.language === "VI" ? blueprint.focusVi : blueprint.focusEn,
    targetDurationLabel: blueprint.targetDurationLabel,
    mainQuestionsAsked: counters.mainQuestionsAsked,
    followUpsAsked: counters.followUpsAsked,
    maxMainQuestions,
    maxFollowUps,
    canAskFollowUp: counters.followUpsAsked < maxFollowUps,
    canAdvanceStage: clampedStage < blueprints.length
  };
}

export function hasReachedFinalWrapUp(
  roundType: InterviewRoundType,
  messages: readonly StateMachineMessage[]
): boolean {
  const totalStages = ROUND_STAGE_BLUEPRINTS[roundType].length;
  return messages.some(
    (msg) =>
      msg.role === "INTERVIEWER" &&
      msg.stageOrder === totalStages &&
      msg.turnKind === "TRANSITION"
  );
}

export function computeNextTurnDecision(input: {
  roundType: InterviewRoundType;
  currentStage: number;
  action: InterviewAction;
  messages: readonly StateMachineMessage[];
  customLimits?: StageTurnLimitOverrides;
  preferredNextTurnKind?: InterviewPreferredNextTurnKind;
}): StageTransitionDecision {
  const totalStages = ROUND_STAGE_BLUEPRINTS[input.roundType].length;
  const clampedStage = Math.min(Math.max(1, input.currentStage), totalStages);
  if (hasReachedFinalWrapUp(input.roundType, input.messages)) {
    return {
      nextStageOrder: totalStages,
      nextTurnKind: "TRANSITION",
      stageAdvanced: false,
      readyToFinish: true,
      shouldGenerateAiReply: false
    };
  }
  const counters = countStageTurns(input.messages, clampedStage);
  const { maxMainQuestions, maxFollowUps } = getStageTurnLimits(
    input.roundType,
    clampedStage,
    input.customLimits
  );

  if (input.action === "next_stage") {
    if (clampedStage < totalStages) {
      return {
        nextStageOrder: clampedStage + 1,
        nextTurnKind: "MAIN",
        stageAdvanced: true,
        readyToFinish: false,
        shouldGenerateAiReply: true
      };
    }

    return {
      nextStageOrder: clampedStage,
      nextTurnKind: "TRANSITION",
      stageAdvanced: false,
      readyToFinish: true,
      shouldGenerateAiReply: false
    };
  }

  if (input.action === "skip") {
    if (counters.mainQuestionsAsked < maxMainQuestions) {
      return {
        nextStageOrder: clampedStage,
        nextTurnKind: "MAIN",
        stageAdvanced: false,
        readyToFinish: false,
        shouldGenerateAiReply: true
      };
    }

    if (clampedStage < totalStages) {
      return {
        nextStageOrder: clampedStage + 1,
        nextTurnKind: "MAIN",
        stageAdvanced: true,
        readyToFinish: false,
        shouldGenerateAiReply: true
      };
    }

    return {
      nextStageOrder: clampedStage,
      nextTurnKind: "TRANSITION",
      stageAdvanced: false,
      readyToFinish: true,
      shouldGenerateAiReply: false
    };
  }

  // action === "answer"
  if (input.preferredNextTurnKind === "FOLLOW_UP" && counters.followUpsAsked < maxFollowUps) {
    return {
      nextStageOrder: clampedStage,
      nextTurnKind: "FOLLOW_UP",
      stageAdvanced: false,
      readyToFinish: false,
      shouldGenerateAiReply: true
    };
  }

  if (input.preferredNextTurnKind === "MAIN" && counters.mainQuestionsAsked < maxMainQuestions) {
    return {
      nextStageOrder: clampedStage,
      nextTurnKind: "MAIN",
      stageAdvanced: false,
      readyToFinish: false,
      shouldGenerateAiReply: true
    };
  }

  if (
    counters.followUpsAsked < maxFollowUps &&
    (counters.consecutiveFollowUpsSinceLastMain === 0 ||
      counters.mainQuestionsAsked >= maxMainQuestions)
  ) {
    return {
      nextStageOrder: clampedStage,
      nextTurnKind: "FOLLOW_UP",
      stageAdvanced: false,
      readyToFinish: false,
      shouldGenerateAiReply: true
    };
  }

  if (counters.mainQuestionsAsked < maxMainQuestions) {
    return {
      nextStageOrder: clampedStage,
      nextTurnKind: "MAIN",
      stageAdvanced: false,
      readyToFinish: false,
      shouldGenerateAiReply: true
    };
  }

  if (clampedStage < totalStages) {
    return {
      nextStageOrder: clampedStage + 1,
      nextTurnKind: "MAIN",
      stageAdvanced: true,
      readyToFinish: false,
      shouldGenerateAiReply: true
    };
  }

  return {
    nextStageOrder: clampedStage,
    nextTurnKind: "TRANSITION",
    stageAdvanced: false,
    readyToFinish: true,
    shouldGenerateAiReply: false
  };
}
