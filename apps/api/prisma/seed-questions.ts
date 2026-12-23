import { readFileSync } from "node:fs";
import path from "node:path";
import {
  InterviewRoundType,
  QuestionDifficulty,
  QuestionLevel,
  type PrismaClient,
} from "@prisma/client";

interface QuestionSeedInput {
  slug: string;
  questionTextVi: string;
  questionTextEn: string;
  roundType: InterviewRoundType;
  level: QuestionLevel;
  difficulty: QuestionDifficulty;
  isGeneral: boolean;
  industryGroup?: string;
  discipline?: string;
  role?: string;
  companyName?: string;
  tags: string[];
  practiceCount: number;
}

interface GeneralRoundSeedJsonRecord {
  slug: string;
  roundType: InterviewRoundType;
  questionTextVi: string;
  questionTextEn: string;
  level: QuestionLevel;
  difficulty: QuestionDifficulty;
  tags: string[];
  practiceCount: number;
}

interface IndustrySeedJsonRecord {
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

const GENERAL_QUESTION_SEEDS: readonly QuestionSeedInput[] = [
  {
    slug: "gen-vi-intro-90s",
    roundType: InterviewRoundType.HR_SCREENING,
    questionTextVi:
      "Hãy giới thiệu ngắn gọn về bản thân bạn trong 90 giây và lý do ứng tuyển vào vị trí này?",
    questionTextEn:
      "Please introduce yourself briefly in 90 seconds and explain why you are applying for this role.",
    level: QuestionLevel.FRESHER,
    difficulty: QuestionDifficulty.EASY,
    isGeneral: true,
    tags: ["Behavioral", "Elevator Pitch"],
    practiceCount: 242,
  },
  {
    slug: "gen-vi-no-exp-contribution",
    roundType: InterviewRoundType.HR_SCREENING,
    questionTextVi:
      "Bạn chưa có nhiều kinh nghiệm thực tế thì có thể đóng góp giá trị gì cho team?",
    questionTextEn:
      "With limited hands-on experience so far, what value can you contribute to the team?",
    level: QuestionLevel.FRESHER,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: true,
    tags: ["HR Screening", "Potential"],
    practiceCount: 182,
  },
  {
    slug: "gen-vi-conflict-resolution",
    roundType: InterviewRoundType.CEO_EXECUTIVE,
    questionTextVi:
      "Kể về một lần bạn bất đồng quan điểm với sếp hoặc đồng nghiệp và cách bạn giải quyết.",
    questionTextEn:
      "Tell me about a time you disagreed with your manager or a teammate and how you resolved it.",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: true,
    tags: ["STAR", "Conflict"],
    practiceCount: 165,
  },
  {
    slug: "gen-vi-biggest-failure",
    roundType: InterviewRoundType.CEO_EXECUTIVE,
    questionTextVi:
      "Thất bại lớn nhất trong công việc của bạn là gì và bạn đã thay đổi quy trình làm việc ra sao sau đó?",
    questionTextEn:
      "What is your biggest professional failure and how did you change your way of working afterward?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: true,
    tags: ["Ownership", "Growth Mindset"],
    practiceCount: 148,
  },
  {
    slug: "gen-vi-salary-expectation",
    roundType: InterviewRoundType.OFFER_NEGOTIATION,
    questionTextVi:
      "Mức lương kỳ vọng (Gross/Net) của bạn là bao nhiêu và thời gian sớm nhất bạn có thể nhận việc?",
    questionTextEn:
      "What is your expected compensation (Gross/Net) and what is the earliest date you can start?",
    level: QuestionLevel.JUNIOR,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: true,
    tags: ["Compensation", "HR Screening"],
    practiceCount: 210,
  },
  {
    slug: "gen-vi-career-3-years",
    roundType: InterviewRoundType.HR_SCREENING,
    questionTextVi:
      "Bạn định vị mục tiêu phát triển sự nghiệp của mình trong 2 đến 3 năm tới như thế nào?",
    questionTextEn:
      "How do you envision your career growth over the next 2 to 3 years?",
    level: QuestionLevel.JUNIOR,
    difficulty: QuestionDifficulty.EASY,
    isGeneral: true,
    tags: ["Culture Fit", "Career Goal"],
    practiceCount: 129,
  },
  {
    slug: "gen-en-tell-me-about-yourself",
    roundType: InterviewRoundType.HR_SCREENING,
    questionTextVi:
      "Hãy giới thiệu về bản thân bạn và nêu bật một thành tựu mà bạn tự hào nhất.",
    questionTextEn:
      "Tell me about yourself and highlight one achievement you are most proud of.",
    level: QuestionLevel.FRESHER,
    difficulty: QuestionDifficulty.EASY,
    isGeneral: true,
    tags: ["Elevator Pitch", "HR Screening"],
    practiceCount: 198,
  },
  {
    slug: "gen-en-prioritize-tight-deadline",
    roundType: InterviewRoundType.HR_SCREENING,
    questionTextVi:
      "Bạn sắp xếp thứ tự ưu tiên công việc như thế nào khi nhiều deadline gấp trùng vào cùng một tuần?",
    questionTextEn:
      "How do you prioritize tasks when multiple urgent deadlines collide in the same week?",
    level: QuestionLevel.MID,
    difficulty: QuestionDifficulty.MEDIUM,
    isGeneral: true,
    tags: ["Time Management", "STAR"],
    practiceCount: 134,
  },
  {
    slug: "gen-en-influence-without-authority",
    roundType: InterviewRoundType.CEO_EXECUTIVE,
    questionTextVi:
      "Kể về một tình huống bạn thuyết phục được các bên liên quan thống nhất một quyết định khó dù không có quyền hạn trực tiếp.",
    questionTextEn:
      "Describe a situation where you influenced stakeholders to align on a tough decision without formal authority.",
    level: QuestionLevel.LEAD,
    difficulty: QuestionDifficulty.HARD,
    isGeneral: true,
    tags: ["Leadership", "Stakeholder"],
    practiceCount: 92,
  },
  {
    slug: "gen-en-why-leaving",
    roundType: InterviewRoundType.HR_SCREENING,
    questionTextVi:
      "Điều gì thúc đẩy bạn tìm kiếm một cơ hội công việc mới ở thời điểm hiện tại?",
    questionTextEn:
      "What motivates you to explore a new opportunity right now?",
    level: QuestionLevel.SENIOR,
    difficulty: QuestionDifficulty.EASY,
    isGeneral: true,
    tags: ["HR Screening", "Motivation"],
    practiceCount: 155,
  },
];

const DATA_DIR = path.resolve(import.meta.dirname, "./data");
const ROUND_GENERAL_SEED_PATH = path.join(DATA_DIR, "question-bank-round-general-seed.json");
const INDUSTRY_SEED_PATH = path.join(DATA_DIR, "question-bank-seed.json");
const ROLE_SEED_PATH = path.join(DATA_DIR, "question-bank-role-seed.json");

const UPSERT_CHUNK_SIZE = 30;

function loadRoundGeneralSeeds(): QuestionSeedInput[] {
  const raw = readFileSync(ROUND_GENERAL_SEED_PATH, "utf8");
  const parsed = JSON.parse(raw) as GeneralRoundSeedJsonRecord[];
  return parsed.map((item) => ({
    slug: item.slug,
    roundType: item.roundType,
    questionTextVi: item.questionTextVi,
    questionTextEn: item.questionTextEn,
    level: item.level,
    difficulty: item.difficulty,
    isGeneral: true,
    tags: item.tags,
    practiceCount: item.practiceCount,
  }));
}

function loadSpecialistSeeds(filePath: string): QuestionSeedInput[] {
  const raw = readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw) as IndustrySeedJsonRecord[];
  return parsed.map((item) => ({
    slug: item.slug,
    roundType: InterviewRoundType.SPECIALIST_TECHNICAL,
    questionTextVi: item.questionTextVi,
    questionTextEn: item.questionTextEn,
    level: item.level,
    difficulty: item.difficulty,
    isGeneral: false,
    industryGroup: item.industryGroup,
    discipline: item.discipline,
    role: item.role,
    tags: item.tags,
    practiceCount: item.practiceCount,
  }));
}

export async function seedQuestions(prisma: PrismaClient): Promise<number> {
  const allSeeds: QuestionSeedInput[] = [
    ...GENERAL_QUESTION_SEEDS,
    ...loadRoundGeneralSeeds(),
    ...loadSpecialistSeeds(INDUSTRY_SEED_PATH),
    ...loadSpecialistSeeds(ROLE_SEED_PATH),
  ];

  for (let i = 0; i < allSeeds.length; i += UPSERT_CHUNK_SIZE) {
    const chunk = allSeeds.slice(i, i + UPSERT_CHUNK_SIZE);
    await Promise.all(
      chunk.map((item) =>
        prisma.interviewQuestion.upsert({
          where: { slug: item.slug },
          update: {
            questionTextVi: item.questionTextVi,
            questionTextEn: item.questionTextEn,
            roundType: item.roundType,
            level: item.level,
            difficulty: item.difficulty,
            isGeneral: item.isGeneral,
            industryGroup: item.isGeneral ? null : (item.industryGroup ?? null),
            discipline: item.isGeneral ? null : (item.discipline ?? null),
            role: item.isGeneral ? null : (item.role ?? null),
            companyName: item.companyName ?? null,
            tagsJson: item.tags,
          },
          create: {
            slug: item.slug,
            questionTextVi: item.questionTextVi,
            questionTextEn: item.questionTextEn,
            roundType: item.roundType,
            level: item.level,
            difficulty: item.difficulty,
            isGeneral: item.isGeneral,
            industryGroup: item.isGeneral ? null : (item.industryGroup ?? null),
            discipline: item.isGeneral ? null : (item.discipline ?? null),
            role: item.isGeneral ? null : (item.role ?? null),
            companyName: item.companyName ?? null,
            tagsJson: item.tags,
            practiceCount: item.practiceCount,
          },
        }),
      ),
    );
  }

  const allSlugs = allSeeds.map((item) => item.slug);
  await prisma.interviewQuestion.deleteMany({
    where: {
      createdById: null,
      slug: { notIn: allSlugs },
      attempts: { none: {} },
    },
  });

  return allSeeds.length;
}
