import type { Prisma } from "@prisma/client";
import type { ListQuestionsQueryInput } from "@career-os/shared";

/**
 * Builds the Prisma `where` clause for `GET /api/questions` implementing Q6 semantics:
 * - Taxonomy selected + includeGeneral=false -> matching taxonomy AND isGeneral=false
 * - Taxonomy selected + includeGeneral=true  -> matching taxonomy OR isGeneral=true
 * - No taxonomy + includeGeneral=true        -> isGeneral=true only
 * - No taxonomy + includeGeneral=false       -> all questions
 */
export function buildQuestionBankWhere(
  query: ListQuestionsQueryInput,
): Prisma.InterviewQuestionWhereInput {
  const where: Prisma.InterviewQuestionWhereInput = {};

  if (query.roundType) {
    where.roundType = query.roundType;
  }

  if (query.level) {
    where.level = query.level;
  }

  const taxonomyOr: Prisma.InterviewQuestionWhereInput[] = [];
  if (query.industryGroups && query.industryGroups.length > 0) {
    taxonomyOr.push({ industryGroup: { in: query.industryGroups } });
  }
  if (query.disciplines && query.disciplines.length > 0) {
    taxonomyOr.push({ discipline: { in: query.disciplines } });
  }
  if (query.roles && query.roles.length > 0) {
    taxonomyOr.push({ role: { in: query.roles } });
  }

  const andClauses: Prisma.InterviewQuestionWhereInput[] = [];

  if (taxonomyOr.length > 0) {
    if (query.includeGeneral) {
      andClauses.push({ OR: [...taxonomyOr, { isGeneral: true }] });
    } else {
      andClauses.push({ OR: taxonomyOr }, { isGeneral: false });
    }
  } else if (query.includeGeneral) {
    where.isGeneral = true;
  }

  if (query.q) {
    andClauses.push({
      OR: [
        { questionTextVi: { contains: query.q, mode: "insensitive" } },
        { questionTextEn: { contains: query.q, mode: "insensitive" } },
        { companyName: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }

  if (andClauses.length > 0) {
    where.AND = andClauses;
  }

  return where;
}
