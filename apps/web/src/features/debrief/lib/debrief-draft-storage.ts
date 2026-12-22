import {
  DEBRIEF_MAX_ITEMS,
  interviewLanguageSchema,
  interviewRoundTypeSchema,
  type InterviewLanguage,
  type InterviewRoundType,
} from "@career-os/shared";

export interface DebriefDraftItem {
  id: string;
  question: string;
  candidateAnswer: string;
  interviewerReaction: string;
}

export interface DebriefDraft {
  roundType: InterviewRoundType;
  language: InterviewLanguage;
  interviewDate: string;
  items: DebriefDraftItem[];
  updatedAt: string;
}

const DRAFT_KEY_PREFIX = "career-os:debrief-draft:";

export function getDebriefDraftKey(jobApplicationId: string): string {
  return `${DRAFT_KEY_PREFIX}${jobApplicationId}`;
}

function resolveStorage(explicitStorage?: Storage): Storage | null {
  if (explicitStorage) {
    return explicitStorage;
  }
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isValidDraftItem(value: unknown): value is DebriefDraftItem {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    record.id.length > 0 &&
    typeof record.question === "string" &&
    typeof record.candidateAnswer === "string" &&
    typeof record.interviewerReaction === "string"
  );
}

export function loadDebriefDraft(
  jobApplicationId: string,
  explicitStorage?: Storage,
): DebriefDraft | null {
  const storage = resolveStorage(explicitStorage);
  if (!storage || !jobApplicationId) {
    return null;
  }

  try {
    const raw = storage.getItem(getDebriefDraftKey(jobApplicationId));
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const roundTypeResult = interviewRoundTypeSchema.safeParse(record.roundType);
    const languageResult = interviewLanguageSchema.safeParse(record.language);
    if (!roundTypeResult.success || !languageResult.success) {
      return null;
    }
    if (
      typeof record.interviewDate !== "string" ||
      typeof record.updatedAt !== "string" ||
      !Array.isArray(record.items) ||
      record.items.length === 0 ||
      record.items.length > DEBRIEF_MAX_ITEMS ||
      !record.items.every(isValidDraftItem)
    ) {
      return null;
    }

    return {
      roundType: roundTypeResult.data,
      language: languageResult.data,
      interviewDate: record.interviewDate,
      items: record.items,
      updatedAt: record.updatedAt,
    };
  } catch {
    return null;
  }
}

export function saveDebriefDraft(
  jobApplicationId: string,
  draft: DebriefDraft,
  explicitStorage?: Storage,
): void {
  const storage = resolveStorage(explicitStorage);
  if (!storage || !jobApplicationId) {
    return;
  }

  try {
    storage.setItem(getDebriefDraftKey(jobApplicationId), JSON.stringify(draft));
  } catch {
    // Ignore storage quota or privacy-mode errors so form entry keeps working.
  }
}

export function clearDebriefDraft(
  jobApplicationId: string,
  explicitStorage?: Storage,
): void {
  const storage = resolveStorage(explicitStorage);
  if (!storage || !jobApplicationId) {
    return;
  }

  try {
    storage.removeItem(getDebriefDraftKey(jobApplicationId));
  } catch {
    // Ignore storage access errors during cleanup.
  }
}
