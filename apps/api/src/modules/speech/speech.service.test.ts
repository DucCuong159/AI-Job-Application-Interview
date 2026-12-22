import { describe, expect, it, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import {
  AUDIO_TRANSCRIPTION_MODEL,
  createSpeechService,
  normalizeAndValidateAudioMime,
  SpeechServiceError,
} from "./speech.service";

describe("SpeechService", () => {
  it("normalizes valid audio MIME types and rejects unsupported MIME types", () => {
    expect(normalizeAndValidateAudioMime("audio/webm;codecs=opus")).toEqual({
      allowedMime: "audio/webm",
      geminiMime: "audio/webm",
    });
    expect(normalizeAndValidateAudioMime("audio/mp4; codecs=mp4a.40.2")).toEqual({
      allowedMime: "audio/mp4",
      geminiMime: "audio/m4a",
    });
    expect(normalizeAndValidateAudioMime("audio/x-m4a")).toEqual({
      allowedMime: "audio/x-m4a",
      geminiMime: "audio/m4a",
    });
    expect(() => normalizeAndValidateAudioMime("image/png")).toThrow(SpeechServiceError);
  });

  it("transcribes audio deterministically in mock mode for VI and EN", async () => {
    const service = createSpeechService({
      AI_PROVIDER_MODE: "mock",
      GEMINI_API_KEY: "",
      AI_REQUEST_TIMEOUT_MS: 30_000,
    });

    const viResult = await service.transcribeAudio({
      buffer: Buffer.from("audio-bytes"),
      mimeType: "audio/webm",
      language: "VI",
      jobTitle: "Frontend Engineer",
      companyName: "Viettel IDC",
    });
    expect(viResult.provider).toBe("mock");
    expect(viResult.transcript).toContain("Frontend Engineer");

    const enResult = await service.transcribeAudio({
      buffer: Buffer.from("audio-bytes"),
      mimeType: "audio/webm",
      language: "EN",
    });
    expect(enResult.provider).toBe("mock");
    expect(enResult.transcript.length).toBeGreaterThan(10);
  });

  it("rejects empty audio buffers with AUDIO_FILE_REQUIRED (400)", async () => {
    const service = createSpeechService({
      AI_PROVIDER_MODE: "mock",
      GEMINI_API_KEY: "",
      AI_REQUEST_TIMEOUT_MS: 30_000,
    });

    await expect(
      service.transcribeAudio({
        buffer: Buffer.alloc(0),
        mimeType: "audio/webm",
        language: "EN",
      }),
    ).rejects.toMatchObject({
      code: "AUDIO_FILE_REQUIRED",
      statusCode: 400,
    });
  });

  it("uses gemini-transcribe-1 with transcription_config, custom_vocabulary, and fallback key on 429", async () => {
    const primaryCreate = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error("429 quota exceeded"), { status: 429 }));
    const fallbackCreate = vi.fn().mockResolvedValue({
      output_text: "  Em dùng NestJS\u0000 và BullMQ.  ",
    });

    const service = createSpeechService(
      {
        AI_PROVIDER_MODE: "gemini",
        GEMINI_API_KEY: "primary-key",
        GEMINI_FALLBACK_API_KEY: "fallback-key",
        AI_REQUEST_TIMEOUT_MS: 30_000,
      },
      { interactions: { create: primaryCreate } } as unknown as GoogleGenAI,
      { interactions: { create: fallbackCreate } } as unknown as GoogleGenAI,
    );

    const result = await service.transcribeAudio({
      buffer: Buffer.from("webm-bytes"),
      mimeType: "audio/mp4;codecs=mp4a.40.2",
      language: "VI",
      jobTitle: "Backend Engineer",
      companyName: "Acme Corp",
      jdText: "NestJS PostgreSQL Redis BullMQ",
    });

    expect(result).toEqual({
      transcript: "Em dùng NestJS và BullMQ.",
      provider: "gemini",
    });
    expect(primaryCreate).toHaveBeenCalledTimes(1);
    expect(fallbackCreate).toHaveBeenCalledTimes(1);

    const payload = fallbackCreate.mock.calls[0]?.[0] as {
      model: string;
      store: boolean;
      input: Array<{ type: string; mime_type: string; data: string }>;
      generation_config: {
        transcription_config: {
          language_codes: string[];
          mode: string;
          custom_vocabulary?: string[];
        };
      };
    };
    expect(payload.model).toBe(AUDIO_TRANSCRIPTION_MODEL);
    expect(payload.store).toBe(false);
    expect(payload.input[0]?.mime_type).toBe("audio/m4a");
    expect(payload.generation_config.transcription_config.language_codes).toEqual([
      "vi-VN",
      "en-US",
    ]);
    expect(payload.generation_config.transcription_config.custom_vocabulary).toEqual(
      expect.arrayContaining(["NestJS", "PostgreSQL", "BullMQ"]),
    );
  });
});
