import { describe, expect, it } from "vitest";
import {
  buildStageInfoDto,
  computeNextTurnDecision,
  countStageTurns,
  hasReachedFinalWrapUp,
  type StateMachineMessage
} from "./interview-state-machine";

describe("interview-state-machine", () => {
  it("counts MAIN and FOLLOW_UP turns per stage and resets consecutive follow-ups on MAIN", () => {
    const messages: StateMachineMessage[] = [
      { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 },
      { role: "CANDIDATE", turnKind: "MAIN", stageOrder: 1 },
      { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 1 },
      { role: "CANDIDATE", turnKind: "FOLLOW_UP", stageOrder: 1 },
      { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 },
      { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 2 }
    ];

    const stage1 = countStageTurns(messages, 1);
    expect(stage1).toEqual({
      mainQuestionsAsked: 2,
      followUpsAsked: 1,
      consecutiveFollowUpsSinceLastMain: 0
    });
  });

  it("enforces max 3 MAIN and max 3 FOLLOW_UP turns before auto-advancing stages", () => {
    const stage1AtCap: StateMachineMessage[] = [
      { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 },
      { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 1 },
      { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 },
      { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 1 },
      { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 },
      { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 1 }
    ];

    const afterFollowUp1 = computeNextTurnDecision({
      roundType: "SPECIALIST_TECHNICAL",
      currentStage: 1,
      action: "answer",
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 }]
    });
    expect(afterFollowUp1).toEqual({
      nextStageOrder: 1,
      nextTurnKind: "FOLLOW_UP",
      stageAdvanced: false,
      readyToFinish: false,
      shouldGenerateAiReply: true
    });

    const afterCap = computeNextTurnDecision({
      roundType: "SPECIALIST_TECHNICAL",
      currentStage: 1,
      action: "answer",
      messages: stage1AtCap
    });
    expect(afterCap).toEqual({
      nextStageOrder: 2,
      nextTurnKind: "MAIN",
      stageAdvanced: true,
      readyToFinish: false,
      shouldGenerateAiReply: true
    });
  });

  it("skips straight to the next MAIN question without triggering a follow-up", () => {
    const decision = computeNextTurnDecision({
      roundType: "HR_SCREENING",
      currentStage: 1,
      action: "skip",
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 }]
    });

    expect(decision).toEqual({
      nextStageOrder: 1,
      nextTurnKind: "MAIN",
      stageAdvanced: false,
      readyToFinish: false,
      shouldGenerateAiReply: true
    });
  });

  it("handles next_stage mid-round and sets readyToFinish on the final stage", () => {
    const advance = computeNextTurnDecision({
      roundType: "OFFER_NEGOTIATION",
      currentStage: 2,
      action: "next_stage",
      messages: []
    });
    expect(advance).toEqual({
      nextStageOrder: 3,
      nextTurnKind: "MAIN",
      stageAdvanced: true,
      readyToFinish: false,
      shouldGenerateAiReply: true
    });

    const finishFinal = computeNextTurnDecision({
      roundType: "OFFER_NEGOTIATION",
      currentStage: 4,
      action: "next_stage",
      messages: []
    });
    expect(finishFinal).toEqual({
      nextStageOrder: 4,
      nextTurnKind: "TRANSITION",
      stageAdvanced: false,
      readyToFinish: true,
      shouldGenerateAiReply: false
    });
  });

  it("builds localized stage info DTO accurately", () => {
    const info = buildStageInfoDto({
      roundType: "OFFER_NEGOTIATION",
      language: "VI",
      currentStage: 2,
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 2 }]
    });

    expect(info.stageOrder).toBe(2);
    expect(info.title).toContain("Thương lượng Lương");
    expect(info.mainQuestionsAsked).toBe(1);
    expect(info.maxMainQuestions).toBe(3);
    expect(info.maxFollowUps).toBe(3);
    expect(info.canAdvanceStage).toBe(true);
  });

  it("stays at readyToFinish without generating new replies after final stage wrap-up", () => {
    const messagesWithWrapUp: StateMachineMessage[] = [
      { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 4 },
      { role: "INTERVIEWER", turnKind: "TRANSITION", stageOrder: 4 }
    ];

    expect(hasReachedFinalWrapUp("HR_SCREENING", messagesWithWrapUp)).toBe(true);
    expect(
      computeNextTurnDecision({
        roundType: "HR_SCREENING",
        currentStage: 4,
        action: "answer",
        messages: messagesWithWrapUp
      })
    ).toEqual({
      nextStageOrder: 4,
      nextTurnKind: "TRANSITION",
      stageAdvanced: false,
      readyToFinish: true,
      shouldGenerateAiReply: false
    });
  });
});
