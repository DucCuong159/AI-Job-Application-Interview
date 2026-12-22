"use client";

import * as React from "react";
import {
  INTERVIEW_AUDIO_MAX_DURATION_MS,
  transcribeInterviewResponseSchema,
  type InterviewLanguage
} from "@career-os/shared";
import { apiFetch } from "@/lib/api-client";

export type VoiceRecorderStatus = "idle" | "recording" | "transcribing" | "error";

export interface VoiceInputSnapshot {
  status: VoiceRecorderStatus;
  isListening: boolean;
  isTranscribing: boolean;
  elapsedMs: number;
  canRetry: boolean;
  error: string | null;
}

export interface MediaRecorderLike {
  readonly state: string;
  readonly mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((event: { error?: { message?: string } }) => void) | null;
  start(timeslice?: number): void;
  stop(): void;
}

export interface AudioAnalyserLike {
  fftSize: number;
  smoothingTimeConstant: number;
  readonly frequencyBinCount: number;
  getByteFrequencyData(array: Uint8Array<ArrayBuffer>): void;
}

export interface AudioContextLike {
  createMediaStreamSource(stream: MediaStream): { connect(dest: unknown): void };
  createAnalyser(): AudioAnalyserLike;
  close(): Promise<void>;
}

const PREFERRED_AUDIO_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4"
] as const;

export function selectSupportedAudioMimeType(
  isTypeSupported?: (mimeType: string) => boolean
): string {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function"
      ? (mime: string) => MediaRecorder.isTypeSupported(mime)
      : null);

  if (!checker) {
    return "";
  }

  for (const candidate of PREFERRED_AUDIO_MIME_TYPES) {
    if (checker(candidate)) {
      return candidate;
    }
  }
  return "";
}

export function isVoiceRecordingSupported(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function" &&
    typeof MediaRecorder !== "undefined"
  );
}

export function mergeBaseAndTranscript(baseText: string, transcript: string): string {
  const cleanBase = baseText.trim();
  const cleanTranscript = transcript.trim();
  if (!cleanTranscript) {
    return cleanBase;
  }
  if (!cleanBase) {
    return cleanTranscript;
  }
  return `${cleanBase} ${cleanTranscript}`.trim();
}

export function audioExtensionFromMimeType(mimeType: string): string {
  const base = (mimeType.split(";")[0] ?? "").trim().toLowerCase();
  if (base === "audio/mp4" || base === "audio/x-m4a") return "m4a";
  if (base === "audio/ogg") return "ogg";
  if (base === "audio/wav") return "wav";
  if (base === "audio/mpeg" || base === "audio/mp3") return "mp3";
  return "webm";
}

export async function uploadInterviewAudioForTranscription(
  sessionId: string,
  blob: Blob,
  signal?: AbortSignal
): Promise<string> {
  const mimeType = blob.type || "audio/webm";
  const ext = audioExtensionFromMimeType(mimeType);
  const formData = new FormData();
  formData.append("file", blob, `answer.${ext}`);

  const response = await apiFetch(`/api/interviews/${encodeURIComponent(sessionId)}/transcribe`, {
    method: "POST",
    body: formData,
    signal
  });

  const payload = (await response.json().catch(() => null)) as
    | { transcript?: unknown; provider?: unknown; error?: { message?: string } }
    | null;

  if (!response.ok) {
    const message =
      payload?.error?.message ??
      (response.status === 413
        ? "Audio recording is too large. Please keep each answer under 5 minutes."
        : "Failed to transcribe your voice recording.");
    throw new Error(message);
  }

  const parsed = transcribeInterviewResponseSchema.parse(payload);
  return parsed.transcript;
}

export function createVoiceInputController(options: {
  sessionId: string;
  language: InterviewLanguage;
  isSupported?: () => boolean;
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  createMediaRecorder?: (stream: MediaStream, mimeType: string) => MediaRecorderLike;
  createAudioContext?: () => AudioContextLike | null;
  transcribeAudio?: (sessionId: string, blob: Blob, signal?: AbortSignal) => Promise<string>;
  maxDurationMs?: number;
  onStateChange: (snapshot: VoiceInputSnapshot) => void;
  onAnalyserChange?: (analyser: AudioAnalyserLike | null) => void;
  onTranscriptChange: (nextText: string) => void;
  now?: () => number;
}) {
  const maxDurationMs = options.maxDurationMs ?? INTERVIEW_AUDIO_MAX_DURATION_MS;
  const nowFn = options.now ?? (() => Date.now());

  let status: VoiceRecorderStatus = "idle";
  let elapsedMs = 0;
  let error: string | null = null;
  let startedAtMs: number | null = null;

  let mediaStream: MediaStream | null = null;
  let mediaRecorder: MediaRecorderLike | null = null;
  let audioContext: AudioContextLike | null = null;
  let chunks: Blob[] = [];
  let discardOnStop = false;

  let baseText = "";
  let pendingBlob: Blob | null = null;
  let pendingBaseText = "";
  let transcribeAbortController: AbortController | null = null;

  let elapsedTimer: ReturnType<typeof setInterval> | null = null;
  let maxDurationTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;
  let startSeq = 0;

  function emitState(): void {
    if (disposed) return;
    options.onStateChange({
      status,
      isListening: status === "recording",
      isTranscribing: status === "transcribing",
      elapsedMs,
      canRetry: pendingBlob !== null && status === "error",
      error
    });
  }

  function clearTimers(): void {
    if (elapsedTimer !== null) {
      clearInterval(elapsedTimer);
      elapsedTimer = null;
    }
    if (maxDurationTimer !== null) {
      clearTimeout(maxDurationTimer);
      maxDurationTimer = null;
    }
  }

  function releaseMediaResources(): void {
    clearTimers();
    options.onAnalyserChange?.(null);

    if (audioContext) {
      const ctx = audioContext;
      audioContext = null;
      void ctx.close().catch(() => undefined);
    }

    if (mediaStream) {
      for (const track of mediaStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors during cleanup.
        }
      }
      mediaStream = null;
    }

    if (mediaRecorder) {
      mediaRecorder.ondataavailable = null;
      mediaRecorder.onstop = null;
      mediaRecorder.onerror = null;
      mediaRecorder = null;
    }
  }

  async function runTranscription(blob: Blob, draftBase: string): Promise<void> {
    if (disposed) return;

    status = "transcribing";
    error = null;
    pendingBlob = blob;
    pendingBaseText = draftBase;
    emitState();

    transcribeAbortController?.abort();
    const abortController = new AbortController();
    transcribeAbortController = abortController;

    const transcribeFn = options.transcribeAudio ?? uploadInterviewAudioForTranscription;

    try {
      const transcript = await transcribeFn(options.sessionId, blob, abortController.signal);
      if (disposed || abortController.signal.aborted) {
        return;
      }

      pendingBlob = null;
      pendingBaseText = "";
      status = "idle";
      elapsedMs = 0;

      if (!transcript.trim()) {
        error =
          options.language === "VI"
            ? "Không nghe rõ giọng nói trong đoạn ghi âm. Hãy thử nói gần micro hơn."
            : "No intelligible speech detected. Try speaking closer to your microphone.";
        emitState();
        return;
      }

      error = null;
      options.onTranscriptChange(mergeBaseAndTranscript(draftBase, transcript));
      emitState();
    } catch (err) {
      if (disposed || abortController.signal.aborted) {
        return;
      }
      status = "error";
      error =
        err instanceof Error && err.message
          ? err.message
          : options.language === "VI"
            ? "Không thể chuyển giọng nói thành văn bản. Bấm Thử lại để gửi lại đoạn ghi âm."
            : "Failed to transcribe recording. Click Retry to submit again.";
      emitState();
    } finally {
      if (transcribeAbortController === abortController) {
        transcribeAbortController = null;
      }
    }
  }

  async function start(existingText = ""): Promise<void> {
    if (status === "recording" || status === "transcribing") {
      return;
    }

    const supported = options.isSupported ? options.isSupported() : isVoiceRecordingSupported();
    if (!supported) {
      status = "error";
      error =
        options.language === "VI"
          ? "Trình duyệt này không hỗ trợ ghi âm micro. Bạn có thể gõ trực tiếp câu trả lời."
          : "Voice recording is not supported in this browser. You can type your answer directly.";
      emitState();
      return;
    }

    pendingBlob = null;
    pendingBaseText = "";
    baseText = existingText.trim();
    chunks = [];
    discardOnStop = false;
    elapsedMs = 0;
    error = null;

    const requestMedia =
      options.getUserMedia ??
      ((constraints: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(constraints));
    const myStartSeq = ++startSeq;

    try {
      const stream = await requestMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      if (disposed || myStartSeq !== startSeq) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStream = stream;

      try {
        const ctx = options.createAudioContext
          ? options.createAudioContext()
          : typeof AudioContext !== "undefined"
            ? (new AudioContext() as unknown as AudioContextLike)
            : null;
        if (ctx) {
          audioContext = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          analyser.smoothingTimeConstant = 0.8;
          source.connect(analyser);
          options.onAnalyserChange?.(analyser);
        }
      } catch {
        // Waveform visualization is optional; continue recording even if AudioContext fails.
      }

      const mimeType = selectSupportedAudioMimeType();
      const recorder = options.createMediaRecorder
        ? options.createMediaRecorder(stream, mimeType)
        : (new MediaRecorder(stream, {
            ...(mimeType ? { mimeType } : {}),
            audioBitsPerSecond: 32_000
          }) as unknown as MediaRecorderLike);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunks.push(event.data);
        }
      };

      recorder.onerror = (event) => {
        releaseMediaResources();
        status = "error";
        error =
          event.error?.message ??
          (options.language === "VI"
            ? "Đã xảy ra lỗi khi ghi âm micro."
            : "An error occurred while recording audio.");
        emitState();
      };

      recorder.onstop = () => {
        const recordedMime = recorder.mimeType || mimeType || "audio/webm";
        const recordedChunks = chunks;
        const shouldDiscard = discardOnStop;
        const draftBase = baseText;
        chunks = [];
        discardOnStop = false;
        releaseMediaResources();

        if (shouldDiscard || disposed) {
          status = "idle";
          elapsedMs = 0;
          error = null;
          emitState();
          return;
        }

        const audioBlob = new Blob(recordedChunks, { type: recordedMime });
        if (audioBlob.size === 0) {
          status = "idle";
          elapsedMs = 0;
          error =
            options.language === "VI"
              ? "Đoạn ghi âm trống. Hãy thử nói lại."
              : "Recording was empty. Please try speaking again.";
          emitState();
          return;
        }

        void runTranscription(audioBlob, draftBase);
      };

      mediaRecorder = recorder;
      startedAtMs = nowFn();
      status = "recording";
      emitState();

      recorder.start(250);

      elapsedTimer = setInterval(() => {
        if (startedAtMs !== null) {
          elapsedMs = Math.max(0, nowFn() - startedAtMs);
          emitState();
        }
      }, 250);

      maxDurationTimer = setTimeout(() => {
        stop();
      }, maxDurationMs);
    } catch (err) {
      releaseMediaResources();
      status = "error";
      const errName = err instanceof Error ? err.name : "";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        error =
          options.language === "VI"
            ? "Quyền truy cập micro bị từ chối. Hãy cấp quyền micro hoặc gõ câu trả lời."
            : "Microphone permission was denied. Allow microphone access or type your answer.";
      } else if (errName === "NotFoundError") {
        error =
          options.language === "VI"
            ? "Không tìm thấy thiết bị micro trên máy của bạn."
            : "No microphone device was found on your system.";
      } else {
        error =
          options.language === "VI"
            ? "Không thể khởi động micro. Vui lòng thử lại."
            : "Unable to start microphone recording. Please try again.";
      }
      emitState();
    }
  }

  function stop(): void {
    if (status !== "recording" || !mediaRecorder) {
      return;
    }
    discardOnStop = false;
    clearTimers();
    try {
      if (mediaRecorder.state !== "inactive") {
        mediaRecorder.stop();
      }
    } catch {
      releaseMediaResources();
      status = "idle";
      emitState();
    }
  }

  function cancel(): void {
    startSeq += 1;
    if (status === "recording" && mediaRecorder) {
      discardOnStop = true;
      clearTimers();
      try {
        if (mediaRecorder.state !== "inactive") {
          mediaRecorder.stop();
          return;
        }
      } catch {
        // Fall through to full resource cleanup.
      }
    }
    transcribeAbortController?.abort();
    transcribeAbortController = null;
    releaseMediaResources();
    pendingBlob = null;
    pendingBaseText = "";
    status = "idle";
    elapsedMs = 0;
    error = null;
    emitState();
  }

  function toggle(existingText = ""): void {
    if (status === "recording") {
      stop();
    } else if (status === "idle" || status === "error") {
      void start(existingText);
    }
  }

  function retry(existingText?: string): void {
    if (!pendingBlob || status !== "error") {
      return;
    }
    const nextBase = existingText !== undefined ? existingText.trim() : pendingBaseText;
    void runTranscription(pendingBlob, nextBase);
  }

  function discardRetry(): void {
    pendingBlob = null;
    pendingBaseText = "";
    if (status === "error") {
      status = "idle";
      error = null;
      emitState();
    }
  }

  function dispose(): void {
    startSeq += 1;
    disposed = true;
    discardOnStop = true;
    transcribeAbortController?.abort();
    transcribeAbortController = null;
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      try {
        mediaRecorder.stop();
      } catch {
        // Ignore stop error on unmount.
      }
    }
    releaseMediaResources();
    pendingBlob = null;
    pendingBaseText = "";
  }

  return {
    start,
    stop,
    cancel,
    toggle,
    retry,
    discardRetry,
    dispose
  };
}

function subscribeNoop(): () => void {
  return () => undefined;
}

function getClientVoiceSupportSnapshot(): boolean {
  return isVoiceRecordingSupported();
}

function getServerVoiceSupportSnapshot(): boolean {
  return false;
}

export function useVoiceInput(
  sessionId: string,
  language: InterviewLanguage,
  onTranscriptChange: (nextText: string) => void,
  onError?: (message: string) => void
) {
  const isSupported = React.useSyncExternalStore(
    subscribeNoop,
    getClientVoiceSupportSnapshot,
    getServerVoiceSupportSnapshot
  );

  const [snapshot, setSnapshot] = React.useState<VoiceInputSnapshot>({
    status: "idle",
    isListening: false,
    isTranscribing: false,
    elapsedMs: 0,
    canRetry: false,
    error: null
  });

  const [analyserNode, setAnalyserNode] = React.useState<AudioAnalyserLike | null>(null);

  const onTranscriptChangeRef = React.useRef(onTranscriptChange);
  React.useEffect(() => {
    onTranscriptChangeRef.current = onTranscriptChange;
  }, [onTranscriptChange]);

  const onErrorRef = React.useRef(onError);
  React.useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const controllerRef = React.useRef<ReturnType<typeof createVoiceInputController> | null>(null);

  React.useEffect(() => {
    const controller = createVoiceInputController({
      sessionId,
      language,
      onStateChange: (next) => {
        setSnapshot(next);
        if (next.error) {
          onErrorRef.current?.(next.error);
        }
      },
      onAnalyserChange: (nextAnalyser) => {
        setAnalyserNode(nextAnalyser);
      },
      onTranscriptChange: (nextText) => onTranscriptChangeRef.current(nextText)
    });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, [sessionId, language]);

  const toggle = React.useCallback((existingText = "") => {
    controllerRef.current?.toggle(existingText);
  }, []);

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
    status: snapshot.status,
    isListening: snapshot.isListening,
    isTranscribing: snapshot.isTranscribing,
    elapsedMs: snapshot.elapsedMs,
    canRetry: snapshot.canRetry,
    error: snapshot.error,
    analyserNode,
    toggle,
    stop,
    cancel,
    retry,
    discardRetry
  };
}
