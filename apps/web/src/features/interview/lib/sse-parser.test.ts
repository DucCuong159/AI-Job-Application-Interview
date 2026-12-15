import { describe, expect, it, vi } from "vitest";
import { consumeSseReadableStream, parseSseBuffer } from "./sse-parser";

describe("sse-parser", () => {
  it("parses complete frames and preserves incomplete remainder across chunk boundaries", () => {
    const chunk1 = 'event: meta\ndata: {"type":"meta","stageOrder":1}\n\nevent: token\ndata: {"ty';
    const first = parseSseBuffer(chunk1);

    expect(first.frames).toHaveLength(1);
    expect(first.frames[0]?.eventName).toBe("meta");
    expect(first.frames[0]?.json).toEqual({ type: "meta", stageOrder: 1 });
    expect(first.remainder).toBe('event: token\ndata: {"ty');

    const chunk2 = `${first.remainder}pe":"token","delta":"Hello"}\n\n`;
    const second = parseSseBuffer(chunk2);
    expect(second.frames).toHaveLength(1);
    expect(second.frames[0]?.eventName).toBe("token");
    expect(second.frames[0]?.json).toEqual({ type: "token", delta: "Hello" });
    expect(second.remainder).toBe("");
  });

  it("handles CRLF delimiters, multi-line data, and malformed JSON safely", () => {
    const raw =
      "event: token\r\ndata: {\"a\":\r\ndata: 1}\r\n\r\nevent: broken\r\ndata: {bad json\r\n\r\n";
    const parsed = parseSseBuffer(raw);

    expect(parsed.frames).toHaveLength(2);
    expect(parsed.frames[0]?.json).toEqual({ a: 1 });
    expect(parsed.frames[1]?.eventName).toBe("broken");
    expect(parsed.frames[1]?.json).toBeNull();
  });

  it("consumes ReadableStream chunks emitted byte-by-byte or fragmented", async () => {
    const encoder = new TextEncoder();
    const parts = [
      'event: token\ndata: {"type":"token","delta":"Xin ',
      'chào"}\n\nevent: done\ndata: {"type":"done"}'
    ];
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of parts) {
          controller.enqueue(encoder.encode(part));
        }
        controller.close();
      }
    });

    const received: Array<{ eventName: string; json: unknown }> = [];
    await consumeSseReadableStream(stream, (frame) => {
      received.push({ eventName: frame.eventName, json: frame.json });
    });

    expect(received).toEqual([
      { eventName: "token", json: { type: "token", delta: "Xin chào" } },
      { eventName: "done", json: { type: "done" } }
    ]);
  });

  it("ignores SSE comment lines and cancels pending stream reads immediately on AbortSignal", async () => {
    const encoder = new TextEncoder();
    const controller = new AbortController();
    const cancelSpy = vi.fn();
    let chunkCount = 0;

    const stream = new ReadableStream<Uint8Array>({
      pull(streamCtrl) {
        chunkCount += 1;
        if (chunkCount === 1) {
          streamCtrl.enqueue(
            encoder.encode(': keepalive\n\nevent: token\ndata: {"type":"token","delta":"Hi"}\n\n')
          );
        } else {
          // Hang waiting on chunk 2 until AbortSignal cancels reader.read()
          setTimeout(() => controller.abort(), 5);
        }
      },
      cancel: cancelSpy
    });

    const received: unknown[] = [];
    await consumeSseReadableStream(
      stream,
      (frame) => received.push(frame.json),
      controller.signal
    );

    expect(received).toEqual([{ type: "token", delta: "Hi" }]);
    expect(cancelSpy).toHaveBeenCalled();
  });
});
