"use client";

import * as React from "react";
import {
  transcribeInterviewResponseSchema,
  type InterviewLanguage,
} from "@career-os/shared";
import {
  audioExtensionFromMimeType,
  createVoiceInputController,
  isVoiceRecordingSupported,
  type AudioAnalyserLike,
  type VoiceInputSnapshot,
} from "@/features/interview/hooks/use-voice-input";
import { apiFetch } from "@/lib/api-client";

export type DebriefVoiceField = "question" | "candidateAnswer";

export interface DebriefVoiceTarget {
  itemId: string;
  field: DebriefVoiceField;
}

export async function uploadDebriefAudioForTranscription(
  language: InterviewLanguage,
  blob: Blob,
  signal?: AbortSignal,
): Promise<string> {
  const mimeType = blob.type || "audio/webm";
  const ext = audioExtensionFromMimeType(mimeType);
  const formData = new FormData();
  formData.append("file", blob, `debrief.${ext}`);
  formData.append("language", language);

  const response = await apiFetch("/api/debriefs/transcribe", {
    method: "POST",
    body: formData,
    signal,
  });

  const payload = (await response.json().catch(() => null)) as {
    transcript?: unknown;
    provider?: unknown;
    error?: { message?: string };
  } | null;

  if (!response.ok) {
    const message =
      payload?.error?.message ??
      (response.status === 413
        ? "Audio recording is too large. Please keep each recording under 5 minutes."
        : "Failed to transcribe your voice recording.");
    throw new Error(message);
  }

  const parsed = transcribeInterviewResponseSchema.parse(payload);
  return parsed.transcript;
}

function subscribeNoop(): () => void {
  return () => undefined;
}

function getClientSupport(): boolean {
  return isVoiceRecordingSupported();
}

function getServerSupport(): boolean {
  return false;
}

export function useDebriefVoice(
  language: InterviewLanguage,
  onTranscript: (target: DebriefVoiceTarget, nextText: string) => void,
) {
  const isSupported = React.useSyncExternalStore(
    subscribeNoop,
    getClientSupport,
    getServerSupport,
  );

  const [activeTarget, setActiveTarget] = React.useState<DebriefVoiceTarget | null>(null);
  const [snapshot, setSnapshot] = React.useState<VoiceInputSnapshot>({
    status: "idle",
    isListening: false,
    isTranscribing: false,
    elapsedMs: 0,
    canRetry: false,
    error: null,
  });
  const [analyserNode, setAnalyserNode] = React.useState<AudioAnalyserLike | null>(null);

  const activeTargetRef = React.useRef<DebriefVoiceTarget | null>(null);
  const statusRef = React.useRef<VoiceInputSnapshot["status"]>("idle");
  const onTranscriptRef = React.useRef(onTranscript);
  React.useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const controllerRef = React.useRef<ReturnType<typeof createVoiceInputController> | null>(
    null,
  );

  React.useEffect(() => {
    const controller = createVoiceInputController({
      sessionId: "debrief",
      language,
      transcribeAudio: (_sessionId, blob, signal) =>
        uploadDebriefAudioForTranscription(language, blob, signal),
      onStateChange: (next) => {
        statusRef.current = next.status;
        setSnapshot(next);
        if (next.status === "idle" && next.error === null) {
          activeTargetRef.current = null;
          setActiveTarget(null);
        }
      },
      onAnalyserChange: (nextAnalyser) => {
        setAnalyserNode(nextAnalyser);
      },
      onTranscriptChange: (nextText) => {
        const target = activeTargetRef.current;
        if (target) {
          onTranscriptRef.current(target, nextText);
        }
      },
    });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
      activeTargetRef.current = null;
      statusRef.current = "idle";
    };
  }, [language]);

  const toggleForTarget = React.useCallback(
    (target: DebriefVoiceTarget, existingText: string) => {
      const controller = controllerRef.current;
      if (!controller) return;

      const current = activeTargetRef.current;
      const isSameTarget =
        current !== null &&
        current.itemId === target.itemId &&
        current.field === target.field;

      if (isSameTarget) {
        controller.toggle(existingText);
        return;
      }

      // Prevent switching targets mid-recording/transcription before async MediaRecorder.onstop completes.
      if (statusRef.current === "recording" || statusRef.current === "transcribing") {
        return;
      }

      if (current !== null) {
        controller.discardRetry();
      }
      activeTargetRef.current = target;
      setActiveTarget(target);
      controller.toggle(existingText);
    },
    [],
  );

  const stop = React.useCallback(() => {
    controllerRef.current?.stop();
  }, []);

  const cancel = React.useCallback(() => {
    controllerRef.current?.cancel();
    activeTargetRef.current = null;
    setActiveTarget(null);
  }, []);

  const retry = React.useCallback((existingText?: string) => {
    controllerRef.current?.retry(existingText);
  }, []);

  const discardRetry = React.useCallback(() => {
    controllerRef.current?.discardRetry();
    activeTargetRef.current = null;
    setActiveTarget(null);
  }, []);

  return {
    isSupported,
    activeTarget,
    status: snapshot.status,
    isListening: snapshot.isListening,
    isTranscribing: snapshot.isTranscribing,
    elapsedMs: snapshot.elapsedMs,
    canRetry: snapshot.canRetry,
    error: snapshot.error,
    analyserNode,
    toggleForTarget,
    stop,
    cancel,
    retry,
    discardRetry,
  };
}
