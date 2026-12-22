"use client";

import * as React from "react";
import type {
  InterviewScoreStreamEvent,
  InterviewSessionDetailDto,
  InterviewStreamEvent,
  InterviewTurnFeedback,
  InterviewTurnKind,
  RespondInterviewInput
} from "@career-os/shared";
import { apiFetch } from "@/lib/api-client";
import { consumeSseReadableStream } from "../lib/sse-parser";

interface SendTurnCallbacks {
  onTurnFeedback?: (feedback: InterviewTurnFeedback) => void;
  onDone: (session: InterviewSessionDetailDto, readyToFinish: boolean) => void;
  onError?: (message: string) => void;
}

export async function executeInterviewTurnStream(params: {
  sessionId: string;
  input: RespondInterviewInput;
  signal: AbortSignal;
  fetcher?: typeof apiFetch;
  onMeta?: (turnKind: InterviewTurnKind) => void;
  onToken?: (delta: string) => void;
  onTurnFeedback?: (feedback: InterviewTurnFeedback) => void;
  onDone: (session: InterviewSessionDetailDto, readyToFinish: boolean) => void;
  onError?: (message: string) => void;
}): Promise<boolean> {
  const {
    sessionId,
    input,
    signal,
    fetcher = apiFetch,
    onMeta,
    onToken,
    onTurnFeedback,
    onDone,
    onError
  } = params;

  let completedNormally = false;
  const response = await fetcher(
    `/api/interviews/${encodeURIComponent(sessionId)}/respond`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      signal
    }
  );

  if (!response.ok || !response.body) {
    const payload = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    const message =
      payload?.error?.message ?? `Failed to submit turn (${response.status}).`;
    onError?.(message);
    return false;
  }

  await consumeSseReadableStream(
    response.body,
    (frame) => {
      if (!frame.json || typeof frame.json !== "object") {
        return;
      }
      const event = frame.json as InterviewStreamEvent;
      if (event.type === "meta") {
        onMeta?.(event.turnKind);
      } else if (event.type === "token") {
        onToken?.(event.delta);
      } else if (event.type === "turn_feedback") {
        onTurnFeedback?.(event.feedback);
      } else if (event.type === "done") {
        completedNormally = true;
        onDone(event.session, event.readyToFinish);
      } else if (event.type === "error") {
        onError?.(event.message);
      }
    },
    signal
  );

  return completedNormally;
}

export async function subscribeInterviewScoreStream(params: {
  sessionId: string;
  signal: AbortSignal;
  fetcher?: typeof apiFetch;
  onOpen?: () => void;
  onScoreUpdate: (event: InterviewScoreStreamEvent) => void;
}): Promise<void> {
  const { sessionId, signal, fetcher = apiFetch, onOpen, onScoreUpdate } = params;
  const response = await fetcher(
    `/api/interviews/${encodeURIComponent(sessionId)}/score-stream`,
    {
      method: "GET",
      signal
    }
  );

  if (!response.ok || !response.body) {
    return;
  }

  onOpen?.();

  await consumeSseReadableStream(
    response.body,
    (frame) => {
      if (!frame.json || typeof frame.json !== "object") {
        return;
      }
      onScoreUpdate(frame.json as InterviewScoreStreamEvent);
    },
    signal
  );
}

export function useInterviewStream(sessionId: string) {
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [streamingText, setStreamingText] = React.useState("");
  const [streamingTurnKind, setStreamingTurnKind] = React.useState<InterviewTurnKind | null>(null);
  const [streamError, setStreamError] = React.useState<string | null>(null);

  const abortControllerRef = React.useRef<AbortController | null>(null);

  const stopStreaming = React.useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
  }, []);

  React.useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const sendTurn = React.useCallback(
    async (input: RespondInterviewInput, callbacks: SendTurnCallbacks): Promise<boolean> => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsStreaming(true);
      setStreamingText("");
      setStreamingTurnKind(null);
      setStreamError(null);

      let completedNormally = false;

      try {
        completedNormally = await executeInterviewTurnStream({
          sessionId,
          input,
          signal: controller.signal,
          onMeta: (turnKind) => {
            if (abortControllerRef.current === controller) {
              setStreamingTurnKind(turnKind);
            }
          },
          onToken: (delta) => {
            if (abortControllerRef.current === controller) {
              setStreamingText((prev) => `${prev}${delta}`);
            }
          },
          onTurnFeedback: (feedback) => {
            if (abortControllerRef.current === controller) {
              callbacks.onTurnFeedback?.(feedback);
            }
          },
          onDone: (session, readyToFinish) => {
            if (abortControllerRef.current === controller) {
              setStreamingText("");
              setStreamingTurnKind(null);
            }
            callbacks.onDone(session, readyToFinish);
          },
          onError: (message) => {
            if (abortControllerRef.current === controller) {
              setStreamError(message);
            }
            callbacks.onError?.(message);
          }
        });

        return completedNormally;
      } catch (error) {
        if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
          return false;
        }
        const message =
          error instanceof Error ? error.message : "Network error while streaming response.";
        if (abortControllerRef.current === controller) {
          setStreamError(message);
        }
        callbacks.onError?.(message);
        return false;
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          setIsStreaming(false);
          if (!completedNormally) {
            setStreamingText("");
            setStreamingTurnKind(null);
          }
        }
      }
    },
    [sessionId]
  );

  return {
    isStreaming,
    streamingText,
    streamingTurnKind,
    streamError,
    sendTurn,
    stopStreaming
  };
}

export function useScoreStream(params: {
  sessionId: string;
  enabled: boolean;
  onScoreUpdate: (event: InterviewScoreStreamEvent) => void;
}): { isConnected: boolean } {
  const { sessionId, enabled, onScoreUpdate } = params;
  const [isConnected, setIsConnected] = React.useState(false);
  const onScoreUpdateRef = React.useRef(onScoreUpdate);
  React.useEffect(() => {
    onScoreUpdateRef.current = onScoreUpdate;
  }, [onScoreUpdate]);

  React.useEffect(() => {
    if (!enabled) {
      return;
    }

    const controller = new AbortController();
    let active = true;

    void Promise.resolve()
      .then(() => {
        if (!active || controller.signal.aborted) return;
        return subscribeInterviewScoreStream({
          sessionId,
          signal: controller.signal,
          onOpen: () => {
            if (active && !controller.signal.aborted) {
              setIsConnected(true);
            }
          },
          onScoreUpdate: (event) => onScoreUpdateRef.current(event)
        });
      })
      .catch(() => {
        // Transient transport drops are tolerated; the parent fallback poll activates when disconnected.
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
  }, [sessionId, enabled]);

  return { isConnected: enabled && isConnected };
}
