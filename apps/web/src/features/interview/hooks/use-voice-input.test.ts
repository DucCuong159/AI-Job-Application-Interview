import { describe, expect, it, vi } from "vitest";
import {
  createVoiceInputController,
  mapInterviewLanguageToSpeechLocale,
  type SpeechRecognitionLike,
  type VoiceInputSnapshot
} from "./use-voice-input";

describe("use-voice-input controller", () => {
  it("maps VI and EN interview languages to standard speech locales", () => {
    expect(mapInterviewLanguageToSpeechLocale("VI")).toBe("vi-VN");
    expect(mapInterviewLanguageToSpeechLocale("EN")).toBe("en-US");
  });

  it("appends recognized speech directly onto existing input text and aborts on dispose", () => {
    const instances: SpeechRecognitionLike[] = [];
    const abortSpy = vi.fn();
    const startSpy = vi.fn();
    const stopSpy = vi.fn();

    class FakeSpeechRecognition implements SpeechRecognitionLike {
      lang = "";
      interimResults = false;
      continuous = false;
      onresult: SpeechRecognitionLike["onresult"] = null;
      onerror: SpeechRecognitionLike["onerror"] = null;
      onend: SpeechRecognitionLike["onend"] = null;
      start = startSpy;
      stop = stopSpy;
      abort = abortSpy;
      constructor() {
        instances.push(this);
      }
    }

    const snapshots: VoiceInputSnapshot[] = [];
    let currentInput = "Existing note:";
    const controller = createVoiceInputController({
      getRecognitionConstructor: () => FakeSpeechRecognition,
      onStateChange: (snap) => snapshots.push(snap),
      onTranscriptChange: (next) => {
        currentInput = next;
      }
    });

    controller.toggle("VI", currentInput);
    const firstInstance = instances[0];
    expect(startSpy).toHaveBeenCalledTimes(1);
    expect(firstInstance?.lang).toBe("vi-VN");
    expect(snapshots[snapshots.length - 1]?.isListening).toBe(true);

    firstInstance?.onresult?.({
      resultIndex: 0,
      results: [
        { isFinal: true, 0: { transcript: "Em tối ưu" } },
        { isFinal: false, 0: { transcript: "tree 7000 nodes" } }
      ]
    });

    expect(currentInput).toBe("Existing note: Em tối ưu tree 7000 nodes");

    controller.toggle("VI", currentInput);
    expect(stopSpy).toHaveBeenCalledTimes(1);
    expect(snapshots[snapshots.length - 1]?.isListening).toBe(false);
    expect(currentInput).toBe("Existing note: Em tối ưu tree 7000 nodes");

    controller.start("EN", "");
    const secondInstance = instances[1];
    expect(secondInstance?.lang).toBe("en-US");
    controller.dispose();
    expect(abortSpy).toHaveBeenCalledTimes(2);
    expect(secondInstance?.onresult).toBeNull();
    expect(secondInstance?.onerror).toBeNull();
    expect(secondInstance?.onend).toBeNull();
  });

  it("handles unsupported browsers and speech error events safely", () => {
    const snapshots: VoiceInputSnapshot[] = [];
    const unsupported = createVoiceInputController({
      getRecognitionConstructor: () => null,
      onStateChange: (snap) => snapshots.push(snap),
      onTranscriptChange: () => undefined
    });

    unsupported.start("EN");
    expect(snapshots[snapshots.length - 1]?.error).toContain("not supported");
    expect(snapshots[snapshots.length - 1]?.isListening).toBe(false);

    const instances: SpeechRecognitionLike[] = [];
    class FakeSpeechRecognition implements SpeechRecognitionLike {
      lang = "";
      interimResults = false;
      continuous = false;
      onresult: SpeechRecognitionLike["onresult"] = null;
      onerror: SpeechRecognitionLike["onerror"] = null;
      onend: SpeechRecognitionLike["onend"] = null;
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
      constructor() {
        instances.push(this);
      }
    }

    const controller = createVoiceInputController({
      getRecognitionConstructor: () => FakeSpeechRecognition,
      onStateChange: (snap) => snapshots.push(snap),
      onTranscriptChange: () => undefined
    });

    controller.start("EN");
    instances[0]?.onerror?.({ error: "aborted" });
    expect(snapshots[snapshots.length - 1]?.error).toBeNull();

    instances[0]?.onerror?.({ error: "not-allowed" });
    expect(snapshots[snapshots.length - 1]?.error).toContain("permission");
    expect(snapshots[snapshots.length - 1]?.isListening).toBe(false);

    controller.start("VI");
    instances[1]?.onerror?.({ error: "no-speech" });
    expect(snapshots[snapshots.length - 1]?.error).toContain("No speech");
  });
});
