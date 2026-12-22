import { describe, expect, it, vi } from "vitest";
import type { DebriefStreamEvent } from "@career-os/shared";
import { streamDebriefEvents } from "./use-debrief-sse";

function makeSseResponse(chunks: string[], status = 200): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    status,
    headers: { "content-type": "text/event-stream" },
  });
}

describe("streamDebriefEvents", () => {
  it("parses status, heartbeat, and completed SSE events in order", async () => {
    const events: DebriefStreamEvent[] = [];
    const fetchFn = vi.fn<typeof fetch>(async () =>
      makeSseResponse([
        'event: status\ndata: {"type":"status","debriefId":"deb_1","status":"PROCESSING"}\n\n',
        'event: heartbeat\ndata: {"type":"heartbeat","debriefId":"deb_1","timestamp":"2026-12-22T07:00:15.000Z"}\n\n',
        'event: completed\ndata: {"type":"completed","debriefId":"deb_1","status":"COMPLETED","debrief":{"id":"deb_1","jobApplicationId":"app_1","roundType":"HR_SCREENING","language":"EN","interviewDate":null,"status":"COMPLETED","overallScore":82,"assessedLevel":"SENIOR","summary":"Strong","errorMessage":null,"provider":"mock","createdAt":"2026-12-22T07:00:00.000Z","updatedAt":"2026-12-22T07:00:15.000Z","items":[]}}\n\n',
      ]),
    );

    await streamDebriefEvents({
      debriefId: "deb_1",
      fetchFn,
      onEvent: (event) => events.push(event),
    });

    expect(fetchFn).toHaveBeenCalledWith(
      "/api/debriefs/deb_1/stream",
      expect.objectContaining({
        method: "GET",
        headers: { Accept: "text/event-stream" },
      }),
    );
    expect(events.map((e) => e.type)).toEqual(["status", "heartbeat", "completed"]);
  });

  it("throws descriptive error when stream endpoint returns non-OK HTTP status", async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ error: { message: "Interview debrief not found" } }), {
          status: 404,
          headers: { "content-type": "application/json" },
        }),
    );

    await expect(
      streamDebriefEvents({
        debriefId: "missing",
        fetchFn,
        onEvent: vi.fn(),
      }),
    ).rejects.toThrow("Interview debrief not found");
  });

  it("stops cleanly when aborted without emitting error", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchFn = vi.fn<typeof fetch>();

    await expect(
      streamDebriefEvents({
        debriefId: "deb_1",
        signal: controller.signal,
        fetchFn,
        onEvent: vi.fn(),
      }),
    ).resolves.toBeUndefined();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
