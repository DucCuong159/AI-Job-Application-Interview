import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  QUESTION_DIFFICULTIES,
  QUESTION_LEVELS,
  QUESTION_TAXONOMY,
  validateTaxonomyPath,
  type QuestionDifficulty,
  type QuestionLevel,
  type TaxonomyIndustryGroup,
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

const OUTPUT_PATH = path.resolve(
  import.meta.dirname,
  "./data/question-bank-seed.json",
);

const MODEL_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-4-hydrogen",
] as const;

const PER_ATTEMPT_TIMEOUT_MS = 45_000;
const QUESTIONS_PER_LEVEL = 8;

const LEVEL_BATCHES: readonly (readonly QuestionLevel[])[] = [
  ["FRESHER", "JUNIOR"],
  ["MID", "SENIOR"],
  ["LEAD"],
];

interface SeedQuestionRecord {
  slug: string;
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

const generatedItemSchema = z.object({
  questionTextVi: z.string().trim().min(10).max(1000),
  questionTextEn: z.string().trim().min(10).max(1000),
  level: z.enum(QUESTION_LEVELS),
  difficulty: z.enum(QUESTION_DIFFICULTIES),
  discipline: z.string().trim().min(1).max(80),
  role: z.string().trim().min(1).max(80),
  tags: z.array(z.string().trim().min(1).max(40)).min(1).max(5),
});

const batchResponseSchema = z.object({
  items: z.array(generatedItemSchema).min(1).max(20),
});

const responseFormat = toInteractionsJsonResponseFormat(batchResponseSchema);

function buildClientPool(): GoogleGenAI[] {
  const primaryKey = process.env.GEMINI_API_KEY?.trim();
  if (!primaryKey) {
    throw new Error("GEMINI_API_KEY is required in .env to run generate-question-seeds.ts");
  }
  const pool = [new GoogleGenAI({ apiKey: primaryKey })];
  const fallbackKey = process.env.GEMINI_FALLBACK_API_KEY?.trim();
  if (fallbackKey && fallbackKey !== primaryKey) {
    pool.push(new GoogleGenAI({ apiKey: fallbackKey }));
  }
  return pool;
}

function deterministicPracticeCount(groupIdx: number, levelIdx: number, itemIdx: number): number {
  const raw = 25 + ((groupIdx * 37 + levelIdx * 23 + itemIdx * 19) % 165);
  return raw;
}

function getAllowedPaths(group: TaxonomyIndustryGroup): Array<{ discipline: string; role: string; label: string }> {
  const paths: Array<{ discipline: string; role: string; label: string }> = [];
  for (const disc of group.disciplines) {
    for (const role of disc.roles) {
      paths.push({
        discipline: disc.code,
        role: role.code,
        label: `${disc.label} -> ${role.label}`,
      });
    }
  }
  return paths;
}

function buildPrompt(
  group: TaxonomyIndustryGroup,
  levels: readonly QuestionLevel[],
): { systemInstruction: string; input: string } {
  const allowedPaths = getAllowedPaths(group);
  const pathLines = allowedPaths
    .map((p) => `- discipline="${p.discipline}", role="${p.role}" (${p.label})`)
    .join("\n");

  const levelLines = levels
    .map((lv) => `- ${lv}: EXACTLY ${QUESTIONS_PER_LEVEL} questions`)
    .join("\n");

  const systemInstruction = [
    `You are a Principal Hiring Manager and Career Assessment Architect.`,
    `Generate realistic, high-signal, non-generic bilingual interview questions (Vietnamese AND English) for the specified industry group.`,
    `Every question MUST have:`,
    `- questionTextVi: natural, professional Vietnamese interview question (10..280 chars).`,
    `- questionTextEn: faithful, natural English equivalent of the exact same question (10..280 chars), never identical to Vietnamese.`,
    `- level: exact enum value requested.`,
    `- difficulty: calibrated to level (FRESHER/JUNIOR mostly EASY/MEDIUM, MID mostly MEDIUM, SENIOR/LEAD mostly MEDIUM/HARD).`,
    `- discipline & role: MUST match one of the exact allowed code pairs provided.`,
    `- tags: 2 to 3 concise English/standard skill or topic tags (e.g., "System Design", "STAR", "Performance").`,
    `Return ONLY valid JSON matching the requested schema.`,
  ].join("\n");

  const input = [
    `Industry Group: ${group.label} (code: "${group.code}")`,
    `Generate:`,
    levelLines,
    `Total items required: ${levels.length * QUESTIONS_PER_LEVEL}`,
    ``,
    `Distribute questions evenly across these allowed (discipline, role) pairs:`,
    pathLines,
    ``,
    `Make each question concrete, practical, and distinct — avoid duplicate phrasing.`,
  ].join("\n");

  return { systemInstruction, input };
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
      console.warn(`  [warn] ${attempt.model} failed: ${msg}`);
      if (!hasMore || !isFallbackEligibleError(error)) {
        // Still allow fallback on JSON/Zod parse errors from a single model response
        if (error instanceof SyntaxError || error instanceof z.ZodError) {
          if (hasMore) continue;
        }
        throw error;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("All Gemini models failed");
}

function loadExisting(): SeedQuestionRecord[] {
  if (!existsSync(OUTPUT_PATH)) return [];
  try {
    const parsed = JSON.parse(readFileSync(OUTPUT_PATH, "utf8")) as unknown;
    return Array.isArray(parsed) ? (parsed as SeedQuestionRecord[]) : [];
  } catch {
    return [];
  }
}

function isGroupComplete(items: readonly SeedQuestionRecord[], groupCode: string): boolean {
  const groupItems = items.filter((it) => it.industryGroup === groupCode);
  if (groupItems.length !== QUESTION_LEVELS.length * QUESTIONS_PER_LEVEL) {
    return false;
  }
  for (const level of QUESTION_LEVELS) {
    const count = groupItems.filter((it) => it.level === level).length;
    if (count !== QUESTIONS_PER_LEVEL) return false;
  }
  return groupItems.every(
    (it) =>
      validateTaxonomyPath(it.industryGroup, it.discipline, it.role) &&
      it.questionTextVi.trim() !== it.questionTextEn.trim(),
  );
}

function saveItems(items: readonly SeedQuestionRecord[]): void {
  mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, `${JSON.stringify(items, null, 2)}\n`, "utf8");
}

async function generateGroupQuestions(
  clientPool: readonly GoogleGenAI[],
  group: TaxonomyIndustryGroup,
  groupIdx: number,
): Promise<SeedQuestionRecord[]> {
  const byLevel = new Map<QuestionLevel, Array<z.infer<typeof generatedItemSchema>>>();
  for (const lv of QUESTION_LEVELS) {
    byLevel.set(lv, []);
  }

  for (const batchLevels of LEVEL_BATCHES) {
    const { systemInstruction, input } = buildPrompt(group, batchLevels);
    let success = false;

    for (let retry = 0; retry < 3 && !success; retry += 1) {
      const response = await callGeminiBatch(clientPool, systemInstruction, input);
      const validByLevel = new Map<QuestionLevel, Array<z.infer<typeof generatedItemSchema>>>();
      for (const lv of batchLevels) validByLevel.set(lv, []);

      const seenText = new Set<string>();
      for (const rawItem of response.items) {
        if (!batchLevels.includes(rawItem.level)) continue;
        if (!validateTaxonomyPath(group.code, rawItem.discipline, rawItem.role)) continue;
        const vi = rawItem.questionTextVi.trim();
        const en = rawItem.questionTextEn.trim();
        if (vi === en || vi.length < 10 || en.length < 10) continue;
        const key = vi.toLowerCase();
        if (seenText.has(key)) continue;
        seenText.add(key);

        const bucket = validByLevel.get(rawItem.level);
        if (bucket && bucket.length < QUESTIONS_PER_LEVEL) {
          bucket.push({ ...rawItem, questionTextVi: vi, questionTextEn: en });
        }
      }

      const allComplete = batchLevels.every(
        (lv) => (validByLevel.get(lv)?.length ?? 0) === QUESTIONS_PER_LEVEL,
      );
      if (allComplete) {
        for (const lv of batchLevels) {
          byLevel.set(lv, validByLevel.get(lv) ?? []);
        }
        success = true;
      } else {
        const counts = batchLevels
          .map((lv) => `${lv}=${validByLevel.get(lv)?.length ?? 0}`)
          .join(", ");
        console.warn(
          `  [retry ${retry + 1}] ${group.code} batch [${batchLevels.join(",")}] incomplete (${counts}), retrying...`,
        );
      }
    }

    if (!success) {
      throw new Error(
        `Failed to generate valid ${QUESTIONS_PER_LEVEL} items per level for ${group.code} [${batchLevels.join(",")}]`,
      );
    }
  }

  const output: SeedQuestionRecord[] = [];
  QUESTION_LEVELS.forEach((level, levelIdx) => {
    const items = byLevel.get(level) ?? [];
    items.forEach((item, itemIdx) => {
      output.push({
        slug: `${group.code}-${level.toLowerCase()}-${String(itemIdx + 1).padStart(2, "0")}`,
        questionTextVi: item.questionTextVi,
        questionTextEn: item.questionTextEn,
        level: item.level,
        difficulty: item.difficulty,
        industryGroup: group.code,
        discipline: item.discipline,
        role: item.role,
        tags: item.tags.slice(0, 5),
        practiceCount: deterministicPracticeCount(groupIdx, levelIdx, itemIdx),
      });
    });
  });

  return output;
}

async function main(): Promise<void> {
  const force = process.argv.includes("--force");
  const clientPool = buildClientPool();
  const existing = force ? [] : loadExisting();

  const recordsByGroup = new Map<string, SeedQuestionRecord[]>();
  for (const group of QUESTION_TAXONOMY) {
    if (!force && isGroupComplete(existing, group.code)) {
      recordsByGroup.set(
        group.code,
        existing.filter((it) => it.industryGroup === group.code),
      );
      console.log(`[skip] ${group.code}: already has 40 valid questions`);
    }
  }

  for (let i = 0; i < QUESTION_TAXONOMY.length; i += 1) {
    const group = QUESTION_TAXONOMY[i];
    if (!group || recordsByGroup.has(group.code)) continue;

    console.log(`[generate] ${i + 1}/${QUESTION_TAXONOMY.length} ${group.code} (${group.label})...`);
    const generated = await generateGroupQuestions(clientPool, group, i);
    recordsByGroup.set(group.code, generated);

    // Save incrementally after each completed group so retries resume cleanly
    const ordered: SeedQuestionRecord[] = [];
    for (const g of QUESTION_TAXONOMY) {
      const bucket = recordsByGroup.get(g.code);
      if (bucket) ordered.push(...bucket);
    }
    saveItems(ordered);
    console.log(`[done] ${group.code}: saved ${generated.length} questions (total so far: ${ordered.length})`);
  }

  const finalItems: SeedQuestionRecord[] = [];
  for (const group of QUESTION_TAXONOMY) {
    const bucket = recordsByGroup.get(group.code);
    if (bucket) finalItems.push(...bucket);
  }
  saveItems(finalItems);
  console.log(`\nCompleted! Total generated questions: ${finalItems.length} -> ${OUTPUT_PATH}`);
}

void main().catch((error) => {
  console.error("Failed to generate question seeds:", error);
  process.exit(1);
});
