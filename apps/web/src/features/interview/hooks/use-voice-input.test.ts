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

  it("accumulates final and interim transcripts, commits cleanly to textarea, and aborts on dispose", () => {
    const instances: SpeechRecognitionLike[] = [];
    const abortSpy = vi.fn();
    const startSpy = vi.fn();

    class FakeSpeechRecognition implements SpeechRecognitionLike {
      lang = "";
      interimResults = false;
      continuous = false;
      onresult: SpeechRecognitionLike["onresult"] = null;
      onerror: SpeechRecognitionLike["onerror"] = null;
      onend: SpeechRecognitionLike["onend"] = null;
      start = startSpy;
      stop = vi.fn();
      abort = abortSpy;
      constructor() {
        instances.push(this);
      }
    }

    const snapshots: VoiceInputSnapshot[] = [];
    const controller = createVoiceInputController({
      getRecognitionConstructor: () => FakeSpeechRecognition,
      onChange: (snap) => snapshots.push(snap)
    });

    controller.start("VI");
    const firstInstance = instances[0];
    expect(firstInstance).toBeDefined();
    expect(startSpy).toHaveBeenCalledTimes(1);
    expect(firstInstance?.lang).toBe("vi-VN");

    firstInstance?.onresult?.({
      resultIndex: 0,
      results: [
        { isFinal: true, 0: { transcript: "Em tối ưu" } },
        { isFinal: false, 0: { transcript: "tree 7000 nodes" } }
      ]
    });

    const latest = snapshots[snapshots.length - 1];
    expect(latest?.isListening).toBe(true);
    expect(latest?.draftTranscript).toBe("Em tối ưu tree 7000 nodes");

    const committed = controller.commit();
    expect(committed).toBe("Em tối ưu tree 7000 nodes");
    expect(abortSpy).toHaveBeenCalledTimes(1);
    expect(firstInstance?.onresult).toBeNull();
    expect(firstInstance?.onerror).toBeNull();
    expect(firstInstance?.onend).toBeNull();

    expect(snapshots[snapshots.length - 1]).toEqual({
      isListening: false,
      draftTranscript: "",
      error: null
    });

    controller.start("EN");
    const secondInstance = instances[1];
    expect(secondInstance?.lang).toBe("en-US");
    controller.dispose();
    expect(abortSpy).toHaveBeenCalledTimes(2);
    expect(secondInstance?.onresult).toBeNull();
  });

  it("reports unsupported browser gracefully without throwing", () => {
    const snapshots: VoiceInputSnapshot[] = [];
    const controller = createVoiceInputController({
      getRecognitionConstructor: () => null,
      onChange: (snap) => snapshots.push(snap)
    });

    controller.start("EN");
    expect(snapshots[snapshots.length - 1]?.error).toContain("not supported");
    expect(snapshots[snapshots.length - 1]?.isListening).toBe(false);
  });

  it("handles permission errors, no-speech, aborted errors, stop, and cancel cleanly", () => {
    const instances: SpeechRecognitionLike[] = [];
    const stopSpy = vi.fn();
    const abortSpy = vi.fn();

    class FakeSpeechRecognition implements SpeechRecognitionLike {
      lang = "";
      interimResults = false;
      continuous = false;
      onresult: SpeechRecognitionLike["onresult"] = null;
      onerror: SpeechRecognitionLike["onerror"] = null;
      onend: SpeechRecognitionLike["onend"] = null;
      start = vi.fn();
      stop = stopSpy;
      abort = abortSpy;
      constructor() {
        instances.push(this);
      }
    }

    const snapshots: VoiceInputSnapshot[] = [];
    const controller = createVoiceInputController({
      getRecognitionConstructor: () => FakeSpeechRecognition,
      onChange: (snap) => snapshots.push(snap)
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

    controller.start("EN");
    instances[2]?.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript: "Draft words" } }]
    });
    controller.stop();
    expect(stopSpy).toHaveBeenCalledTimes(1);
    instances[2]?.onend?.();
    expect(snapshots[snapshots.length - 1]?.isListening).toBe(false);

    controller.cancel();
    expect(snapshots[snapshots.length - 1]).toEqual({
      isListening: false,
      draftTranscript: "",
      error: null
    });
  });
});
