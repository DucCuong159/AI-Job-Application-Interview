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

export interface DebriefVoiceControllerLike {
  toggle(existingText?: string): void;
  stop(): void;
  cancel(): void;
  retry(existingText?: string): void;
  discardRetry(): void;
  dispose(): void;
}

export interface DebriefVoiceControllerState {
  activeTarget: DebriefVoiceTarget | null;
  snapshot: VoiceInputSnapshot;
}

export async function uploadDebriefAudioForTranscription(
  language: InterviewLanguage,
  blob: Blob,
  signal?: AbortSignal,
  fetchFn: typeof fetch = apiFetch,
): Promise<string> {
  const mimeType = blob.type || "audio/webm";
  const ext = audioExtensionFromMimeType(mimeType);
  const formData = new FormData();
  formData.append("file", blob, `debrief.${ext}`);
  formData.append("language", language);

  const response = await fetchFn("/api/debriefs/transcribe", {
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

export interface CreateDebriefVoiceControllerOptions {
  language: InterviewLanguage;
  onActiveTargetChange: (target: DebriefVoiceTarget | null) => void;
  onStartingChange?: (starting: boolean) => void;
  onStateChange: (snapshot: VoiceInputSnapshot) => void;
  onAnalyserChange?: (analyser: AudioAnalyserLike | null) => void;
  onTranscript: (target: DebriefVoiceTarget, nextText: string) => void;
  createController?: (params: {
    sessionId: string;
    language: InterviewLanguage;
    transcribeAudio: (sessionId: string, blob: Blob, signal?: AbortSignal) => Promise<string>;
    onStateChange: (next: VoiceInputSnapshot) => void;
    onAnalyserChange: (nextAnalyser: AudioAnalyserLike | null) => void;
    onTranscriptChange: (nextText: string) => void;
  }) => DebriefVoiceControllerLike;
}

export function createDebriefVoiceController(
  options: CreateDebriefVoiceControllerOptions,
) {
  let activeTarget: DebriefVoiceTarget | null = null;
  let status: VoiceInputSnapshot["status"] = "idle";
  let isStarting = false;

  const setActiveTarget = (next: DebriefVoiceTarget | null) => {
    activeTarget = next;
    options.onActiveTargetChange(next);
  };

  const setStarting = (next: boolean) => {
    if (isStarting === next) return;
    isStarting = next;
    options.onStartingChange?.(next);
  };

  const controllerFactory = options.createController ?? createVoiceInputController;
  const controller = controllerFactory({
    sessionId: "debrief",
    language: options.language,
    transcribeAudio: (_sessionId, blob, signal) =>
      uploadDebriefAudioForTranscription(options.language, blob, signal),
    onStateChange: (next) => {
      status = next.status;
      setStarting(false);
      options.onStateChange(next);
      if (next.status === "idle" && next.error === null) {
        setActiveTarget(null);
      }
    },
    onAnalyserChange: (nextAnalyser) => {
      options.onAnalyserChange?.(nextAnalyser);
    },
    onTranscriptChange: (nextText) => {
      if (activeTarget) {
        options.onTranscript(activeTarget, nextText);
      }
    },
  });

  const toggleForTarget = (target: DebriefVoiceTarget, existingText: string) => {
    // Block duplicate clicks and target switches while getUserMedia() permission prompt is pending.
    if (isStarting) {
      return;
    }

    const isSameTarget =
      activeTarget !== null &&
      activeTarget.itemId === target.itemId &&
      activeTarget.field === target.field;

    if (isSameTarget) {
      if (status === "idle" || status === "error") {
        setStarting(true);
      }
      controller.toggle(existingText);
      return;
    }

    // Prevent switching targets mid-recording/transcription before async MediaRecorder.onstop completes.
    if (status === "recording" || status === "transcribing") {
      return;
    }

    if (activeTarget !== null) {
      controller.discardRetry();
    }
    setActiveTarget(target);
    setStarting(true);
    controller.toggle(existingText);
  };

  return {
    getActiveTarget: () => activeTarget,
    isStarting: () => isStarting,
    toggleForTarget,
    stop: () => controller.stop(),
    cancel: () => {
      setStarting(false);
      controller.cancel();
      setActiveTarget(null);
    },
    retry: (existingText?: string) => controller.retry(existingText),
    discardRetry: () => {
      setStarting(false);
      controller.discardRetry();
      setActiveTarget(null);
    },
    dispose: () => {
      controller.dispose();
      activeTarget = null;
      status = "idle";
      isStarting = false;
    },
  };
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
  const [isStarting, setIsStarting] = React.useState(false);
  const [snapshot, setSnapshot] = React.useState<VoiceInputSnapshot>({
    status: "idle",
    isListening: false,
    isTranscribing: false,
    elapsedMs: 0,
    canRetry: false,
    error: null,
  });
  const [analyserNode, setAnalyserNode] = React.useState<AudioAnalyserLike | null>(null);

  const onTranscriptRef = React.useRef(onTranscript);
  React.useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const controllerRef = React.useRef<ReturnType<typeof createDebriefVoiceController> | null>(
    null,
  );

  React.useEffect(() => {
    const controller = createDebriefVoiceController({
      language,
      onActiveTargetChange: setActiveTarget,
      onStartingChange: setIsStarting,
      onStateChange: setSnapshot,
      onAnalyserChange: setAnalyserNode,
      onTranscript: (target, nextText) => onTranscriptRef.current(target, nextText),
    });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [language]);

  const toggleForTarget = React.useCallback(
    (target: DebriefVoiceTarget, existingText: string) => {
      controllerRef.current?.toggleForTarget(target, existingText);
    },
    [],
  );

  const stop = React.useCallback(() => {
    controllerRef.current?.stop();
  }, []);

  const cancel = React.useCallback(() => {
    controllerRef.current?.cancel();
  }, []);

  const retry = React.useCallback((existingText?: string) => {
    controllerRef.current?.retry(existingText);
  }, []);

  const discardRetry = React.useCallback(() => {
    controllerRef.current?.discardRetry();
  }, []);

  return {
    isSupported,
    activeTarget,
    isStarting,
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
