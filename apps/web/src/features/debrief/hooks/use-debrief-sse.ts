"use client";

import * as React from "react";
import type { DebriefStreamEvent } from "@career-os/shared";
import { consumeSseReadableStream } from "@/features/interview/lib/sse-parser";
import { apiFetch } from "@/lib/api-client";

export interface StreamDebriefEventsOptions {
  debriefId: string;
  onEvent: (event: DebriefStreamEvent) => void;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}

function isDebriefStreamEvent(value: unknown): value is DebriefStreamEvent {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const type = (value as Record<string, unknown>).type;
  return (
    type === "status" ||
    type === "completed" ||
    type === "failed" ||
    type === "heartbeat"
  );
}

export async function streamDebriefEvents(
  options: StreamDebriefEventsOptions,
): Promise<void> {
  if (options.signal?.aborted) {
    return;
  }

  const fetchImpl = options.fetchFn ?? apiFetch;
  const response = await fetchImpl(
    `/api/debriefs/${encodeURIComponent(options.debriefId)}/stream`,
    {
      method: "GET",
      headers: { Accept: "text/event-stream" },
      cache: "no-store",
      signal: options.signal,
    },
  );

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(
      payload?.error?.message ??
        `Failed to connect debrief progress stream (${response.status}).`,
    );
  }

  if (!response.body) {
    throw new Error("Debrief progress stream returned an empty response body.");
  }

  await consumeSseReadableStream(
    response.body,
    (frame) => {
      if (isDebriefStreamEvent(frame.json)) {
        options.onEvent(frame.json);
      }
    },
    options.signal,
  );
}

export interface UseDebriefSseOptions {
  debriefId: string;
  enabled: boolean;
  onEvent: (event: DebriefStreamEvent) => void;
}

export interface UseDebriefSseState {
  isConnected: boolean;
  error: string | null;
  lastHeartbeatAt: string | null;
  reconnect: () => void;
}

export function useDebriefSse({
  debriefId,
  enabled,
  onEvent,
}: UseDebriefSseOptions): UseDebriefSseState {
  const [isConnected, setIsConnected] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [lastHeartbeatAt, setLastHeartbeatAt] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  const onEventRef = React.useRef(onEvent);
  React.useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  const reconnect = React.useCallback(() => {
    setError(null);
    setAttempt((prev) => prev + 1);
  }, []);

  React.useEffect(() => {
    if (!enabled) {
      return;
    }

    const controller = new AbortController();
    let active = true;
    let receivedTerminal = false;

    void Promise.resolve().then(async () => {
      if (!active || controller.signal.aborted) return;
      setIsConnected(true);
      setError(null);
      await streamDebriefEvents({
        debriefId,
        signal: controller.signal,
        onEvent: (event) => {
          if (!active) return;
          if (event.type === "heartbeat") {
            setLastHeartbeatAt(event.timestamp);
          } else if (event.type === "completed" || event.type === "failed") {
            receivedTerminal = true;
          }
          onEventRef.current(event);
        },
      });
      if (active && !controller.signal.aborted && !receivedTerminal) {
        setError("Connection closed before evaluation finished.");
      }
    })
      .catch((err: unknown) => {
        if (!active || controller.signal.aborted) {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Lost connection to debrief progress stream.";
        setError(message);
      })
      .finally(() => {
        if (active) {
          setIsConnected(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [debriefId, enabled, attempt]);

  return {
    isConnected: enabled && isConnected,
    error: enabled ? error : null,
    lastHeartbeatAt: enabled ? lastHeartbeatAt : null,
    reconnect,
  };
}
