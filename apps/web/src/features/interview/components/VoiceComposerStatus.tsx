"use client";

import * as React from "react";
import type { InterviewLanguage } from "@career-os/shared";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AudioAnalyserLike } from "../hooks/use-voice-input";
import { VoiceWaveformBar } from "./VoiceWaveformBar";

interface VoiceComposerStatusProps {
  isListening: boolean;
  isTranscribing: boolean;
  canRetry: boolean;
  analyserNode: AudioAnalyserLike | null;
  elapsedMs: number;
  language: InterviewLanguage;
  onStop: () => void;
  onCancel: () => void;
  onRetry: () => void;
  onDiscardRetry: () => void;
}

export const VoiceComposerStatus = React.memo(function VoiceComposerStatus({
  isListening,
  isTranscribing,
  canRetry,
  analyserNode,
  elapsedMs,
  language,
  onStop,
  onCancel,
  onRetry,
  onDiscardRetry
}: VoiceComposerStatusProps) {
  if (!isListening && !isTranscribing && !canRetry) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      {isListening ? (
        <VoiceWaveformBar
          analyserNode={analyserNode}
          elapsedMs={elapsedMs}
          language={language}
          onStop={onStop}
          onCancel={onCancel}
        />
      ) : null}

      {isTranscribing ? (
        <p
          role="status"
          aria-live="polite"
          className="flex items-center gap-1.5 rounded-md border border-blue-100 bg-blue-50/50 px-2.5 py-1.5 text-xs font-medium text-blue-700"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {language === "VI"
            ? "Đang chuyển giọng nói thành văn bản bằng Gemini Transcribe..."
            : "Transcribing your voice recording with Gemini Transcribe..."}
        </p>
      ) : null}

      {canRetry ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900"
        >
          <span>
            {language === "VI"
              ? "Bản ghi âm vẫn được giữ — bấm Thử lại để không phải nói lại."
              : "Your audio recording was kept — click Retry to transcribe again."}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onDiscardRetry}
              className="h-6 px-2 text-xs text-amber-800"
            >
              {language === "VI" ? "Hủy bản ghi" : "Discard"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetry}
              className="h-6 border-amber-300 bg-white px-2 text-xs text-amber-900"
            >
              <RotateCcw className="h-3 w-3" />
              {language === "VI" ? "Thử lại" : "Retry"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
});
