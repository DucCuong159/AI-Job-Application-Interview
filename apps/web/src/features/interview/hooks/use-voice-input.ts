"use client";

import * as React from "react";
import type { InterviewLanguage } from "@career-os/shared";

export interface SpeechRecognitionResultAlternativeLike {
  readonly transcript: string;
}

export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly [index: number]: SpeechRecognitionResultAlternativeLike | undefined;
}

export interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionErrorEventLike {
  readonly error?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export interface VoiceInputSnapshot {
  isListening: boolean;
  error: string | null;
}

export function getBrowserSpeechRecognition(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function mapInterviewLanguageToSpeechLocale(language: InterviewLanguage): string {
  return language === "VI" ? "vi-VN" : "en-US";
}

export const VOICE_PAUSE_MERGE_WINDOW_MS = 3500;

export function mergeVoiceFinalSegment(
  prev: string,
  nextRaw: string,
  elapsedMs: number | null,
  language: InterviewLanguage = "VI"
): string {
  const next = nextRaw.trim();
  if (!next) {
    return prev;
  }
  if (!prev) {
    return next;
  }

  if (elapsedMs !== null && elapsedMs < VOICE_PAUSE_MERGE_WINDOW_MS) {
    const strippedPrev = prev.replace(/\.+\s*$/, "").trimEnd();
    const firstWord = next.split(/\s+/)[0] ?? "";
    const shouldLowercase =
      /^[A-ZÀ-Ỹ][a-zà-ỹ]*$/.test(firstWord) &&
      !(language === "EN" && firstWord === "I");
    const normalizedNext = shouldLowercase
      ? `${next.charAt(0).toLowerCase()}${next.slice(1)}`
      : next;
    return `${strippedPrev} ${normalizedNext}`.trim();
  }

  return `${prev} ${next}`.trim();
}

export function createVoiceInputController(options: {
  getRecognitionConstructor: () => SpeechRecognitionConstructor | null;
  onStateChange: (snapshot: VoiceInputSnapshot) => void;
  onTranscriptChange: (nextText: string) => void;
  now?: () => number;
}) {
  let recognition: SpeechRecognitionLike | null = null;
  let isListening = false;
  let shouldListen = false;
  let activeLanguage: InterviewLanguage = "EN";
  let networkRetryCount = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let baseText = "";
  let finalTranscript = "";
  let interimTranscript = "";
  let error: string | null = null;
  let lastFinalAtMs: number | null = null;

  const MAX_NETWORK_RETRIES = 2;

  function buildCombinedText(): string {
    return [baseText.trim(), finalTranscript.trim(), interimTranscript.trim()]
      .filter(Boolean)
      .join(" ")
      .trim();
  }

  function emitState(): void {
    options.onStateChange({ isListening, error });
  }

  function clearRetryTimer(): void {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function releaseRecognition(shouldAbort: boolean): void {
    if (!recognition) {
      return;
    }
    const instance = recognition;
    recognition = null;
    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;
    if (shouldAbort) {
      try {
        instance.abort();
      } catch {
        // Ignore already-stopped recognition instances.
      }
    }
  }

  function launchInstance(): void {
    const Ctor = options.getRecognitionConstructor();
    if (!Ctor) {
      shouldListen = false;
      isListening = false;
      error = "Voice input is not supported in this browser. You can type your answer directly.";
      emitState();
      return;
    }

    releaseRecognition(true);

    try {
      const instance = new Ctor();
      instance.lang = mapInterviewLanguageToSpeechLocale(activeLanguage);
      instance.interimResults = true;
      instance.continuous = true;

      instance.onresult = (event) => {
        networkRetryCount = 0;
        let nextInterim = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result?.[0]?.transcript ?? "";
          if (!transcript) continue;
          if (result?.isFinal) {
            const nowMs = options.now ? options.now() : Date.now();
            const elapsedMs = lastFinalAtMs === null ? null : nowMs - lastFinalAtMs;
            finalTranscript = mergeVoiceFinalSegment(
              finalTranscript,
              transcript,
              elapsedMs,
              activeLanguage
            );
            lastFinalAtMs = nowMs;
          } else {
            nextInterim = `${nextInterim} ${transcript}`.trim();
          }
        }
        interimTranscript = nextInterim;
        if (error !== null) {
          error = null;
          emitState();
        }
        options.onTranscriptChange(buildCombinedText());
      };

      instance.onerror = (event) => {
        const code = event.error ?? "unknown";
        if (code === "aborted") {
          return;
        }
        if (code === "network" && shouldListen && networkRetryCount < MAX_NETWORK_RETRIES) {
          baseText = buildCombinedText();
          finalTranscript = "";
          interimTranscript = "";
          networkRetryCount += 1;
          releaseRecognition(false);
          clearRetryTimer();
          const delayMs = networkRetryCount === 1 ? 400 : 1000;
          retryTimer = setTimeout(() => {
            retryTimer = null;
            if (!shouldListen) return;
            launchInstance();
          }, delayMs);
          return;
        }

        shouldListen = false;
        clearRetryTimer();
        error =
          code === "not-allowed"
            ? "Microphone permission was denied. Allow microphone access or type your answer."
            : code === "no-speech"
              ? "No speech detected. Try speaking closer to your microphone."
              : code === "network"
                ? "Voice network connection dropped. Your spoken text was kept — click Mic to resume or keep typing."
                : `Voice recognition error (${code}).`;
        isListening = false;
        releaseRecognition(false);
        emitState();
      };

      instance.onend = () => {
        if (retryTimer !== null) {
          return;
        }
        shouldListen = false;
        isListening = false;
        releaseRecognition(false);
        emitState();
      };

      recognition = instance;
      isListening = true;
      emitState();
      instance.start();
    } catch {
      shouldListen = false;
      isListening = false;
      releaseRecognition(false);
      error = "Unable to start voice recognition.";
      emitState();
    }
  }

  function start(language: InterviewLanguage, existingText = ""): void {
    const Ctor = options.getRecognitionConstructor();
    if (!Ctor) {
      shouldListen = false;
      isListening = false;
      error = "Voice input is not supported in this browser. You can type your answer directly.";
      emitState();
      return;
    }

    clearRetryTimer();
    shouldListen = true;
    activeLanguage = language;
    networkRetryCount = 0;
    baseText = existingText.trim();
    finalTranscript = "";
    interimTranscript = "";
    error = null;
    lastFinalAtMs = null;

    launchInstance();
  }

  function stop(): void {
    shouldListen = false;
    clearRetryTimer();
    if (!recognition) {
      isListening = false;
      emitState();
      return;
    }
    try {
      isListening = false;
      recognition.stop();
      emitState();
    } catch {
      isListening = false;
      releaseRecognition(false);
      emitState();
    }
  }

  function toggle(language: InterviewLanguage, existingText = ""): void {
    if (isListening) {
      stop();
    } else {
      start(language, existingText);
    }
  }

  function dispose(): void {
    shouldListen = false;
    clearRetryTimer();
    releaseRecognition(true);
    isListening = false;
  }

  return {
    start,
    stop,
    toggle,
    dispose
  };
}

function subscribeNoop(): () => void {
  return () => undefined;
}

function getClientVoiceSupportSnapshot(): boolean {
  return getBrowserSpeechRecognition() !== null;
}

function getServerVoiceSupportSnapshot(): boolean {
  return false;
}

export function useVoiceInput(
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
    isListening: false,
    error: null
  });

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
      getRecognitionConstructor: getBrowserSpeechRecognition,
      onStateChange: (next) => {
        setSnapshot(next);
        if (next.error) {
          onErrorRef.current?.(next.error);
        }
      },
      onTranscriptChange: (nextText) => onTranscriptChangeRef.current(nextText)
    });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  const toggle = React.useCallback(
    (existingText = "") => {
      controllerRef.current?.toggle(language, existingText);
    },
    [language]
  );

  const stop = React.useCallback(() => {
    controllerRef.current?.stop();
  }, []);

  return {
    isSupported,
    isListening: snapshot.isListening,
    error: snapshot.error,
    toggle,
    stop
  };
}
