import {
  QUESTION_BANK_DEFAULT_LIMIT,
  QUESTION_LANGUAGE_FILTERS,
  QUESTION_LEVELS,
  QUESTION_SORT_MODES,
  type QuestionLanguageFilter,
  type QuestionLevel,
  type QuestionSortMode,
} from "@career-os/shared";

export interface QuestionBankFilterState {
  q: string;
  industryGroups: string[];
  disciplines: string[];
  roles: string[];
  level: "ALL" | QuestionLevel;
  language: QuestionLanguageFilter;
  includeGeneral: boolean;
  sort: QuestionSortMode;
  page: number;
}

type RawSearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseCsvList(raw: string | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (trimmed.length > 0) {
      seen.add(trimmed);
    }
  }
  return Array.from(seen);
}

export function parseQuestionBankSearchParams(
  params: RawSearchParams,
): QuestionBankFilterState {
  const rawQ = (firstValue(params.q)?.trim() ?? "").slice(0, 120);
  const rawLevel = firstValue(params.level)?.trim().toUpperCase();
  const level: "ALL" | QuestionLevel = QUESTION_LEVELS.includes(
    rawLevel as QuestionLevel,
  )
    ? (rawLevel as QuestionLevel)
    : "ALL";

  const rawLang = firstValue(params.lang)?.trim().toUpperCase();
  const language: QuestionLanguageFilter = QUESTION_LANGUAGE_FILTERS.includes(
    rawLang as QuestionLanguageFilter,
  )
    ? (rawLang as QuestionLanguageFilter)
    : "ALL";

  const rawSort = firstValue(params.sort)?.trim().toLowerCase();
  const sort: QuestionSortMode = QUESTION_SORT_MODES.includes(
    rawSort as QuestionSortMode,
  )
    ? (rawSort as QuestionSortMode)
    : "popular";

  const rawGeneral = firstValue(params.general)?.trim().toLowerCase();
  const includeGeneral = rawGeneral === "1" || rawGeneral === "true";

  const rawPage = Number.parseInt(firstValue(params.page) ?? "1", 10);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.min(rawPage, 1000) : 1;

  return {
    q: rawQ,
    industryGroups: parseCsvList(firstValue(params.industryGroups)),
    disciplines: parseCsvList(firstValue(params.disciplines)),
    roles: parseCsvList(firstValue(params.roles)),
    level,
    language,
    includeGeneral,
    sort,
    page,
  };
}

export function buildQuestionBankHref(
  state: QuestionBankFilterState,
): string {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set("q", state.q.trim());
  if (state.industryGroups.length > 0) {
    params.set("industryGroups", state.industryGroups.join(","));
  }
  if (state.disciplines.length > 0) {
    params.set("disciplines", state.disciplines.join(","));
  }
  if (state.roles.length > 0) {
    params.set("roles", state.roles.join(","));
  }
  if (state.level !== "ALL") params.set("level", state.level);
  if (state.language !== "ALL") params.set("lang", state.language);
  if (state.includeGeneral) params.set("general", "1");
  if (state.sort !== "popular") params.set("sort", state.sort);
  if (state.page > 1) params.set("page", String(state.page));

  const qs = params.toString();
  return qs ? `/question-bank?${qs}` : "/question-bank";
}

export function toQuestionBankApiQueryString(
  state: QuestionBankFilterState,
  limit: number = QUESTION_BANK_DEFAULT_LIMIT,
): string {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set("q", state.q.trim());
  if (state.industryGroups.length > 0) {
    params.set("industryGroups", state.industryGroups.join(","));
  }
  if (state.disciplines.length > 0) {
    params.set("disciplines", state.disciplines.join(","));
  }
  if (state.roles.length > 0) {
    params.set("roles", state.roles.join(","));
  }
  if (state.level !== "ALL") params.set("level", state.level);
  params.set("language", state.language);
  params.set("includeGeneral", state.includeGeneral ? "true" : "false");
  params.set("sort", state.sort);
  params.set("page", String(state.page));
  params.set("limit", String(limit));
  return params.toString();
}
