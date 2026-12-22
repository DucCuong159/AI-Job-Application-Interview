import { describe, expect, it, vi } from "vitest";
import {
  createVoiceInputController,
  type VoiceInputSnapshot,
} from "@/features/interview/hooks/use-voice-input";
import {
  createDebriefVoiceController,
  uploadDebriefAudioForTranscription,
  type DebriefVoiceTarget,
} from "./use-debrief-voice";

function createFakeVoiceController() {
  let emitState: (next: VoiceInputSnapshot) => void = () => undefined;
  let emitTranscript: (text: string) => void = () => undefined;

  const mock = {
    toggle: vi.fn(),
    stop: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
    discardRetry: vi.fn(),
    dispose: vi.fn(),
  };

  const factory = vi.fn((params: {
    onStateChange: (next: VoiceInputSnapshot) => void;
    onTranscriptChange: (text: string) => void;
  }) => {
    emitState = params.onStateChange;
    emitTranscript = params.onTranscriptChange;
    return mock;
  });

  return {
    mock,
    factory,
    emitState: (next: VoiceInputSnapshot) => emitState(next),
    emitTranscript: (text: string) => emitTranscript(text),
  };
}

const TARGET_A: DebriefVoiceTarget = { itemId: "item_1", field: "question" };
const TARGET_B: DebriefVoiceTarget = { itemId: "item_1", field: "candidateAnswer" };

describe("uploadDebriefAudioForTranscription", () => {
  it("posts FormData with file and language to /api/debriefs/transcribe", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ transcript: "Xin chao", provider: "mock" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const blob = new Blob(["audio-bytes"], { type: "audio/webm" });
    const transcript = await uploadDebriefAudioForTranscription(
      "VI",
      blob,
      undefined,
      fetchFn,
    );

    expect(transcript).toBe("Xin chao");
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe("/api/debriefs/transcribe");
    expect(init?.method).toBe("POST");
    const body = init?.body as FormData;
    expect(body.get("language")).toBe("VI");
    expect(body.get("file")).toBeInstanceOf(Blob);
  });

  it("maps 413 responses to a clear size-limit error message", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(null, { status: 413 }));
    const blob = new Blob(["huge"], { type: "audio/webm" });

    await expect(
      uploadDebriefAudioForTranscription("EN", blob, undefined, fetchFn),
    ).rejects.toThrow("Audio recording is too large");
  });
});

describe("createDebriefVoiceController target switching", () => {
  it("blocks switching from target A to target B while recording and writes transcript to target A", () => {
    const fake = createFakeVoiceController();
    const onActiveTargetChange = vi.fn();
    const onTranscript = vi.fn();

    const controller = createDebriefVoiceController({
      language: "VI",
      onActiveTargetChange,
      onStateChange: vi.fn(),
      onTranscript,
      createController: fake.factory,
    });

    controller.toggleForTarget(TARGET_A, "Existing Q");
    fake.emitState({
      status: "recording",
      isListening: true,
      isTranscribing: false,
      elapsedMs: 1200,
      canRetry: false,
      error: null,
    });

    // Attempt to switch to Target B mid-recording.
    controller.toggleForTarget(TARGET_B, "Existing A");

    expect(fake.mock.cancel).not.toHaveBeenCalled();
    expect(fake.mock.toggle).toHaveBeenCalledTimes(1);
    expect(controller.getActiveTarget()).toEqual(TARGET_A);

    fake.emitTranscript("Existing Q dictated text");
    expect(onTranscript).toHaveBeenCalledWith(TARGET_A, "Existing Q dictated text");
    expect(onTranscript).not.toHaveBeenCalledWith(TARGET_B, expect.anything());
  });

  it("blocks switching from target A to target B while transcribing", () => {
    const fake = createFakeVoiceController();
    const controller = createDebriefVoiceController({
      language: "EN",
      onActiveTargetChange: vi.fn(),
      onStateChange: vi.fn(),
      onTranscript: vi.fn(),
      createController: fake.factory,
    });

    controller.toggleForTarget(TARGET_A, "");
    fake.emitState({
      status: "transcribing",
      isListening: false,
      isTranscribing: true,
      elapsedMs: 3000,
      canRetry: false,
      error: null,
    });

    controller.toggleForTarget(TARGET_B, "");
    expect(fake.mock.toggle).toHaveBeenCalledTimes(1);
    expect(controller.getActiveTarget()).toEqual(TARGET_A);
  });

  it("preserves activeTarget on empty-speech error (idle + error) and discards retry when switching afterwards", () => {
    const fake = createFakeVoiceController();
    const onActiveTargetChange = vi.fn();

    const controller = createDebriefVoiceController({
      language: "VI",
      onActiveTargetChange,
      onStateChange: vi.fn(),
      onTranscript: vi.fn(),
      createController: fake.factory,
    });

    controller.toggleForTarget(TARGET_A, "");
    fake.emitState({
      status: "idle",
      isListening: false,
      isTranscribing: false,
      elapsedMs: 800,
      canRetry: false,
      error: "No speech detected in recording.",
    });

    expect(controller.getActiveTarget()).toEqual(TARGET_A);

    // Switching to Target B once idle clears previous target error state cleanly.
    controller.toggleForTarget(TARGET_B, "Draft answer");
    expect(fake.mock.discardRetry).toHaveBeenCalledTimes(1);
    expect(controller.getActiveTarget()).toEqual(TARGET_B);
    expect(fake.mock.toggle).toHaveBeenLastCalledWith("Draft answer");
  });

  it("locks voice target while microphone permission prompt is pending and unlocks on error", () => {
    const fake = createFakeVoiceController();
    const onStartingChange = vi.fn();

    const controller = createDebriefVoiceController({
      language: "VI",
      onActiveTargetChange: vi.fn(),
      onStartingChange,
      onStateChange: vi.fn(),
      onTranscript: vi.fn(),
      createController: fake.factory,
    });

    // Click Target A -> getUserMedia() prompt still pending, controller status is still "idle".
    controller.toggleForTarget(TARGET_A, "");
    expect(controller.isStarting()).toBe(true);
    expect(onStartingChange).toHaveBeenLastCalledWith(true);

    // Duplicate click on Target A and switch click to Target B must both be ignored.
    controller.toggleForTarget(TARGET_A, "");
    controller.toggleForTarget(TARGET_B, "Other text");
    expect(fake.mock.toggle).toHaveBeenCalledTimes(1);
    expect(controller.getActiveTarget()).toEqual(TARGET_A);

    // Permission denied settles controller back to idle with error -> lock releases cleanly.
    fake.emitState({
      status: "idle",
      isListening: false,
      isTranscribing: false,
      elapsedMs: 0,
      canRetry: false,
      error: "Microphone permission denied.",
    });
    expect(controller.isStarting()).toBe(false);
    expect(onStartingChange).toHaveBeenLastCalledWith(false);

    controller.toggleForTarget(TARGET_B, "Other text");
    expect(fake.mock.toggle).toHaveBeenCalledTimes(2);
    expect(controller.getActiveTarget()).toEqual(TARGET_B);
  });

  it("invalidates pending getUserMedia startup when cancelled before permission resolves", async () => {
    let resolveMedia!: (stream: MediaStream) => void;
    const stopTrack = vi.fn();
    const pendingStream = {
      getTracks: () => [{ stop: stopTrack }],
    } as unknown as MediaStream;

    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((resolve) => {
          resolveMedia = resolve;
        }),
    );
    const createMediaRecorder = vi.fn();
    const onStateChange = vi.fn();

    const controller = createDebriefVoiceController({
      language: "VI",
      onActiveTargetChange: vi.fn(),
      onStateChange,
      onTranscript: vi.fn(),
      createController: (params) =>
        createVoiceInputController({
          ...params,
          isSupported: () => true,
          getUserMedia,
          createMediaRecorder,
          createAudioContext: () => null,
        }),
    });

    controller.toggleForTarget(TARGET_A, "");
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    // User cancels (e.g., clears draft or deletes question) while permission prompt is still open.
    controller.cancel();
    expect(controller.isStarting()).toBe(false);
    expect(controller.getActiveTarget()).toBeNull();

    // Browser later grants permission -> stream tracks must be stopped immediately and recorder never starts.
    resolveMedia(pendingStream);
    await Promise.resolve();
    await Promise.resolve();

    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(createMediaRecorder).not.toHaveBeenCalled();
  });
});
