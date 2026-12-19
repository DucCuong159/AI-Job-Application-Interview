"use client";

import * as React from "react";
import { INTERVIEW_AUDIO_MAX_DURATION_MS, type InterviewLanguage } from "@career-os/shared";
import type { AudioAnalyserLike } from "../hooks/use-voice-input";

interface VoiceWaveformBarProps {
  analyserNode: AudioAnalyserLike | null;
  elapsedMs: number;
  language: InterviewLanguage;
}

const CANVAS_CSS_HEIGHT = 28;
const BAR_WIDTH = 2;
const BAR_GAP = 4;
const BAR_STRIDE = BAR_WIDTH + BAR_GAP;
const MIN_BAR_HEIGHT = 3;
const SILENCE_THRESHOLD = 6;
const SILENCE_WARN_AFTER_MS = 3000;
const BAR_LERP_FACTOR = 0.32;

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const VoiceWaveformBar = React.memo(function VoiceWaveformBar({
  analyserNode,
  elapsedMs,
  language
}: VoiceWaveformBarProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [canvasWidth, setCanvasWidth] = React.useState(260);
  const [isLowVolume, setIsLowVolume] = React.useState(false);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateWidth = () => {
      const nextWidth = Math.max(96, Math.floor(container.clientWidth));
      setCanvasWidth((prev) => (prev === nextWidth ? prev : nextWidth));
    };

    updateWidth();

    if (typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvasWidth * dpr);
    canvas.height = Math.round(CANVAS_CSS_HEIGHT * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const barCount = Math.max(16, Math.floor((canvasWidth + BAR_GAP) / BAR_STRIDE));
    const totalBarsWidth = barCount * BAR_WIDTH + (barCount - 1) * BAR_GAP;
    const startX = Math.max(0, (canvasWidth - totalBarsWidth) / 2);
    const halfCount = Math.max(1, (barCount - 1) / 2);

    const dataArray = analyserNode
      ? new Uint8Array(new ArrayBuffer(analyserNode.frequencyBinCount))
      : null;
    const smoothedBars = new Float32Array(barCount).fill(MIN_BAR_HEIGHT);

    let rafId = 0;
    let silentSinceMs: number | null = null;
    let lastLowVolumeFlag = false;

    const draw = () => {
      ctx.clearRect(0, 0, canvasWidth, CANVAS_CSS_HEIGHT);

      let avgLevel = 0;

      if (analyserNode && dataArray) {
        analyserNode.getByteFrequencyData(dataArray);
        const usableBins = Math.max(1, Math.floor(dataArray.length * 0.65));

        for (let i = 0; i < barCount; i += 1) {
          const distFromCenter = Math.abs(i - halfCount) / halfCount;
          const binIndex = Math.min(
            usableBins - 1,
            Math.floor(distFromCenter * (usableBins - 1))
          );
          const sample = dataArray[binIndex] ?? 0;
          avgLevel += sample;

          const envelope = 0.25 + 0.75 * Math.cos(distFromCenter * Math.PI * 0.48);
          const normalized = Math.min(1, sample / 195);
          const targetHeight = Math.max(
            MIN_BAR_HEIGHT,
            normalized * envelope * (CANVAS_CSS_HEIGHT - 2)
          );
          const prevHeight = smoothedBars[i] ?? MIN_BAR_HEIGHT;
          const nextHeight = prevHeight + (targetHeight - prevHeight) * BAR_LERP_FACTOR;
          smoothedBars[i] = nextHeight;

          const x = startX + i * BAR_STRIDE;
          const y = (CANVAS_CSS_HEIGHT - nextHeight) / 2;

          ctx.fillStyle = nextHeight > 5.5 ? "#0f172a" : "#94a3b8";
          ctx.beginPath();
          ctx.roundRect(x, y, BAR_WIDTH, nextHeight, 1);
          ctx.fill();
        }

        avgLevel /= barCount;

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
        for (let i = 0; i < barCount; i += 1) {
          const x = startX + i * BAR_STRIDE;
          const y = (CANVAS_CSS_HEIGHT - MIN_BAR_HEIGHT) / 2;
          ctx.fillStyle = "#94a3b8";
          ctx.beginPath();
          ctx.roundRect(x, y, BAR_WIDTH, MIN_BAR_HEIGHT, 1);
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [analyserNode, canvasWidth]);

  const maxLabel = formatDuration(INTERVIEW_AUDIO_MAX_DURATION_MS);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[38px] min-w-0 flex-1 items-center gap-2.5 px-2"
    >
      <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-red-500" />

      <div ref={containerRef} className="flex h-[28px] min-w-0 flex-1 items-center overflow-hidden">
        <canvas
          ref={canvasRef}
          width={canvasWidth}
          height={CANVAS_CSS_HEIGHT}
          aria-label="Live microphone waveform"
          className="block h-[28px] w-full"
        />
      </div>

      {isLowVolume ? (
        <span className="hidden shrink-0 text-[11px] font-medium text-amber-700 md:inline">
          {language === "VI" ? "Kiểm tra micro" : "Low mic"}
        </span>
      ) : null}

      <span className="shrink-0 font-mono text-xs font-medium tabular-nums text-slate-600">
        {formatDuration(elapsedMs)} / {maxLabel}
      </span>
    </div>
  );
});
