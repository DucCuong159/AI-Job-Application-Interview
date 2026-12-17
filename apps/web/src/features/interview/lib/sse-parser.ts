export interface ParsedSseFrame {
  eventName: string;
  rawData: string;
  json: unknown | null;
}

export function parseSseBuffer(rawBuffer: string): {
  frames: ParsedSseFrame[];
  remainder: string;
} {
  const normalized = rawBuffer.replaceAll("\r\n", "\n");
  const frames: ParsedSseFrame[] = [];
  let cursor = 0;

  while (true) {
    const boundaryIndex = normalized.indexOf("\n\n", cursor);
    if (boundaryIndex === -1) {
      break;
    }

    const block = normalized.slice(cursor, boundaryIndex).trim();
    cursor = boundaryIndex + 2;

    if (!block) {
      continue;
    }

    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of block.split("\n")) {
      if (line.startsWith(":")) {
        continue;
      }
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim() || "message";
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) {
      continue;
    }

    const rawData = dataLines.join("\n");
    let json: unknown | null = null;
    try {
      json = JSON.parse(rawData) as unknown;
    } catch {
      json = null;
    }

    frames.push({ eventName, rawData, json });
  }

  return {
    frames,
    remainder: normalized.slice(cursor)
  };
}

export async function consumeSseReadableStream(
  body: ReadableStream<Uint8Array>,
  onFrame: (frame: ParsedSseFrame) => void,
  signal?: AbortSignal
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const handleAbort = () => {
    void reader.cancel().catch(() => undefined);
  };
  if (signal) {
    if (signal.aborted) {
      handleAbort();
      reader.releaseLock();
      return;
    }
    signal.addEventListener("abort", handleAbort, { once: true });
  }

  try {
    while (true) {
      if (signal?.aborted) {
        return;
      }

      const { done, value } = await reader.read();
      if (done || signal?.aborted) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      const parsed = parseSseBuffer(buffer);
      buffer = parsed.remainder;

      for (const frame of parsed.frames) {
        if (signal?.aborted) {
          return;
        }
        onFrame(frame);
      }
    }

    if (!signal?.aborted) {
      buffer += decoder.decode();
      if (buffer.trim().length > 0) {
        const trailing = parseSseBuffer(`${buffer}\n\n`);
        for (const frame of trailing.frames) {
          if (signal?.aborted) {
            return;
          }
          onFrame(frame);
        }
      }
    }
  } finally {
    signal?.removeEventListener("abort", handleAbort);
    reader.releaseLock();
  }
}
