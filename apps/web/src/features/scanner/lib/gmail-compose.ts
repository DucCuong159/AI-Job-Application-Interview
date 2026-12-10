const MAX_GMAIL_URL_LENGTH = 2000;

export interface GmailComposeResult {
  url: string;
  isTruncated: boolean;
}

/**
 * Builds a Gmail web compose URL (`mail.google.com/mail/?view=cm&fs=1...`)
 * without requiring OAuth or Gmail MCP, safely bounding URL length under 2,000 chars.
 */
export function buildGmailComposeUrl(input: {
  to?: string;
  subject: string;
  body: string;
}): GmailComposeResult {
  const base = "https://mail.google.com/mail/";

  function assemble(bodyText: string): string {
    const params = new URLSearchParams();
    params.set("view", "cm");
    params.set("fs", "1");
    if (input.to?.trim()) {
      params.set("to", input.to.trim());
    }
    params.set("su", input.subject.trim());
    params.set("body", bodyText);
    return `${base}?${params.toString()}`;
  }

  const fullUrl = assemble(input.body);
  if (fullUrl.length <= MAX_GMAIL_URL_LENGTH) {
    return { url: fullUrl, isTruncated: false };
  }

  let low = 0;
  let high = input.body.length;
  let best = assemble("");

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidate = assemble(`${input.body.slice(0, mid).trimEnd()}...`);
    if (candidate.length <= MAX_GMAIL_URL_LENGTH) {
      best = candidate;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return { url: best, isTruncated: true };
}
