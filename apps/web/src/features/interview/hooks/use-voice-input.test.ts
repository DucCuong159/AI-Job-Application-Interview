import { afterEach, describe, expect, it, vi } from "vitest";
import {
  audioExtensionFromMimeType,
  createVoiceInputController,
  mergeBaseAndTranscript,
  selectSupportedAudioMimeType,
  uploadInterviewAudioForTranscription,
  type AudioAnalyserLike,
  type AudioContextLike,
  type MediaRecorderLike,
  type VoiceInputSnapshot
} from "./use-voice-input";

class FakeMediaRecorder implements MediaRecorderLike {
  state = "inactive";
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((event: { error?: { message?: string } }) => void) | null = null;

  constructor(mimeType: string) {
    this.mimeType = mimeType || "audio/webm";
  }

  start(): void {
    this.state = "recording";
  }

  emitChunk(content: string): void {
    this.ondataavailable?.({ data: new Blob([content], { type: this.mimeType }) });
  }

  stop(): void {
    if (this.state === "inactive") return;
    this.state = "inactive";
    this.onstop?.();
  }
}

function makeFakeStream() {
  const stopTrack = vi.fn();
  const stream = {
    getTracks: () => [{ stop: stopTrack }]
  } as unknown as MediaStream;
  return { stream, stopTrack };
}

function makeFakeAudioContext() {
  const close = vi.fn().mockResolvedValue(undefined);
  const analyser: AudioAnalyserLike = {
    fftSize: 64,
    smoothingTimeConstant: 0.8,
    frequencyBinCount: 32,
    getByteFrequencyData: vi.fn()
  };
  const connect = vi.fn();
  const ctx: AudioContextLike = {
    createMediaStreamSource: () => ({ connect }),
    createAnalyser: () => analyser,
    close
  };
  return { ctx, analyser, close, connect };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("use-voice-input helpers", () => {
  it("selects preferred audio MIME types in priority order", () => {
    expect(selectSupportedAudioMimeType((mime) => mime === "audio/webm;codecs=opus")).toBe(
      "audio/webm;codecs=opus"
    );
    expect(selectSupportedAudioMimeType((mime) => mime === "audio/mp4")).toBe("audio/mp4");
    expect(selectSupportedAudioMimeType(() => false)).toBe("");
  });

  it("maps MIME types to extensions and merges baseText cleanly", () => {
    expect(audioExtensionFromMimeType("audio/webm;codecs=opus")).toBe("webm");
    expect(audioExtensionFromMimeType("audio/mp4")).toBe("m4a");
    expect(mergeBaseAndTranscript("Existing draft.", "Em dùng Next.js 16.")).toBe(
      "Existing draft. Em dùng Next.js 16."
    );
    expect(mergeBaseAndTranscript("", "  Hello world  ")).toBe("Hello world");
  });
});

describe("createVoiceInputController (MediaRecorder + Gemini Audio)", () => {
  it("records audio, exposes analyser, stops tracks, transcribes, and appends to baseText", async () => {
    const { stream, stopTrack } = makeFakeStream();
    const { ctx, analyser, close } = makeFakeAudioContext();
    let recorder: FakeMediaRecorder | null = null;

    const snapshots: VoiceInputSnapshot[] = [];
    const transcripts: string[] = [];
    const analysers: Array<AudioAnalyserLike | null> = [];
    const transcribeAudio = vi.fn().mockResolvedValue("Em tối ưu Redis và BullMQ.");

    const controller = createVoiceInputController({
      sessionId: "sess_1",
      language: "VI",
      isSupported: () => true,
      getUserMedia: vi.fn().mockResolvedValue(stream),
      createAudioContext: () => ctx,
      createMediaRecorder: (_s, mime) => {
        recorder = new FakeMediaRecorder(mime || "audio/webm");
        return recorder;
      },
      transcribeAudio,
      onStateChange: (s) => snapshots.push(s),
      onAnalyserChange: (a) => analysers.push(a),
      onTranscriptChange: (text) => transcripts.push(text)
    });

    await controller.start("Trong dự án trước,");
    expect(snapshots.at(-1)?.status).toBe("recording");
    expect(analysers).toContain(analyser);

    recorder!.emitChunk("fake-opus-bytes");
    controller.stop();

    await vi.waitFor(() => {
      expect(transcripts).toEqual(["Trong dự án trước, Em tối ưu Redis và BullMQ."]);
    });

    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
    expect(analysers.at(-1)).toBeNull();
    expect(snapshots.at(-1)?.status).toBe("idle");
    expect(snapshots.at(-1)?.canRetry).toBe(false);
  });

  it("keeps recorded audio blob on network error and succeeds on retry()", async () => {
    const { stream } = makeFakeStream();
    let recorder: FakeMediaRecorder | null = null;
    const snapshots: VoiceInputSnapshot[] = [];
    const transcripts: string[] = [];

    const transcribeAudio = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network dropped"))
      .mockResolvedValueOnce("Recovered transcript.");

    const controller = createVoiceInputController({
      sessionId: "sess_2",
      language: "EN",
      isSupported: () => true,
      getUserMedia: vi.fn().mockResolvedValue(stream),
      createAudioContext: () => null,
      createMediaRecorder: (_s, mime) => {
        recorder = new FakeMediaRecorder(mime || "audio/webm");
        return recorder;
      },
      transcribeAudio,
      onStateChange: (s) => snapshots.push(s),
      onTranscriptChange: (text) => transcripts.push(text)
    });

    await controller.start("Base");
    recorder!.emitChunk("audio-bytes");
    controller.stop();

    await vi.waitFor(() => {
      expect(snapshots.at(-1)?.status).toBe("error");
      expect(snapshots.at(-1)?.canRetry).toBe(true);
    });

    controller.retry("Base + edited note.");

    await vi.waitFor(() => {
      expect(transcripts).toEqual(["Base + edited note. Recovered transcript."]);
      expect(snapshots.at(-1)?.status).toBe("idle");
      expect(snapshots.at(-1)?.canRetry).toBe(false);
    });
    expect(transcribeAudio).toHaveBeenCalledTimes(2);
  });

  it("auto-stops recording when maxDurationMs is reached and releases tracks on cancel/dispose", async () => {
    vi.useFakeTimers();
    const { stream, stopTrack } = makeFakeStream();
    let recorder: FakeMediaRecorder | null = null;
    const transcribeAudio = vi.fn().mockResolvedValue("Auto stopped answer.");
    const transcripts: string[] = [];

    const controller = createVoiceInputController({
      sessionId: "sess_3",
      language: "EN",
      maxDurationMs: 1000,
      isSupported: () => true,
      getUserMedia: vi.fn().mockResolvedValue(stream),
      createAudioContext: () => null,
      createMediaRecorder: (_s, mime) => {
        recorder = new FakeMediaRecorder(mime || "audio/webm");
        return recorder;
      },
      transcribeAudio,
      onStateChange: () => undefined,
      onTranscriptChange: (text) => transcripts.push(text)
    });

    await controller.start();
    recorder!.emitChunk("audio-bytes");
    await vi.advanceTimersByTimeAsync(1000);

    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(transcribeAudio).toHaveBeenCalledTimes(1);
    expect(transcripts).toEqual(["Auto stopped answer."]);

    controller.dispose();
  });
});

describe("uploadInterviewAudioForTranscription (apiFetch 401 refresh)", () => {
  it("refreshes session on 401 and retries multipart FormData upload cleanly", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Unauthorized" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" }
        })
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            transcript: "Transcript sau khi refresh token.",
            provider: "gemini"
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" }
          }
        )
      );

    vi.stubGlobal("fetch", fetchMock);

    const blob = new Blob(["fake-audio-bytes"], { type: "audio/webm;codecs=opus" });
    const transcript = await uploadInterviewAudioForTranscription("sess_401", blob);

    expect(transcript).toBe("Transcript sau khi refresh token.");
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const [firstUrl, firstInit] = fetchMock.mock.calls[0] ?? [];
    const [refreshUrl, refreshInit] = fetchMock.mock.calls[1] ?? [];
    const [retryUrl, retryInit] = fetchMock.mock.calls[2] ?? [];

    expect(firstUrl).toBe("/api/interviews/sess_401/transcribe");
    expect(firstInit?.method).toBe("POST");
    expect(firstInit?.credentials).toBe("include");
    expect(firstInit?.body).toBeInstanceOf(FormData);

    expect(refreshUrl).toBe("/api/auth/refresh");
    expect(refreshInit?.method).toBe("POST");
    expect(refreshInit?.credentials).toBe("include");

    expect(retryUrl).toBe("/api/interviews/sess_401/transcribe");
    expect(retryInit?.method).toBe("POST");
    expect(retryInit?.credentials).toBe("include");
    expect(retryInit?.body).toBeInstanceOf(FormData);
    const retryFile = (retryInit?.body as FormData).get("file");
    expect(retryFile).toBeInstanceOf(File);
    expect((retryFile as File).name).toBe("answer.webm");
  });

  it("surfaces the 401 error without retrying when session refresh fails", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Session expired" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" }
        })
      )
      .mockResolvedValueOnce(new Response(null, { status: 401 }));

    vi.stubGlobal("fetch", fetchMock);

    const blob = new Blob(["fake-audio-bytes"], { type: "audio/webm" });
    await expect(uploadInterviewAudioForTranscription("sess_expired", blob)).rejects.toThrow(
      "Session expired"
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
