"use client";

import * as React from "react";
import { INTERVIEW_AUDIO_MAX_DURATION_MS, type InterviewLanguage } from "@career-os/shared";
import { Square, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AudioAnalyserLike } from "../hooks/use-voice-input";

interface VoiceWaveformBarProps {
  analyserNode: AudioAnalyserLike | null;
  elapsedMs: number;
  language: InterviewLanguage;
  onStop: () => void;
  onCancel: () => void;
}

const BAR_COUNT = 22;
const CANVAS_CSS_WIDTH = 148;
const CANVAS_CSS_HEIGHT = 26;
const SILENCE_THRESHOLD = 6;
const SILENCE_WARN_AFTER_MS = 3000;
const BAR_LERP_FACTOR = 0.35;

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const VoiceWaveformBar = React.memo(function VoiceWaveformBar({
  analyserNode,
  elapsedMs,
  language,
  onStop,
  onCancel
}: VoiceWaveformBarProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [isLowVolume, setIsLowVolume] = React.useState(false);

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(CANVAS_CSS_WIDTH * dpr);
    canvas.height = Math.round(CANVAS_CSS_HEIGHT * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const dataArray = analyserNode
      ? new Uint8Array(new ArrayBuffer(analyserNode.frequencyBinCount))
      : null;
    const smoothedBars = new Float32Array(BAR_COUNT).fill(4);

    let rafId = 0;
    let silentSinceMs: number | null = null;
    let lastLowVolumeFlag = false;

    const draw = () => {
      ctx.clearRect(0, 0, CANVAS_CSS_WIDTH, CANVAS_CSS_HEIGHT);

      const gap = 3;
      const barWidth = Math.max(2, (CANVAS_CSS_WIDTH - gap * (BAR_COUNT - 1)) / BAR_COUNT);
      let avgLevel = 0;

      if (analyserNode && dataArray) {
        analyserNode.getByteFrequencyData(dataArray);
        const step = Math.max(1, Math.floor(dataArray.length / BAR_COUNT));

        for (let i = 0; i < BAR_COUNT; i += 1) {
          const sample = dataArray[Math.min(i * step, dataArray.length - 1)] ?? 0;
          avgLevel += sample;
          const normalized = Math.min(1, sample / 210);
          const targetHeight = Math.max(4, normalized * (CANVAS_CSS_HEIGHT - 4));
          const prevHeight = smoothedBars[i] ?? 4;
          const nextHeight = prevHeight + (targetHeight - prevHeight) * BAR_LERP_FACTOR;
          smoothedBars[i] = nextHeight;

          const x = i * (barWidth + gap);
          const y = (CANVAS_CSS_HEIGHT - nextHeight) / 2;

          ctx.fillStyle = normalized > 0.12 ? "#2563eb" : "#93c5fd";
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, nextHeight, 2);
          ctx.fill();
        }
        avgLevel /= BAR_COUNT;

        const now = performance.now();
        if (avgLevel < SILENCE_THRESHOLD) {
          if (silentSinceMs === null) {
            silentSinceMs = now;
          } else if (now - silentSinceMs >= SILENCE_WARN_AFTER_MS && !lastLowVolumeFlag) {
            lastLowVolumeFlag = true;
            setIsLowVolume(true);
          }
        } else {
          silentSinceMs = null;
          if (lastLowVolumeFlag) {
            lastLowVolumeFlag = false;
            setIsLowVolume(false);
          }
        }
      } else {
        for (let i = 0; i < BAR_COUNT; i += 1) {
          const x = i * (barWidth + gap);
          const barHeight = 6;
          const y = (CANVAS_CSS_HEIGHT - barHeight) / 2;
          ctx.fillStyle = "#93c5fd";
          ctx.beginPath();
          ctx.roundRect(x, y, barWidth, barHeight, 2);
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [analyserNode]);

  const maxLabel = formatDuration(INTERVIEW_AUDIO_MAX_DURATION_MS);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-500" />
        <canvas
          ref={canvasRef}
          width={CANVAS_CSS_WIDTH}
          height={CANVAS_CSS_HEIGHT}
          aria-label="Live microphone waveform"
          className="h-[26px] w-[148px] shrink-0"
        />
        <span className="font-mono text-xs font-medium tabular-nums text-blue-900">
          {formatDuration(elapsedMs)} / {maxLabel}
        </span>
        {isLowVolume ? (
          <span className="truncate text-xs text-amber-700">
            {language === "VI"
              ? "Chưa nghe rõ tiếng — kiểm tra micro"
              : "Low audio level — check your microphone"}
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onCancel}
          title={language === "VI" ? "Hủy ghi âm (Esc)" : "Cancel recording (Esc)"}
          className="h-7 px-2 text-xs text-slate-600 hover:text-slate-900"
        >
          <X className="h-3.5 w-3.5" />
          {language === "VI" ? "Hủy" : "Cancel"}
        </Button>
        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={onStop}
          className="h-7 px-2.5 text-xs"
        >
          <Square className="h-3 w-3 fill-current" />
          {language === "VI" ? "Dừng & Chuyển chữ" : "Stop & Transcribe"}
        </Button>
      </div>
    </div>
  );
});
