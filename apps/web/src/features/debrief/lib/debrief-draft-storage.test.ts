import { beforeEach, describe, expect, it } from "vitest";
import {
  clearDebriefDraft,
  getDebriefDraftKey,
  loadDebriefDraft,
  saveDebriefDraft,
  type DebriefDraft,
} from "./debrief-draft-storage";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("debrief-draft-storage", () => {
  let storage: Storage;

  beforeEach(() => {
    storage = createMemoryStorage();
  });

  it("uses the canonical key format scoped by jobApplicationId", () => {
    expect(getDebriefDraftKey("app_123")).toBe("career-os:debrief-draft:app_123");
  });

  it("saves, loads, and clears a valid debrief draft", () => {
    const draft: DebriefDraft = {
      roundType: "SPECIALIST_TECHNICAL",
      language: "VI",
      interviewDate: "2026-12-20",
      items: [
        {
          id: "row_1",
          question: "How did you optimize rendering?",
          candidateAnswer: "Virtualized 7000 nodes.",
          interviewerReaction: "Nodded positively",
        },
      ],
      updatedAt: "2026-12-22T07:00:00.000Z",
    };

    saveDebriefDraft("app_1", draft, storage);
    expect(loadDebriefDraft("app_1", storage)).toEqual(draft);

    clearDebriefDraft("app_1", storage);
    expect(loadDebriefDraft("app_1", storage)).toBeNull();
  });

  it("returns null gracefully for corrupted JSON or invalid shapes", () => {
    storage.setItem(getDebriefDraftKey("app_bad"), "{not-valid-json");
    expect(loadDebriefDraft("app_bad", storage)).toBeNull();

    storage.setItem(
      getDebriefDraftKey("app_wrong_shape"),
      JSON.stringify({ roundType: "INVALID", items: [] }),
    );
    expect(loadDebriefDraft("app_wrong_shape", storage)).toBeNull();
  });

  it("does not throw when storage quota or access fails", () => {
    const throwingStorage: Storage = {
      ...createMemoryStorage(),
      getItem() {
        throw new Error("SecurityError");
      },
      setItem() {
        throw new Error("QuotaExceededError");
      },
      removeItem() {
        throw new Error("SecurityError");
      },
    };

    expect(loadDebriefDraft("app_1", throwingStorage)).toBeNull();
    expect(() =>
      saveDebriefDraft(
        "app_1",
        {
          roundType: "HR_SCREENING",
          language: "EN",
          interviewDate: "",
          items: [{ id: "1", question: "Q", candidateAnswer: "A", interviewerReaction: "" }],
          updatedAt: "2026-12-22T07:00:00.000Z",
        },
        throwingStorage,
      ),
    ).not.toThrow();
    expect(() => clearDebriefDraft("app_1", throwingStorage)).not.toThrow();
  });
});
