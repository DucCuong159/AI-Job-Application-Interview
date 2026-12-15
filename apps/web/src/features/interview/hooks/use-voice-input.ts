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
  draftTranscript: string;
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

export function createVoiceInputController(options: {
  getRecognitionConstructor: () => SpeechRecognitionConstructor | null;
  onChange: (snapshot: VoiceInputSnapshot) => void;
}) {
  let recognition: SpeechRecognitionLike | null = null;
  let isListening = false;
  let finalTranscript = "";
  let interimTranscript = "";
  let error: string | null = null;

  function buildDraft(): string {
    return [finalTranscript.trim(), interimTranscript.trim()].filter(Boolean).join(" ").trim();
  }

  function emit(): void {
    options.onChange({
      isListening,
      draftTranscript: buildDraft(),
      error
    });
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

  function start(language: InterviewLanguage): void {
    const Ctor = options.getRecognitionConstructor();
    if (!Ctor) {
      error = "Voice input is not supported in this browser. You can type your answer directly.";
      emit();
      return;
    }

    releaseRecognition(true);
    finalTranscript = "";
    interimTranscript = "";
    error = null;

    try {
      const instance = new Ctor();
      instance.lang = mapInterviewLanguageToSpeechLocale(language);
      instance.interimResults = true;
      instance.continuous = true;

      instance.onresult = (event) => {
        let nextInterim = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result?.[0]?.transcript ?? "";
          if (!transcript) continue;
          if (result?.isFinal) {
            finalTranscript = `${finalTranscript} ${transcript}`.trim();
          } else {
            nextInterim = `${nextInterim} ${transcript}`.trim();
          }
        }
        interimTranscript = nextInterim;
        emit();
      };

      instance.onerror = (event) => {
        const code = event.error ?? "unknown";
        if (code === "aborted") {
          return;
        }
        error =
          code === "not-allowed"
            ? "Microphone permission was denied. Allow microphone access or type your answer."
            : code === "no-speech"
              ? "No speech detected. Try speaking closer to your microphone."
              : `Voice recognition error (${code}).`;
        isListening = false;
        releaseRecognition(false);
        emit();
      };

      instance.onend = () => {
        isListening = false;
        releaseRecognition(false);
        emit();
      };

      recognition = instance;
      isListening = true;
      emit();
      instance.start();
    } catch {
      isListening = false;
      releaseRecognition(false);
      error = "Unable to start voice recognition.";
      emit();
    }
  }

  function stop(): void {
    if (!recognition) {
      isListening = false;
      emit();
      return;
    }
    try {
      recognition.stop();
    } catch {
      isListening = false;
      releaseRecognition(false);
      emit();
    }
  }

  function cancel(): void {
    releaseRecognition(true);
    isListening = false;
    finalTranscript = "";
    interimTranscript = "";
    error = null;
    emit();
  }

  function commit(): string {
    const finalized = buildDraft();
    releaseRecognition(true);
    isListening = false;
    finalTranscript = "";
    interimTranscript = "";
    error = null;
    emit();
    return finalized;
  }

  function dispose(): void {
    releaseRecognition(true);
    isListening = false;
  }

  return {
    start,
    stop,
    cancel,
    commit,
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

export function useVoiceInput(language: InterviewLanguage) {
  const isSupported = React.useSyncExternalStore(
    subscribeNoop,
    getClientVoiceSupportSnapshot,
    getServerVoiceSupportSnapshot
  );

  const [snapshot, setSnapshot] = React.useState<VoiceInputSnapshot>({
    isListening: false,
    draftTranscript: "",
    error: null
  });

  const controllerRef = React.useRef<ReturnType<typeof createVoiceInputController> | null>(null);

  React.useEffect(() => {
    const controller = createVoiceInputController({
      getRecognitionConstructor: getBrowserSpeechRecognition,
      onChange: setSnapshot
    });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  const start = React.useCallback(() => {
    controllerRef.current?.start(language);
  }, [language]);

  const stop = React.useCallback(() => {
    controllerRef.current?.stop();
  }, []);

  const cancel = React.useCallback(() => {
    controllerRef.current?.cancel();
  }, []);

  const commit = React.useCallback(() => {
    return controllerRef.current?.commit() ?? "";
  }, []);

  return {
    isSupported,
    isListening: snapshot.isListening,
    draftTranscript: snapshot.draftTranscript,
    error: snapshot.error,
    start,
    stop,
    cancel,
    commit
  };
}
