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

  it("enforces max 3 MAIN and max 3 FOLLOW_UP turns in Stage 2 before auto-advancing stages", () => {
    const stage2AtCap: StateMachineMessage[] = [
      { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 2 },
      { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 2 },
      { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 2 },
      { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 2 },
      { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 2 },
      { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 2 }
    ];

    const afterFollowUp1 = computeNextTurnDecision({
      roundType: "SPECIALIST_TECHNICAL",
      currentStage: 2,
      action: "answer",
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 2 }]
    });
    expect(afterFollowUp1).toEqual({
      nextStageOrder: 2,
      nextTurnKind: "FOLLOW_UP",
      stageAdvanced: false,
      readyToFinish: false,
      shouldGenerateAiReply: true
    });

    const afterCap = computeNextTurnDecision({
      roundType: "SPECIALIST_TECHNICAL",
      currentStage: 2,
      action: "answer",
      messages: stage2AtCap
    });
    expect(afterCap).toEqual({
      nextStageOrder: 3,
      nextTurnKind: "MAIN",
      stageAdvanced: true,
      readyToFinish: false,
      shouldGenerateAiReply: true
    });
  });

  it("caps SPECIALIST_TECHNICAL Stage 1 at 1 MAIN and 2 FOLLOW_UP turns before advancing to Stage 2", () => {
    const info = buildStageInfoDto({
      roundType: "SPECIALIST_TECHNICAL",
      language: "VI",
      currentStage: 1,
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 }]
    });
    expect(info.maxMainQuestions).toBe(1);
    expect(info.maxFollowUps).toBe(2);

    const followUp1 = computeNextTurnDecision({
      roundType: "SPECIALIST_TECHNICAL",
      currentStage: 1,
      action: "answer",
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 }]
    });
    expect(followUp1).toEqual({
      nextStageOrder: 1,
      nextTurnKind: "FOLLOW_UP",
      stageAdvanced: false,
      readyToFinish: false,
      shouldGenerateAiReply: true
    });

    const followUp2 = computeNextTurnDecision({
      roundType: "SPECIALIST_TECHNICAL",
      currentStage: 1,
      action: "answer",
      messages: [
        { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 },
        { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 1 }
      ]
    });
    expect(followUp2).toEqual({
      nextStageOrder: 1,
      nextTurnKind: "FOLLOW_UP",
      stageAdvanced: false,
      readyToFinish: false,
      shouldGenerateAiReply: true
    });

    const advanceToStage2 = computeNextTurnDecision({
      roundType: "SPECIALIST_TECHNICAL",
      currentStage: 1,
      action: "answer",
      messages: [
        { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 },
        { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 1 },
        { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 1 }
      ]
    });
    expect(advanceToStage2).toEqual({
      nextStageOrder: 2,
      nextTurnKind: "MAIN",
      stageAdvanced: true,
      readyToFinish: false,
      shouldGenerateAiReply: true
    });
  });

  it("skips straight to the next stage when HR_SCREENING Stage 1 reaches its default 1 MAIN limit", () => {
    const info = buildStageInfoDto({
      roundType: "HR_SCREENING",
      language: "EN",
      currentStage: 1,
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 }]
    });
    expect(info.maxMainQuestions).toBe(1);
    expect(info.maxFollowUps).toBe(2);

    const decision = computeNextTurnDecision({
      roundType: "HR_SCREENING",
      currentStage: 1,
      action: "skip",
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 }]
    });

    expect(decision).toEqual({
      nextStageOrder: 2,
      nextTurnKind: "MAIN",
      stageAdvanced: true,
      readyToFinish: false,
      shouldGenerateAiReply: true
    });
  });

  it("supports per-stage maxMainQuestions and maxFollowUps overrides", () => {
    const stageLimits = {
      "1": { maxMainQuestions: 4, maxFollowUps: 1 },
      "2": { maxMainQuestions: 2, maxFollowUps: 0 }
    };
    const infoStage1 = buildStageInfoDto({
      roundType: "HR_SCREENING",
      language: "EN",
      currentStage: 1,
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 }],
      stageLimits
    });
    expect(infoStage1.maxMainQuestions).toBe(4);
    expect(infoStage1.maxFollowUps).toBe(1);

    const infoStage2 = buildStageInfoDto({
      roundType: "HR_SCREENING",
      language: "EN",
      currentStage: 2,
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 2 }],
      stageLimits
    });
    expect(infoStage2.maxMainQuestions).toBe(2);
    expect(infoStage2.maxFollowUps).toBe(0);

    const infoStage3Default = buildStageInfoDto({
      roundType: "HR_SCREENING",
      language: "EN",
      currentStage: 3,
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 3 }],
      stageLimits
    });
    expect(infoStage3Default.maxMainQuestions).toBe(1);
    expect(infoStage3Default.maxFollowUps).toBe(2);

    const skipStaysInStage = computeNextTurnDecision({
      roundType: "HR_SCREENING",
      currentStage: 1,
      action: "skip",
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 }],
      stageLimits
    });
    expect(skipStaysInStage).toEqual({
      nextStageOrder: 1,
      nextTurnKind: "MAIN",
      stageAdvanced: false,
      readyToFinish: false,
      shouldGenerateAiReply: true
    });
  });

  it("honors preferredNextTurnKind MAIN / FOLLOW_UP overrides and falls back when quota is exhausted", () => {
    // Force a second consecutive FOLLOW_UP when follow-up quota remains
    const forceFollowUp = computeNextTurnDecision({
      roundType: "SPECIALIST_TECHNICAL",
      currentStage: 2,
      action: "answer",
      preferredNextTurnKind: "FOLLOW_UP",
      messages: [
        { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 2 },
        { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 2 }
      ]
    });
    expect(forceFollowUp.nextTurnKind).toBe("FOLLOW_UP");
    expect(forceFollowUp.stageAdvanced).toBe(false);

    // Force MAIN even when follow-up quota remains
    const forceMain = computeNextTurnDecision({
      roundType: "SPECIALIST_TECHNICAL",
      currentStage: 2,
      action: "answer",
      preferredNextTurnKind: "MAIN",
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 2 }]
    });
    expect(forceMain.nextTurnKind).toBe("MAIN");
    expect(forceMain.stageAdvanced).toBe(false);

    // Fall back to MAIN when FOLLOW_UP quota is exhausted
    const followUpExhausted = computeNextTurnDecision({
      roundType: "SPECIALIST_TECHNICAL",
      currentStage: 2,
      action: "answer",
      preferredNextTurnKind: "FOLLOW_UP",
      stageLimits: { "2": { maxMainQuestions: 2, maxFollowUps: 1 } },
      messages: [
        { role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 2 },
        { role: "INTERVIEWER", turnKind: "FOLLOW_UP", stageOrder: 2 }
      ]
    });
    expect(followUpExhausted.nextTurnKind).toBe("MAIN");
    expect(followUpExhausted.stageAdvanced).toBe(false);

    // Fall back to FOLLOW_UP when MAIN quota is exhausted
    const mainExhausted = computeNextTurnDecision({
      roundType: "HR_SCREENING",
      currentStage: 1,
      action: "answer",
      preferredNextTurnKind: "MAIN",
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 }]
    });
    expect(mainExhausted.nextTurnKind).toBe("FOLLOW_UP");
    expect(mainExhausted.stageAdvanced).toBe(false);

    // Custom maxFollowUps: 0 skips follow-ups cleanly and advances stage
    const zeroFollowUps = computeNextTurnDecision({
      roundType: "HR_SCREENING",
      currentStage: 1,
      action: "answer",
      preferredNextTurnKind: "FOLLOW_UP",
      stageLimits: { "1": { maxMainQuestions: 1, maxFollowUps: 0 } },
      messages: [{ role: "INTERVIEWER", turnKind: "MAIN", stageOrder: 1 }]
    });
    expect(zeroFollowUps.nextStageOrder).toBe(2);
    expect(zeroFollowUps.stageAdvanced).toBe(true);
    expect(zeroFollowUps.nextTurnKind).toBe("MAIN");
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
    expect(info.maxMainQuestions).toBe(1);
    expect(info.maxFollowUps).toBe(2);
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
