import { describe, expect, it, vi } from "vitest";
import type { InterviewScoreStreamEvent, InterviewSessionDetailDto } from "@career-os/shared";
import {
  executeInterviewTurnStream,
  subscribeInterviewScoreStream
} from "./use-interview-sse";

function makeSessionFixture(): InterviewSessionDetailDto {
  return {
    id: "sess_1",
    jobApplicationId: "app_1",
    companyName: "Viettel IDC",
    jobTitle: "Frontend Engineer",
    industry: "SOFTWARE_ENGINEERING",
    roundType: "HR_SCREENING",
    language: "EN",
    feedbackMode: "END_OF_SESSION",
    status: "IN_PROGRESS",
    currentStage: 1,
    totalStages: 4,
    salaryContext: null,
    scorecardStatus: null,
    overallScore: null,
    hireVerdict: null,
    startedAt: "2026-12-15T10:00:00.000Z",
    endedAt: null,
    updatedAt: "2026-12-15T10:00:00.000Z",
    stageInfo: {
      stageOrder: 1,
      key: "hr_intro_motivation",
      title: "Introduction & Motivation",
      focus: "Intro",
      targetDurationLabel: "3-5 min",
      mainQuestionsAsked: 1,
      followUpsAsked: 0,
      maxMainQuestions: 3,
      maxFollowUps: 3,
      canAskFollowUp: true,
      canAdvanceStage: true
    },
    messages: [],
    scorecard: null
  };
}

describe("use-interview-sse stream helpers", () => {
  it("parses meta, tokens, and done session events from /respond SSE stream", async () => {
    const encoder = new TextEncoder();
    const session = makeSessionFixture();
    const sseBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: meta\ndata: ${JSON.stringify({
              type: "meta",
              sessionId: "sess_1",
              stageOrder: 1,
              turnKind: "FOLLOW_UP",
              readyToFinish: false
            })}\n\n`
          )
        );
        controller.enqueue(
          encoder.encode(
            `event: token\ndata: ${JSON.stringify({ type: "token", delta: "Tell me " })}\n\n`
          )
        );
        controller.enqueue(
          encoder.encode(
            `event: token\ndata: ${JSON.stringify({ type: "token", delta: "more." })}\n\n`
          )
        );
        controller.enqueue(
          encoder.encode(
            `event: turn_feedback\ndata: ${JSON.stringify({
              type: "turn_feedback",
              feedback: {
                scoreOutOf10: 8,
                strengths: ["Clear structure"],
                blindSpots: ["Add concrete latency metric"],
                optimalAnswer: "At Samsung R&D, I cut form latency from 10s to <1s."
              }
            })}\n\n`
          )
        );
        controller.enqueue(
          encoder.encode(
            `event: done\ndata: ${JSON.stringify({
              type: "done",
              session,
              latestMessage: null,
              readyToFinish: false
            })}\n\n`
          )
        );
        controller.close();
      }
    });

    const fetcher = vi.fn().mockResolvedValue(
      new Response(sseBody, {
        status: 200,
        headers: { "content-type": "text/event-stream" }
      })
    );

    const onMeta = vi.fn();
    const tokens: string[] = [];
    const onTurnFeedback = vi.fn();
    const onDone = vi.fn();

    const completed = await executeInterviewTurnStream({
      sessionId: "sess_1",
      input: { action: "answer", content: "My background..." },
      signal: new AbortController().signal,
      fetcher,
      onMeta,
      onToken: (delta) => tokens.push(delta),
      onTurnFeedback,
      onDone
    });

    expect(completed).toBe(true);
    expect(onMeta).toHaveBeenCalledWith("FOLLOW_UP");
    expect(tokens.join("")).toBe("Tell me more.");
    expect(onTurnFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ scoreOutOf10: 8, strengths: ["Clear structure"] })
    );
    expect(onDone).toHaveBeenCalledWith(session, false);
  });

  it("surfaces non-OK JSON error message cleanly without throwing", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: "Turn in progress" } }), {
        status: 409,
        headers: { "content-type": "application/json" }
      })
    );

    const onError = vi.fn();
    const onDone = vi.fn();
    const completed = await executeInterviewTurnStream({
      sessionId: "sess_1",
      input: { action: "skip" },
      signal: new AbortController().signal,
      fetcher,
      onDone,
      onError
    });

    expect(completed).toBe(false);
    expect(onDone).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith("Turn in progress");
  });

  it("subscribes to /score-stream and forwards status and completed events", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: status\ndata: ${JSON.stringify({
              type: "status",
              sessionId: "sess_1",
              scorecardStatus: "PROCESSING"
            })}\n\n`
          )
        );
        controller.enqueue(
          encoder.encode(
            `event: completed\ndata: ${JSON.stringify({
              type: "completed",
              sessionId: "sess_1",
              scorecardStatus: "COMPLETED"
            })}\n\n`
          )
        );
        controller.close();
      }
    });

    const fetcher = vi.fn().mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { "content-type": "text/event-stream" }
      })
    );

    const events: InterviewScoreStreamEvent[] = [];
    await subscribeInterviewScoreStream({
      sessionId: "sess_1",
      signal: new AbortController().signal,
      fetcher,
      onScoreUpdate: (ev) => events.push(ev)
    });

    expect(events.map((e) => e.type)).toEqual(["status", "completed"]);
  });
});
