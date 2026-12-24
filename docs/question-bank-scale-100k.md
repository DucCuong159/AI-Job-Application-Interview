# Question Bank Scaling Guide (~100,000+ Questions)

This document captures the concrete bottlenecks in the current Question Bank implementation (`apps/api/src/modules/question-bank/` and `apps/api/prisma/schema.prisma`) and the recommended upgrade path for **100k–1M rows** (PostgreSQL-only) and **>1M rows** (dedicated search engine).

## What Already Scales Well

- **Rate limiting:** `GET /api/questions` is guarded by `RedisRateLimitGuard` (`120 req / 60s`).
- **No N+1 / over-fetching:** Queries use `relationLoadStrategy: "join"` with selective `QUESTION_SELECT`.
- **Bounded page size & URL-driven state:** `limit <= 50` and state lives in URL search params (`?q=&round=&level=&sort=&page=`) with server-side pagination and reusable `PaginationBar`.

## 5 Bottlenecks to Fix at ~100,000 Rows

### 1. [P0] `ILIKE '%...%'` Search Causes Full Table Scans & Misses Accent-Insensitive Vietnamese
- **Current code:** `apps/api/src/modules/question-bank/question-bank-query.ts` uses Prisma `contains` with `mode: "insensitive"` across `questionTextVi`, `questionTextEn`, and `companyName` (`@db.Text`).
- **Impact at 100k:** B-Tree indexes cannot satisfy leading-wildcard `ILIKE`. Every search performs a sequential scan (~150–400ms CPU-heavy) and `"phan trang"` does not match `"phân trang"`.
- **Fix:** Enable `pg_trgm` and `unaccent`, add a normalized generated/maintained `searchText` (or `tsvector`) column, and attach a **GIN index**.

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Option A: Immutable wrapper for unaccent so it can back generated columns / indexes
CREATE OR REPLACE FUNCTION immutable_unaccent(text)
RETURNS text AS $$
  SELECT unaccent('unaccent', $1);
$$ LANGUAGE sql IMMUTABLE PARALLEL SAFE;

-- Option B: Trigger-maintained normalized column or tsvector + GIN index
ALTER TABLE interview_questions
  ADD COLUMN IF NOT EXISTS search_vector tsvector
  GENERATED ALWAYS AS (
    to_tsvector(
      'simple',
      immutable_unaccent(
        coalesce("questionTextVi", '') || ' ' ||
        coalesce("questionTextEn", '') || ' ' ||
        coalesce("companyName", '')
      )
    )
  ) STORED;

CREATE INDEX IF NOT EXISTS idx_interview_questions_search_vector
  ON interview_questions USING GIN (search_vector);

-- Optional trigram index for partial substring matching (e.g., "reac" -> "React")
CREATE INDEX IF NOT EXISTS idx_interview_questions_search_trgm
  ON interview_questions USING GIN (
    immutable_unaccent(lower("questionTextVi" || ' ' || "questionTextEn")) gin_trgm_ops
  );
```

### 2. [P0] Filtering Directly by `discipline` or `role` Bypasses the Existing Composite Index
- **Current code:** `schema.prisma` defines only `@@index([industryGroup, discipline, role])`.
- **Impact at 100k:** Due to PostgreSQL B-Tree leftmost-prefix rules, selecting `role = frontend_developer` or `discipline = software_engineering` without `industryGroup` skips the index.
- **Fix:** Add standalone/sort-aligned indexes:

```prisma
@@index([discipline, practiceCount(sort: Desc), createdAt(sort: Desc), id(sort: Desc)])
@@index([role, practiceCount(sort: Desc), createdAt(sort: Desc), id(sort: Desc)])
```

### 3. [P1] Repeated `COUNT(*)` Queries on Every Page Turn
- **Current code:** `QuestionBankService.list()` runs `this.prisma.interviewQuestion.count({ where })` alongside `findMany` on every request.
- **Impact at 100k:** Counting rows across `OR` clauses (`taxonomy OR isGeneral`) can cost as much as fetching the page itself.
- **Fix:** Cache `total` (and optionally viewer-agnostic page results before mapping `isOwner` in memory) in **Redis 7** with a `30–60s` TTL keyed by a hash of the filter params and a global cache version key (`qb:ver`). Bump `qb:ver` on `POST / PATCH / DELETE /api/questions`.

### 4. [P1] Sort Tie-Breaker (`id DESC`) Not Covered by Composite Indexes
- **Current code:** `orderBy` uses `[{ practiceCount: "desc" }, { createdAt: "desc" }, { id: "desc" }]`, while indexes stop at `(practiceCount DESC, createdAt DESC)` and `(roundType, practiceCount DESC)`.
- **Impact at 100k:** When tens of thousands of questions share `practiceCount = 0`, PostgreSQL must perform extra in-memory sort work.
- **Fix:** Align composite indexes with the exact `orderBy` tuple:

```prisma
@@index([practiceCount(sort: Desc), createdAt(sort: Desc), id(sort: Desc)])
@@index([createdAt(sort: Desc), id(sort: Desc)])
@@index([roundType, practiceCount(sort: Desc), createdAt(sort: Desc), id(sort: Desc)])
@@index([roundType, createdAt(sort: Desc), id(sort: Desc)])
```

### 5. [P2] Deep `OFFSET` Cap & Frontend Transition UX
- Lower max `page` from `1000` to `250–500` (5,000–10,000 top results) when using numbered offset pagination, or adopt **keyset/cursor pagination** (`WHERE (practiceCount, createdAt, id) < ($1, $2, $3)`) for `Prev/Next` or infinite scroll.
- Keep search form submission (or debounce `300–400ms` if live search is added) and wrap `router.replace()` in React `useTransition` to display subtle loading feedback without layout shift.

## Verification Checklist After Implementing Indexes

1. Seed or generate 100k synthetic rows in a staging/local Postgres DB.
2. Run `EXPLAIN (ANALYZE, BUFFERS)` for:
   - Unfiltered page 1 (`popular` & `newest`)
   - Role-only filter (`role = 'frontend_developer'`, `includeGeneral = true`)
   - Unaccented Vietnamese search (`"phan trang"`)
3. Confirm index scans (`Bitmap Index Scan` / `Index Scan`) instead of `Seq Scan`, and target **< 20ms** query execution time.

## Upgrade Path Beyond 1,000,000 Rows (or Typo-Tolerant Faceted Search)

If the bank grows past ~1M rows or requires typo tolerance and live per-facet counts (like LeetCode/TopCV):
- Keep **PostgreSQL** as the source of truth.
- Add **Meilisearch** or **Typesense** (lightweight, strong Vietnamese + typo handling).
- Reuse the existing **BullMQ** queue to index `create / update / delete` mutations asynchronously.
