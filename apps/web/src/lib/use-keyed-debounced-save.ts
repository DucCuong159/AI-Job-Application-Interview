"use client";

import * as React from "react";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

export interface KeyedDebouncedSchedulerOptions<K extends string, TPayload> {
  delayMs: number | (() => number);
  onSave: (key: K, payload: TPayload) => Promise<boolean>;
  onStatusChange: (key: K, status: SaveStatus) => void;
}

export interface KeyedDebouncedScheduler<K extends string, TPayload> {
  schedule: (key: K, payload: TPayload) => void;
  cancel: (key: K, nextStatus?: SaveStatus) => void;
  dispose: () => void;
}

/**
 * Pure per-key debounced save coordinator. Keeps timers and monotonic request
 * sequence numbers isolated per key so concurrent keys never cancel each other
 * and stale in-flight responses never overwrite newer edits or resets.
 */
export function createKeyedDebouncedScheduler<K extends string, TPayload>(
  options: KeyedDebouncedSchedulerOptions<K, TPayload>
): KeyedDebouncedScheduler<K, TPayload> {
  const timers = new Map<K, ReturnType<typeof setTimeout>>();
  const seqByKey = new Map<K, number>();
  let disposed = false;

  function bumpSeq(key: K): number {
    const next = (seqByKey.get(key) ?? 0) + 1;
    seqByKey.set(key, next);
    return next;
  }

  function clearTimer(key: K): void {
    const existing = timers.get(key);
    if (existing !== undefined) {
      clearTimeout(existing);
      timers.delete(key);
    }
  }

  return {
    schedule(key: K, payload: TPayload): void {
      if (disposed) return;
      clearTimer(key);
      const seq = bumpSeq(key);
      options.onStatusChange(key, "saving");

      const waitMs =
        typeof options.delayMs === "function" ? options.delayMs() : options.delayMs;

      const timer = setTimeout(() => {
        timers.delete(key);
        void (async () => {
          try {
            const ok = await options.onSave(key, payload);
            if (!disposed && seqByKey.get(key) === seq) {
              options.onStatusChange(key, ok ? "saved" : "error");
            }
          } catch {
            if (!disposed && seqByKey.get(key) === seq) {
              options.onStatusChange(key, "error");
            }
          }
        })();
      }, waitMs);

      timers.set(key, timer);
    },

    cancel(key: K, nextStatus: SaveStatus = "idle"): void {
      if (disposed) return;
      clearTimer(key);
      bumpSeq(key);
      options.onStatusChange(key, nextStatus);
    },

    dispose(): void {
      disposed = true;
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
      for (const key of seqByKey.keys()) {
        bumpSeq(key);
      }
    }
  };
}

export interface UseKeyedDebouncedSaveOptions<K extends string, TPayload> {
  keys: readonly K[];
  delayMs: number;
  onSave: (key: K, payload: TPayload) => Promise<boolean>;
}

/**
 * React hook providing independent per-key debounced auto-save status tracking,
 * stale-response protection, and automatic timer cleanup on unmount.
 */
export function useKeyedDebouncedSave<K extends string, TPayload>({
  keys,
  delayMs,
  onSave
}: UseKeyedDebouncedSaveOptions<K, TPayload>): {
  statusByKey: Record<K, SaveStatus>;
  schedule: (key: K, payload: TPayload) => void;
  cancel: (key: K, nextStatus?: SaveStatus) => void;
} {
  const [statusByKey, setStatusByKey] = React.useState<Record<K, SaveStatus>>(() => {
    const initial = {} as Record<K, SaveStatus>;
    for (const key of keys) {
      initial[key] = "idle";
    }
    return initial;
  });

  const onSaveRef = React.useRef(onSave);
  const delayMsRef = React.useRef(delayMs);
  React.useEffect(() => {
    onSaveRef.current = onSave;
    delayMsRef.current = delayMs;
  }, [onSave, delayMs]);

  const schedulerRef = React.useRef<KeyedDebouncedScheduler<K, TPayload> | null>(null);

  React.useEffect(() => {
    const scheduler = createKeyedDebouncedScheduler<K, TPayload>({
      delayMs: () => delayMsRef.current,
      onSave: (key, payload) => onSaveRef.current(key, payload),
      onStatusChange: (key, status) => {
        setStatusByKey((prev) =>
          prev[key] === status ? prev : { ...prev, [key]: status }
        );
      }
    });
    schedulerRef.current = scheduler;
    return () => {
      scheduler.dispose();
      schedulerRef.current = null;
    };
  }, []);

  const schedule = React.useCallback((key: K, payload: TPayload) => {
    schedulerRef.current?.schedule(key, payload);
  }, []);

  const cancel = React.useCallback((key: K, nextStatus: SaveStatus = "idle") => {
    schedulerRef.current?.cancel(key, nextStatus);
  }, []);

  return { statusByKey, schedule, cancel };
}
