import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createKeyedDebouncedScheduler,
  type SaveStatus
} from "./use-keyed-debounced-save";

describe("createKeyedDebouncedScheduler", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps EN and VI timers independent so switching tabs within delayMs persists both", async () => {
    vi.useFakeTimers();
    const statuses: Record<string, SaveStatus[]> = { EN: [], VI: [] };
    const onSave = vi.fn(async () => true);

    const scheduler = createKeyedDebouncedScheduler<"EN" | "VI", string>({
      delayMs: 1200,
      onSave,
      onStatusChange: (key, status) => statuses[key]?.push(status)
    });

    scheduler.schedule("EN", "English edit");
    vi.advanceTimersByTime(500);
    scheduler.schedule("VI", "Vietnamese edit");

    vi.advanceTimersByTime(700);
    await vi.runAllTicks();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith("EN", "English edit");

    vi.advanceTimersByTime(500);
    await vi.runAllTicks();
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave).toHaveBeenNthCalledWith(2, "VI", "Vietnamese edit");
    expect(statuses.EN).toEqual(["saving", "saved"]);
    expect(statuses.VI).toEqual(["saving", "saved"]);
  });

  it("debounces rapid edits on the same key to only the latest payload", async () => {
    vi.useFakeTimers();
    const onSave = vi.fn(async () => true);

    const scheduler = createKeyedDebouncedScheduler<"EN" | "VI", string>({
      delayMs: 1000,
      onSave,
      onStatusChange: () => {}
    });

    scheduler.schedule("EN", "v1");
    vi.advanceTimersByTime(400);
    scheduler.schedule("EN", "v2");
    vi.advanceTimersByTime(999);
    expect(onSave).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    await vi.runAllTicks();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith("EN", "v2");
  });

  it("cancels pending or stale in-flight save for one key without affecting other keys", async () => {
    vi.useFakeTimers();
    let resolveEn!: (ok: boolean) => void;
    const onSave = vi.fn(
      (key: "EN" | "VI") =>
        new Promise<boolean>((resolve) => {
          if (key === "EN") {
            resolveEn = resolve;
          } else {
            resolve(true);
          }
        })
    );
    const statuses: Record<"EN" | "VI", SaveStatus> = { EN: "idle", VI: "idle" };

    const scheduler = createKeyedDebouncedScheduler<"EN" | "VI", string>({
      delayMs: 1000,
      onSave,
      onStatusChange: (key, status) => {
        statuses[key] = status;
      }
    });

    scheduler.schedule("EN", "en draft");
    scheduler.schedule("VI", "vi draft");
    vi.advanceTimersByTime(1000);
    await vi.runAllTicks();

    scheduler.cancel("EN", "idle");
    expect(statuses.EN).toBe("idle");
    expect(statuses.VI).toBe("saved");

    resolveEn(false);
    await vi.runAllTicks();
    expect(statuses.EN).toBe("idle");
  });

  it("clears all timers and prevents post-dispose callbacks on unmount", async () => {
    vi.useFakeTimers();
    const onSave = vi.fn(async () => true);
    const onStatusChange = vi.fn();

    const scheduler = createKeyedDebouncedScheduler<"EN" | "VI", string>({
      delayMs: 1000,
      onSave,
      onStatusChange
    });

    scheduler.schedule("EN", "pending");
    scheduler.dispose();
    vi.advanceTimersByTime(2000);
    await vi.runAllTicks();

    expect(onSave).not.toHaveBeenCalled();
    expect(onStatusChange).toHaveBeenCalledTimes(1);
  });

  it("sets status to error when onSave returns false or rejects", async () => {
    vi.useFakeTimers();
    const statuses: Record<"EN" | "VI", SaveStatus[]> = { EN: [], VI: [] };
    const onSave = vi.fn(async (key: "EN" | "VI") => {
      if (key === "EN") return false;
      throw new Error("Network failure");
    });

    const scheduler = createKeyedDebouncedScheduler<"EN" | "VI", string>({
      delayMs: 500,
      onSave,
      onStatusChange: (key, status) => statuses[key].push(status)
    });

    scheduler.schedule("EN", "fail-false");
    scheduler.schedule("VI", "fail-reject");
    vi.advanceTimersByTime(500);
    await vi.runAllTicks();

    expect(statuses.EN).toEqual(["saving", "error"]);
    expect(statuses.VI).toEqual(["saving", "error"]);
  });

  it("prevents onSave when cancelled before delayMs elapses", async () => {
    vi.useFakeTimers();
    const onSave = vi.fn(async () => true);
    const statuses: SaveStatus[] = [];

    const scheduler = createKeyedDebouncedScheduler<"EN" | "VI", string>({
      delayMs: 1000,
      onSave,
      onStatusChange: (_key, status) => statuses.push(status)
    });

    scheduler.schedule("EN", "draft");
    vi.advanceTimersByTime(600);
    scheduler.cancel("EN", "idle");
    vi.advanceTimersByTime(1000);
    await vi.runAllTicks();

    expect(onSave).not.toHaveBeenCalled();
    expect(statuses).toEqual(["saving", "idle"]);
  });

  it("ignores stale in-flight settlement after a newer schedule or dispose", async () => {
    vi.useFakeTimers();
    const resolvers: Array<(ok: boolean) => void> = [];
    let rejectFirst!: (err: Error) => void;
    let callCount = 0;

    const onSave = vi.fn(
      () =>
        new Promise<boolean>((resolve, reject) => {
          callCount += 1;
          if (callCount === 1) {
            rejectFirst = reject;
          } else {
            resolvers.push(resolve);
          }
        })
    );
    const statuses: SaveStatus[] = [];
    const onStatusChange = vi.fn((_key: "EN" | "VI", status: SaveStatus) => {
      statuses.push(status);
    });

    const scheduler = createKeyedDebouncedScheduler<"EN" | "VI", string>({
      delayMs: 500,
      onSave,
      onStatusChange
    });

    scheduler.schedule("EN", "first");
    vi.advanceTimersByTime(500);
    expect(onSave).toHaveBeenCalledTimes(1);

    // Re-schedule while first request is still in flight
    scheduler.schedule("EN", "second");
    rejectFirst(new Error("stale failure"));
    await vi.runAllTicks();
    expect(statuses[statuses.length - 1]).toBe("saving");

    // Second request starts and is in flight when dispose() runs
    vi.advanceTimersByTime(500);
    expect(onSave).toHaveBeenCalledTimes(2);
    const countBeforeDispose = onStatusChange.mock.calls.length;
    scheduler.dispose();

    resolvers[0]?.(true);
    await vi.runAllTicks();
    expect(onStatusChange).toHaveBeenCalledTimes(countBeforeDispose);
  });
});
