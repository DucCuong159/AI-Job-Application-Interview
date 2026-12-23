import {
  INTERVIEW_ROUND_TYPES,
  QUESTION_BANK_DEFAULT_LIMIT,
  QUESTION_LEVEL_LABELS,
  QUESTION_LEVELS,
  QUESTION_ROUND_SHORT_LABELS,
  QUESTION_SORT_MODES,
  QUESTION_TAXONOMY,
  type InterviewLanguage,
  type InterviewRoundType,
  type QuestionLevel,
  type QuestionSortMode,
} from "@career-os/shared";

export interface ActiveFilterChip {
  key: string;
  prefix: string;
  value: string;
  nextState: QuestionBankFilterState;
}

export interface QuestionBankFilterState {
  q: string;
  industryGroups: string[];
  disciplines: string[];
  roles: string[];
  round: "ALL" | InterviewRoundType;
  level: "ALL" | QuestionLevel;
  language: InterviewLanguage;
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
  const rawRound = firstValue(params.round)?.trim().toUpperCase();
  const round: "ALL" | InterviewRoundType = INTERVIEW_ROUND_TYPES.includes(
    rawRound as InterviewRoundType,
  )
    ? (rawRound as InterviewRoundType)
    : "ALL";

  const rawLevel = firstValue(params.level)?.trim().toUpperCase();
  const level: "ALL" | QuestionLevel = QUESTION_LEVELS.includes(
    rawLevel as QuestionLevel,
  )
    ? (rawLevel as QuestionLevel)
    : "ALL";

  const rawLang = firstValue(params.lang)?.trim().toUpperCase();
  const language: InterviewLanguage = rawLang === "EN" ? "EN" : "VI";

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
    round,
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
  if (state.round !== "ALL") params.set("round", state.round);
  if (state.level !== "ALL") params.set("level", state.level);
  if (state.language === "EN") params.set("lang", "EN");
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
  if (state.round !== "ALL") params.set("roundType", state.round);
  if (state.level !== "ALL") params.set("level", state.level);
  params.set("includeGeneral", state.includeGeneral ? "true" : "false");
  params.set("sort", state.sort);
  params.set("page", String(state.page));
  params.set("limit", String(limit));
  return params.toString();
}

const TAXONOMY_GROUP_LABEL_MAP = new Map(
  QUESTION_TAXONOMY.map((g) => [g.code, g.label]),
);
const TAXONOMY_DISCIPLINE_LABEL_MAP = new Map(
  QUESTION_TAXONOMY.flatMap((g) => g.disciplines.map((d) => [d.code, d.label])),
);
const TAXONOMY_ROLE_LABEL_MAP = new Map(
  QUESTION_TAXONOMY.flatMap((g) =>
    g.disciplines.flatMap((d) => d.roles.map((r) => [r.code, r.label])),
  ),
);

export function clearAllQuestionBankFilters(
  state: QuestionBankFilterState,
): QuestionBankFilterState {
  return {
    ...state,
    q: "",
    industryGroups: [],
    disciplines: [],
    roles: [],
    round: "ALL",
    level: "ALL",
    includeGeneral: false,
    page: 1,
  };
}

export function buildActiveFilterChips(
  state: QuestionBankFilterState,
): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];

  if (state.q.trim()) {
    chips.push({
      key: "q",
      prefix: "Từ khóa",
      value: state.q.trim(),
      nextState: { ...state, q: "", page: 1 },
    });
  }

  if (state.round !== "ALL") {
    chips.push({
      key: `round:${state.round}`,
      prefix: "Vòng phỏng vấn",
      value: QUESTION_ROUND_SHORT_LABELS[state.round],
      nextState: { ...state, round: "ALL", page: 1 },
    });
  }

  for (const code of state.industryGroups) {
    chips.push({
      key: `group:${code}`,
      prefix: "Ngành nghề",
      value: TAXONOMY_GROUP_LABEL_MAP.get(code) ?? code,
      nextState: {
        ...state,
        industryGroups: state.industryGroups.filter((item) => item !== code),
        page: 1,
      },
    });
  }

  for (const code of state.disciplines) {
    chips.push({
      key: `discipline:${code}`,
      prefix: "Ngành nghề",
      value: TAXONOMY_DISCIPLINE_LABEL_MAP.get(code) ?? code,
      nextState: {
        ...state,
        disciplines: state.disciplines.filter((item) => item !== code),
        page: 1,
      },
    });
  }

  for (const code of state.roles) {
    chips.push({
      key: `role:${code}`,
      prefix: "Ngành nghề",
      value: TAXONOMY_ROLE_LABEL_MAP.get(code) ?? code,
      nextState: {
        ...state,
        roles: state.roles.filter((item) => item !== code),
        page: 1,
      },
    });
  }

  if (state.level !== "ALL") {
    chips.push({
      key: `level:${state.level}`,
      prefix: "Cấp độ kinh nghiệm",
      value: QUESTION_LEVEL_LABELS[state.level],
      nextState: { ...state, level: "ALL", page: 1 },
    });
  }

  if (state.includeGeneral) {
    chips.push({
      key: "general",
      prefix: "Câu hỏi chung",
      value: "Hiển thị",
      nextState: { ...state, includeGeneral: false, page: 1 },
    });
  }

  return chips;
}
