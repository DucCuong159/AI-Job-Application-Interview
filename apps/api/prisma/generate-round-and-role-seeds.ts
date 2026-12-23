import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  QUESTION_DIFFICULTIES,
  QUESTION_LEVELS,
  QUESTION_TAXONOMY,
  validateTaxonomyPath,
  type InterviewRoundType,
  type QuestionDifficulty,
  type QuestionLevel,
} from "@career-os/shared";
import {
  assertCompleteInteraction,
  extractInteractionText,
  isFallbackEligibleError,
  stripJsonCodeFences,
  toInteractionsJsonResponseFormat,
} from "../src/common/ai/gemini-schema";

const rootEnvPath = path.resolve(import.meta.dirname, "../../../.env");
const appEnvPath = path.resolve(import.meta.dirname, "../.env");

if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}
if (existsSync(appEnvPath)) {
  process.loadEnvFile(appEnvPath);
}

const DATA_DIR = path.resolve(import.meta.dirname, "./data");
const ROUND_GENERAL_OUTPUT_PATH = path.join(DATA_DIR, "question-bank-round-general-seed.json");
const ROLE_OUTPUT_PATH = path.join(DATA_DIR, "question-bank-role-seed.json");

const MODEL_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-4-hydrogen",
] as const;

const PER_ATTEMPT_TIMEOUT_MS = 45_000;
const ROLE_CONCURRENCY = 4;
const GENERAL_PER_LEVEL = 5;
const ROLE_PER_LEVEL = 2;

const GENERAL_ROUND_CONFIGS: ReadonlyArray<{
  roundType: Exclude<InterviewRoundType, "SPECIALIST_TECHNICAL">;
  slugPrefix: string;
  guidance: string;
}> = [
  {
    roundType: "HR_SCREENING",
    slugPrefix: "round-hr",
    guidance:
      "Round 1 HR Screening (NON-TECHNICAL): focus on background summary, career motivation, JD fit, teamwork, work ethic, notice period, culture fit, communication clarity, and career goals. Do NOT ask deep coding/technical architecture questions.",
  },
  {
    roundType: "CEO_EXECUTIVE",
    slugPrefix: "round-ceo",
    guidance:
      "Round 3 CEO / Executive Alignment: focus on business impact/ROI, ownership, handling ambiguity, strategic trade-offs, cross-functional conflict, long-term vision, ethics, and resilience under pressure.",
  },
  {
    roundType: "OFFER_NEGOTIATION",
    slugPrefix: "round-offer",
    guidance:
      "Round 4 HR Offer Negotiation: focus on salary expectation framing (Gross/Net), competing offers, total rewards (bonus, equity, learning budget, remote/hybrid), probation expectations, start date, and winning HR as an internal advocate.",
  },
];

interface GeneralRoundSeedRecord {
  slug: string;
  roundType: Exclude<InterviewRoundType, "SPECIALIST_TECHNICAL">;
  questionTextVi: string;
  questionTextEn: string;
  level: QuestionLevel;
  difficulty: QuestionDifficulty;
  tags: string[];
  practiceCount: number;
}

interface RoleSeedRecord {
  slug: string;
  roundType: "SPECIALIST_TECHNICAL";
  questionTextVi: string;
  questionTextEn: string;
  level: QuestionLevel;
  difficulty: QuestionDifficulty;
  industryGroup: string;
  discipline: string;
  role: string;
  tags: string[];
  practiceCount: number;
}

interface RoleTask {
  groupCode: string;
  groupLabel: string;
  disciplineCode: string;
  disciplineLabel: string;
  roleCode: string;
  roleLabel: string;
  roleIndex: number;
}

const generatedItemSchema = z.object({
  questionTextVi: z.string().trim().min(10).max(1000),
  questionTextEn: z.string().trim().min(10).max(1000),
  level: z.enum(QUESTION_LEVELS),
  difficulty: z.enum(QUESTION_DIFFICULTIES),
  tags: z.array(z.string().trim().min(1).max(40)).min(1).max(5),
});

const batchResponseSchema = z.object({
  items: z.array(generatedItemSchema).min(1).max(20),
});

const responseFormat = toInteractionsJsonResponseFormat(batchResponseSchema);

function buildClientPool(): GoogleGenAI[] {
  const primaryKey = process.env.GEMINI_API_KEY?.trim();
  if (!primaryKey) {
    throw new Error("GEMINI_API_KEY is required in .env to run generate-round-and-role-seeds.ts");
  }
  const pool = [new GoogleGenAI({ apiKey: primaryKey })];
  const fallbackKey = process.env.GEMINI_FALLBACK_API_KEY?.trim();
  if (fallbackKey && fallbackKey !== primaryKey) {
    pool.push(new GoogleGenAI({ apiKey: fallbackKey }));
  }
  return pool;
}

function deterministicPracticeCount(seedA: number, seedB: number, seedC: number): number {
  return 18 + ((seedA * 41 + seedB * 29 + seedC * 17) % 175);
}

function loadJsonArray<T>(filePath: string): T[] {
  if (!existsSync(filePath)) return [];
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch (error) {
    console.warn(`[warn] Could not parse ${filePath}, starting fresh:`, error);
    return [];
  }
}

function saveJson(filePath: string, data: unknown): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiBatch(
  clientPool: readonly GoogleGenAI[],
  systemInstruction: string,
  input: string,
): Promise<z.infer<typeof batchResponseSchema>> {
  const attempts: Array<{ model: string; client: GoogleGenAI }> = [];
  for (const client of clientPool) {
    for (const model of MODEL_CHAIN) {
      attempts.push({ model, client });
    }
  }

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i += 1) {
    const attempt = attempts[i];
    if (!attempt) continue;
    const hasMore = i < attempts.length - 1;
    try {
      const interaction = (await attempt.client.interactions.create(
        {
          model: attempt.model,
          input,
          system_instruction: systemInstruction,
          store: false,
          response_format: responseFormat,
          generation_config: {
            temperature: 0.45,
            max_output_tokens: 4096,
          },
        },
        {
          timeout_ms: PER_ATTEMPT_TIMEOUT_MS,
          retries: { strategy: "none" },
        },
      )) as {
        status?: unknown;
        finish_reason?: unknown;
        finishReason?: unknown;
        output_text?: unknown;
        outputs?: unknown;
        steps?: unknown;
      };

      assertCompleteInteraction(interaction);
      const rawText = extractInteractionText(interaction);
      if (!rawText) {
        throw new Error(`Empty response from ${attempt.model}`);
      }
      const parsedJson = JSON.parse(stripJsonCodeFences(rawText)) as unknown;
      return batchResponseSchema.parse(parsedJson);
    } catch (error) {
      lastError = error;
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes("429") || msg.includes("quota")) {
        await sleep(1500);
      }
      if (!hasMore || (!isFallbackEligibleError(error) && !(error instanceof SyntaxError) && !(error instanceof z.ZodError))) {
        throw error;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error("All Gemini models failed");
}

function collectValidItems(
  rawItems: ReadonlyArray<z.infer<typeof generatedItemSchema>>,
  allowedLevels: readonly QuestionLevel[],
  perLevel: number,
  seenText: Set<string>,
): Map<QuestionLevel, Array<z.infer<typeof generatedItemSchema>>> {
  const buckets = new Map<QuestionLevel, Array<z.infer<typeof generatedItemSchema>>>();
  for (const lv of allowedLevels) buckets.set(lv, []);

  for (const item of rawItems) {
    if (!allowedLevels.includes(item.level)) continue;
    const vi = item.questionTextVi.trim();
    const en = item.questionTextEn.trim();
    if (vi === en || vi.length < 10 || en.length < 10) continue;
    const key = vi.toLowerCase();
    if (seenText.has(key)) continue;
    const bucket = buckets.get(item.level);
    if (bucket && bucket.length < perLevel) {
      seenText.add(key);
      bucket.push({ ...item, questionTextVi: vi, questionTextEn: en });
    }
  }
  return buckets;
}

async function generateGeneralRoundSeeds(
  clientPool: readonly GoogleGenAI[],
  force: boolean,
): Promise<GeneralRoundSeedRecord[]> {
  const existing = force ? [] : loadJsonArray<GeneralRoundSeedRecord>(ROUND_GENERAL_OUTPUT_PATH);
  const byRound = new Map<string, GeneralRoundSeedRecord[]>();

  for (const cfg of GENERAL_ROUND_CONFIGS) {
    const pre = existing.filter((it) => it.roundType === cfg.roundType);
    const complete =
      pre.length === QUESTION_LEVELS.length * GENERAL_PER_LEVEL &&
      QUESTION_LEVELS.every((lv) => pre.filter((it) => it.level === lv).length === GENERAL_PER_LEVEL);
    if (!force && complete) {
      byRound.set(cfg.roundType, pre);
      console.log(`[skip] general ${cfg.roundType}: already has 25 questions`);
    }
  }

  const levelBatches: readonly (readonly QuestionLevel[])[] = [
    ["FRESHER", "JUNIOR", "MID"],
    ["SENIOR", "LEAD"],
  ];

  for (let rIdx = 0; rIdx < GENERAL_ROUND_CONFIGS.length; rIdx += 1) {
    const cfg = GENERAL_ROUND_CONFIGS[rIdx];
    if (!cfg || byRound.has(cfg.roundType)) continue;

    console.log(`[generate] general ${cfg.roundType} (25 questions)...`);
    const seenText = new Set<string>();
    const collected = new Map<QuestionLevel, Array<z.infer<typeof generatedItemSchema>>>();

    for (const levels of levelBatches) {
      const systemInstruction = [
        `You are a Principal Hiring Manager designing a multi-industry interview Question Bank.`,
        cfg.guidance,
        `These are GENERAL questions applicable across ALL industries (IT, Marketing, Sales, Finance, HR, Ops, Design, Manufacturing, Consulting).`,
        `Every question MUST have:`,
        `- questionTextVi: natural, professional Vietnamese interview question (10..280 chars).`,
        `- questionTextEn: faithful, natural English equivalent (10..280 chars), never identical to Vietnamese.`,
        `- level: exact enum value requested.`,
        `- difficulty: EASY/MEDIUM/HARD calibrated to level.`,
        `- tags: 2 to 3 concise tags.`,
        `Return ONLY valid JSON matching the requested schema.`,
      ].join("\n");

      const input = [
        `Round: ${cfg.roundType}`,
        `Generate EXACTLY ${GENERAL_PER_LEVEL} questions for EACH level:`,
        ...levels.map((lv) => `- ${lv}: ${GENERAL_PER_LEVEL} questions`),
        `Total items required: ${levels.length * GENERAL_PER_LEVEL}`,
      ].join("\n");

      let ok = false;
      for (let retry = 0; retry < 3 && !ok; retry += 1) {
        const res = await callGeminiBatch(clientPool, systemInstruction, input);
        const attemptSeen = new Set(seenText);
        const buckets = collectValidItems(res.items, levels, GENERAL_PER_LEVEL, attemptSeen);
        if (levels.every((lv) => (buckets.get(lv)?.length ?? 0) === GENERAL_PER_LEVEL)) {
          for (const lv of levels) {
            collected.set(lv, buckets.get(lv) ?? []);
          }
          for (const t of attemptSeen) seenText.add(t);
          ok = true;
        } else {
          console.warn(`  [retry ${retry + 1}] ${cfg.roundType} batch [${levels.join(",")}] incomplete`);
        }
      }
      if (!ok) {
        throw new Error(`Failed generating general ${cfg.roundType} batch [${levels.join(",")}]`);
      }
    }

    const roundRecords: GeneralRoundSeedRecord[] = [];
    QUESTION_LEVELS.forEach((level, lvIdx) => {
      const items = collected.get(level) ?? [];
      items.forEach((item, idx) => {
        roundRecords.push({
          slug: `${cfg.slugPrefix}-${level.toLowerCase()}-${String(idx + 1).padStart(2, "0")}`,
          roundType: cfg.roundType,
          questionTextVi: item.questionTextVi,
          questionTextEn: item.questionTextEn,
          level,
          difficulty: item.difficulty,
          tags: item.tags.slice(0, 5),
          practiceCount: deterministicPracticeCount(rIdx + 1, lvIdx, idx),
        });
      });
    });

    byRound.set(cfg.roundType, roundRecords);
    const ordered: GeneralRoundSeedRecord[] = [];
    for (const c of GENERAL_ROUND_CONFIGS) {
      const b = byRound.get(c.roundType);
      if (b) ordered.push(...b);
    }
    saveJson(ROUND_GENERAL_OUTPUT_PATH, ordered);
    console.log(`[done] general ${cfg.roundType}: ${roundRecords.length} saved (total: ${ordered.length})`);
  }

  const finalGeneral: GeneralRoundSeedRecord[] = [];
  for (const c of GENERAL_ROUND_CONFIGS) {
    const b = byRound.get(c.roundType);
    if (b) finalGeneral.push(...b);
  }
  saveJson(ROUND_GENERAL_OUTPUT_PATH, finalGeneral);
  return finalGeneral;
}

function buildRoleTasks(): RoleTask[] {
  const tasks: RoleTask[] = [];
  let idx = 0;
  for (const group of QUESTION_TAXONOMY) {
    for (const disc of group.disciplines) {
      for (const role of disc.roles) {
        tasks.push({
          groupCode: group.code,
          groupLabel: group.label,
          disciplineCode: disc.code,
          disciplineLabel: disc.label,
          roleCode: role.code,
          roleLabel: role.label,
          roleIndex: idx,
        });
        idx += 1;
      }
    }
  }
  return tasks;
}

async function generateOneRole(
  clientPool: readonly GoogleGenAI[],
  task: RoleTask,
): Promise<RoleSeedRecord[]> {
  const systemInstruction = [
    `You are a Principal Specialist Hiring Manager conducting Round 2 (Specialist / Technical Panel).`,
    `Generate EXACTLY 10 role-specific bilingual interview questions (Vietnamese AND English) for the exact role specified.`,
    `Requirements:`,
    `- EXACTLY ${ROLE_PER_LEVEL} questions for EACH level: FRESHER, JUNIOR, MID, SENIOR, LEAD.`,
    `- questionTextVi: natural, domain-accurate Vietnamese interview question (10..280 chars).`,
    `- questionTextEn: faithful, natural English equivalent (10..280 chars), never identical to Vietnamese.`,
    `- difficulty: EASY/MEDIUM/HARD calibrated to level.`,
    `- tags: 2 to 3 concise domain/skill tags.`,
    `- Return ONLY valid JSON matching the requested schema.`,
  ].join("\n");

  const input = [
    `Industry Group: ${task.groupLabel} (${task.groupCode})`,
    `Discipline: ${task.disciplineLabel} (${task.disciplineCode})`,
    `Target Role: ${task.roleLabel} (${task.roleCode})`,
    `Generate EXACTLY 10 questions (2 FRESHER, 2 JUNIOR, 2 MID, 2 SENIOR, 2 LEAD).`,
  ].join("\n");

  for (let retry = 0; retry < 3; retry += 1) {
    const res = await callGeminiBatch(clientPool, systemInstruction, input);
    const seen = new Set<string>();
    const buckets = collectValidItems(res.items, QUESTION_LEVELS, ROLE_PER_LEVEL, seen);
    if (QUESTION_LEVELS.every((lv) => (buckets.get(lv)?.length ?? 0) === ROLE_PER_LEVEL)) {
      const records: RoleSeedRecord[] = [];
      QUESTION_LEVELS.forEach((level, lvIdx) => {
        const items = buckets.get(level) ?? [];
        items.forEach((item, idx) => {
          if (!validateTaxonomyPath(task.groupCode, task.disciplineCode, task.roleCode)) {
            throw new Error(`Invalid taxonomy path: ${task.groupCode}/${task.disciplineCode}/${task.roleCode}`);
          }
          records.push({
            slug: `role-${task.groupCode}-${task.roleCode}-${level.toLowerCase()}-${String(idx + 1).padStart(2, "0")}`,
            roundType: "SPECIALIST_TECHNICAL",
            questionTextVi: item.questionTextVi,
            questionTextEn: item.questionTextEn,
            level,
            difficulty: item.difficulty,
            industryGroup: task.groupCode,
            discipline: task.disciplineCode,
            role: task.roleCode,
            tags: item.tags.slice(0, 5),
            practiceCount: deterministicPracticeCount(task.roleIndex + 10, lvIdx, idx),
          });
        });
      });
      return records;
    }
    console.warn(`  [retry ${retry + 1}] role ${task.groupCode}/${task.roleCode} incomplete`);
  }
  throw new Error(`Failed generating 10 questions for role ${task.groupCode}/${task.roleCode}`);
}

async function generateAllRoleSeeds(
  clientPool: readonly GoogleGenAI[],
  force: boolean,
): Promise<RoleSeedRecord[]> {
  const tasks = buildRoleTasks();
  const existing = force ? [] : loadJsonArray<RoleSeedRecord>(ROLE_OUTPUT_PATH);
  const byRoleKey = new Map<string, RoleSeedRecord[]>();

  for (const task of tasks) {
    const key = `${task.groupCode}:${task.roleCode}`;
    const pre = existing.filter(
      (it) => it.industryGroup === task.groupCode && it.role === task.roleCode,
    );
    const complete =
      pre.length === QUESTION_LEVELS.length * ROLE_PER_LEVEL &&
      QUESTION_LEVELS.every((lv) => pre.filter((it) => it.level === lv).length === ROLE_PER_LEVEL) &&
      pre.every((it) => it.questionTextVi.trim() !== it.questionTextEn.trim());
    if (!force && complete) {
      byRoleKey.set(key, pre);
    }
  }

  const pending = tasks.filter((t) => !byRoleKey.has(`${t.groupCode}:${t.roleCode}`));
  console.log(`[roles] ${byRoleKey.size}/${tasks.length} complete; generating ${pending.length} roles (concurrency=${ROLE_CONCURRENCY})...`);

  const flush = () => {
    const ordered: RoleSeedRecord[] = [];
    for (const t of tasks) {
      const b = byRoleKey.get(`${t.groupCode}:${t.roleCode}`);
      if (b) ordered.push(...b);
    }
    saveJson(ROLE_OUTPUT_PATH, ordered);
    return ordered.length;
  };

  let cursor = 0;
  let completed = 0;
  const workers = Array.from({ length: Math.min(ROLE_CONCURRENCY, pending.length) }, async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      const task = pending[idx];
      if (!task) break;
      const records = await generateOneRole(clientPool, task);
      byRoleKey.set(`${task.groupCode}:${task.roleCode}`, records);
      completed += 1;
      // Single-threaded JS event loop serializes flush() cleanly
      const totalSaved = flush();
      if (completed % 5 === 0 || completed === pending.length) {
        console.log(`[roles] ${completed}/${pending.length} generated (total saved: ${totalSaved})`);
      }
    }
  });

  await Promise.all(workers);
  const finalTotal = flush();
  console.log(`[done] role seeds complete: ${finalTotal} -> ${ROLE_OUTPUT_PATH}`);
  return loadJsonArray<RoleSeedRecord>(ROLE_OUTPUT_PATH);
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  const clientPool = buildClientPool();
  const general = await generateGeneralRoundSeeds(clientPool, force);
  const roles = await generateAllRoleSeeds(clientPool, force);
  console.log(`\nALL DONE! General rounds: ${general.length} | Role Round 2: ${roles.length}`);
}

void main().catch((error) => {
  console.error("Failed generating round & role seeds:", error);
  process.exit(1);
});
