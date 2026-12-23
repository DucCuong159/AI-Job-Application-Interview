# Kế hoạch Triển khai Module 4 — Interview Prep Vault & Public Interview Guides

- **Dự án:** `AI-Job-Application-Interview` (`ai-career-os`)
- **Ngày lập kế hoạch:** 2026-12-22
- **Mục tiêu:** Hoàn thiện chu trình khép kín của hệ thống với 2 phân hệ:
  1. **Interview Prep Vault (`/vault`):** Bản tổng hợp phỏng vấn đa hồ sơ (cho phép chọn gộp 1 hoặc nhiều `JobApplication` cùng vị trí/ngành), tự động hợp nhất câu hỏi từ **Module 3 (Post-Interview Debrief)** và **Module 2 (Mock Interview Scorecard)** kèm từ khóa JD (`jdKeywords` / `missingKeywords`) và số liệu định lượng từ CV, cho phép lọc `weak | all`, tick chọn câu và xuất **PDF đa trang A4** bằng `@react-pdf/renderer` lazy-load qua `next/dynamic(..., { ssr: false })`.
  2. **Public Interview Guides (`/interview-guides` & `/interview-guides/[slug]`):** Cẩm nang phỏng vấn công khai đa ngành nghề đọc từ PostgreSQL (`GuideTopic`, seed idempotent 7 ngành cốt lõi), dùng **Next.js 16 ISR** (`generateStaticParams` + `revalidate = 3600` + `generateMetadata` + `sitemap.ts`).
- **Nguyên tắc triển khai:** Cuốn chiếu 2 Chặng theo `AGENTS.md`, tối ưu **YAGNI + DRY**, cấu trúc 1 đường thẳng dễ đọc, dễ trace và **không cài thêm thư viện ngoài** (tận dụng toàn bộ stack sẵn có: Prisma 6, Zod, NestJS 11, Next.js 16, `@react-pdf/renderer`, Tailwind/shadcn).

---

## 1. Tóm tắt Quyết định Kiến trúc đã chốt

| Hạng mục | Thiết kế chốt | Lý do (YAGNI / DRY / Dễ trace) |
| :--- | :--- | :--- |
| **Route & Phạm vi Vault** | Trang độc lập **`/vault`** (hỗ trợ `?applicationIds=id1,id2` khi đi từ `/scanner/[id]` hoặc `/debrief/[id]`). | Hỗ trợ gộp nhiều hồ sơ `CV–JD Match` cùng vị trí thay vì khóa cứng vào 1 `[id]`. |
| **Nguồn dữ liệu & Phạm vi câu** | Gộp **Debrief (Module 3)** + **Mock Scorecard (Module 2)** + **JD Keywords & CV Metrics (Module 1)**; hỗ trợ `scope=weak\|all` (mặc định `weak`: Debrief `< 70` + Mock `WEAK/ADEQUATE`). | Hữu ích ngay cả khi mới luyện Mock; bật `all` để gom toàn bộ bộ câu hỏi thực tế cùng vị trí. |
| **Backend Vault** | Đặt endpoint **`GET /api/debriefs/vault`** ngay trong **`DebriefModule`** + tách pure helper `debrief-vault.ts` (không tạo thêm `VaultModule`). | Tránh boilerplate cho 1 endpoint read-only; giữ đúng cây thư mục gốc `modules/{auth,scans,interview,debrief,guides}`. |
| **Xuất PDF đa trang A4** | Dùng `@react-pdf/renderer` đa trang (`wrap={false}` trên từng block Q&A, footer `Page X / Y`, không cắt cụt `goldenAnswer`), nạp qua **`next/dynamic(..., { ssr: false })`**. | Giữ trọn nội dung ôn tập, tách hoàn toàn `@react-pdf/renderer` khỏi main bundle để chứng minh trong `@next/bundle-analyzer`. |
| **DRY Font PDF** | Tách `ensurePdfFontsRegistered()` ra **`apps/web/src/lib/pdf-fonts.ts`** dùng chung cho `CvPdfDocument.tsx` (Module 1) và `VaultPdfDocument.tsx` (Module 4). | Một nguồn duy nhất đăng ký font tiếng Việt (`Be Vietnam Pro`, `Roboto`, `Tinos`), không lặp code. |
| **Public Guides & ISR** | `GuideTopic` read-only từ PostgreSQL (`prisma/seed.ts` upsert 7 ngành); `apps/api/src/modules/guides/` public + `apps/web` gọi qua `API_INTERNAL_URL` với `revalidate = 3600`, `dynamicParams = true`, và `generateStaticParams` có timeout 3s + fallback `[]`. | Không đẻ Admin CRUD thừa (YAGNI); giữ ranh giới monorepo sạch (`apps/web` không cài Prisma); `pnpm build` / Docker build offline không bao giờ lỗi. |

---

## 2. Chặng 1 — Shared Contracts, Prisma Migration, `DebriefVault` & `GuidesModule`

### 2.1. Shared Contracts (`packages/shared`)
- [ ] Tạo **`packages/shared/src/schemas/vault.schema.ts`**:
  - Hằng số:
    - `VAULT_MAX_APPLICATIONS = 20`
    - `VAULT_MAX_KEYWORDS = 24`
    - `VAULT_MAX_CV_METRICS = 10`
    - `VAULT_SCOPES = ["weak", "all"] as const`
  - Query schema `vaultQuerySchema`:
    - `jobApplicationIds`: optional chuỗi ID phân tách bằng dấu phẩy (tự trim, lọc rỗng, tối đa `20` ID).
    - `scope`: `z.enum(VAULT_SCOPES).default("weak")`.
  - Pure helper **`extractCvMetricHighlights(cvTexts: readonly string[], limit?: number): string[]`**:
    - Tách các dòng/bullet có chứa số liệu định lượng (`%`, `$`, `VND`, `ms`, `s`, `x`, `K/M/B`, hoặc con số đi kèm đơn vị/từ khóa tác động), bỏ markdown thừa bằng `stripMarkdown`, khử trùng lặp case-insensitive, trả tối đa `limit` dòng (mặc định `10`).
  - DTOs:
    - `VaultApplicationOptionDto`: `id`, `companyName`, `jobTitle`, `industry`, `language`, `matchScore`, `debriefCount`, `mockCount`, `weakItemCount`.
    - `VaultQuestionItemDto`: `id`, `jobApplicationId`, `companyName`, `jobTitle`, `roundType`, `source` (`"DEBRIEF" | "MOCK_INTERVIEW"`), `question`, `candidateAnswer`, `score` (`number | null`), `assessment` (`"CRITICAL" | "WEAK" | "ADEQUATE" | "STRONG"`), `critique`, `redFlags` (`string[]`), `missingPoints` (`string[]`), `goldenAnswer` (`string | null`), `createdAt`.
    - `InterviewVaultDto`: `scope`, `selectedApplicationIds`, `availableApplications` (`VaultApplicationOptionDto[]`), `jdKeywords` (`string[]`), `missingKeywords` (`string[]`), `cvMetricHighlights` (`string[]`), `items` (`VaultQuestionItemDto[]`), `stats` (`totalItems`, `debriefItems`, `mockItems`, `criticalCount`, `weakCount`).
- [ ] Tạo **`packages/shared/src/schemas/guide.schema.ts`**:
  - `guideListQuerySchema`: `{ industry?, language?, q? }` (tái sử dụng `INDUSTRIES` và `interviewLanguageSchema`).
  - `guideConceptSchema`: `{ title, explanation }`.
  - `guideQuestionSampleSchema`: `{ question, whatInterviewerTests, strongAnswerOutline, commonPitfall }`.
  - `GuideTopicSummaryDto`: `id`, `slug`, `industry`, `language`, `title`, `summary`, `readingTimeMin`, `difficulty`, `updatedAt`.
  - `GuideTopicDetailDto` (extends Summary): `seoTitle`, `seoDescription`, `keyConcepts`, `commonQuestions`, `redFlags`, `preInterviewChecklist`.
- [ ] Export cả 2 file qua `packages/shared/src/index.ts`.
- [ ] Viết unit tests:
  - `packages/shared/src/schemas/__tests__/vault.schema.test.ts` (test `vaultQuerySchema` và `extractCvMetricHighlights` cho cả EN & VI).
  - `packages/shared/src/schemas/__tests__/guide.schema.test.ts`.

### 2.2. Database & Seed (`apps/api/prisma`)
- [ ] Thêm model **`GuideTopic`** (`@@map("guide_topics")`) vào `apps/api/prisma/schema.prisma`:
  - Cột: `id` (`String @id @default(cuid())`), `slug` (`String @unique`), `industry` (`Industry`), `language` (`JobLanguage @default(VI)`), `title` (`String`), `summary` (`String @db.Text`), `seoTitle` (`String`), `seoDescription` (`String`), `readingTimeMin` (`Int @default(8)`), `difficulty` (`String @default("ALL_LEVELS")`), `keyConceptsJson` (`Json`), `commonQuestionsJson` (`Json`), `redFlagsJson` (`Json`), `checklistJson` (`Json`), `published` (`Boolean @default(true)`), `sortOrder` (`Int @default(0)`), `createdAt`, `updatedAt`.
  - Index: `@@index([industry, published, sortOrder])`, `@@index([published, language])`.
- [ ] Chạy `pnpm db:validate` và tạo migration `add_module4_guide_topics`.
- [ ] Cập nhật **`apps/api/prisma/seed.ts`**:
  - Tách dữ liệu seed cẩm nang sang file `apps/api/prisma/seed-guides.ts` để `seed.ts` gọn và dễ đọc.
  - Upsert idempotent (`where: { slug }`) **7 bài cẩm nang chất lượng** phủ đủ 7 ngành cốt lõi:
    1. `software-engineering-frontend-system-design` (`SOFTWARE_ENGINEERING`)
    2. `marketing-growth-performance-metrics` (`MARKETING`)
    3. `sales-b2b-discovery-objection-handling` (`SALES`)
    4. `finance-fpna-modeling-variance` (`FINANCE`)
    5. `product-management-prioritization-metrics` (`PRODUCT`)
    6. `hr-talent-acquisition-business-partnering` (`HR`)
    7. `operations-supply-chain-process-kpi` (`OPERATIONS`)

### 2.3. Backend Interview Vault trong `DebriefModule` (`apps/api/src/modules/debrief/`)
- [ ] Tạo pure helper **`debrief-vault.ts`**:
  - Hàm `buildInterviewVault(params)`: thuần logic biến đổi dữ liệu (không đụng DB), dễ trace & test độc lập:
    - Hợp nhất `DebriefItem` và `InterviewScorecard.payload.evidence` (parse an toàn qua `interviewScorecardSchema.safeParse`).
    - Phân loại `assessment`: Debrief `< 50` -> `CRITICAL`, `50–69` -> `WEAK`, `>= 70` -> `STRONG`; Mock giữ nguyên `WEAK | ADEQUATE | STRONG`.
    - Lọc theo `scope`: `weak` chỉ giữ `CRITICAL | WEAK | ADEQUATE`; `all` giữ toàn bộ.
    - Sắp xếp ưu tiên: `CRITICAL` -> `WEAK` -> `ADEQUATE` -> `STRONG`, cùng mức ưu tiên `DEBRIEF` trước `MOCK_INTERVIEW`, rồi theo `score ASC`.
    - Khử trùng lặp `jdKeywords`, `missingKeywords` (ưu tiên xuất hiện ở nhiều hồ sơ trước) và gọi `extractCvMetricHighlights` từ `cvTextSnapshot || scannedCvText`.
- [ ] Bổ sung method `getVault(userId, query)` vào **`debrief.service.ts`**:
  - Query 1: lấy danh sách `availableApplications` của user (lightweight `select`, `take: 50`, `orderBy: { updatedAt: "desc" }`) để UI luôn có đủ checkbox chọn hồ sơ.
  - Xác định `selectedApplicationIds`: nếu user truyền `jobApplicationIds` thì lọc giữ các ID thuộc sở hữu user; nếu không truyền thì mặc định lấy tất cả hồ sơ của user (tối đa `VAULT_MAX_APPLICATIONS`).
  - Query 2 (`relationLoadStrategy: "join"`, selective `select`): lấy chi tiết `scanResult`, `debriefs` (`status: "COMPLETED"`, nếu `scope === "weak"` thì lọc `items: { where: { score: { lt: 70 } } }` ăn trực tiếp vào `@@index([debriefId, score])`), và `interviewSessions` (`status: "COMPLETED"`, `scorecard.payload`).
- [ ] Thêm endpoint **`GET /api/debriefs/vault`** vào **`debrief.controller.ts`** *(lưu ý đặt route `@Get("vault")` **phía trên** `@Get(":id")` trong NestJS để không bị `:id` nuốt mất!)*:
  - Query validated bằng `ZodValidationPipe(vaultQuerySchema)`.
  - Trả `{ vault }`.
- [ ] Viết unit tests: `debrief-vault.test.ts` và bổ sung test case cho `debrief.service.test.ts` & `debrief.controller.test.ts`.

### 2.4. Backend `GuidesModule` (`apps/api/src/modules/guides/` — 3 file gọn)
- [ ] **`guides.service.ts`** (gọi thẳng `PrismaService`):
  - `listPublished(query)`: lọc `published: true`, hỗ trợ `industry`, `language`, `q` (`title` / `summary` case-insensitive), `orderBy: [{ sortOrder: "asc" }, { updatedAt: "desc" }]`.
  - `listPublishedSlugs()`: chỉ `select: { slug: true, updatedAt: true }` cho `generateStaticParams` và `sitemap.ts`.
  - `getBySlug(slug)`: tìm `where: { slug, published: true }`, parse JSON columns an toàn qua Zod, ném `GuidesServiceError("GUIDE_NOT_FOUND", "Interview guide not found", 404)` nếu không tồn tại.
- [ ] **`guides.controller.ts`** (**Public** — không gắn `JwtAuthGuard`, gắn `@UseGuards(RedisRateLimitGuard)` + `@Header("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400")`):
  - `GET /api/guides` -> `{ guides }`
  - `GET /api/guides/slugs` -> `{ slugs }`
  - `GET /api/guides/:slug` -> `{ guide }`
- [ ] **`guides.module.ts`**: đăng ký vào `AppModule`.
- [ ] Viết unit tests: `guides.service.test.ts`, `guides.controller.test.ts`.

### 2.5. Lưu ý Edge Cases Chặng 1
- [ ] **Thứ tự route NestJS:** `@Get("vault")` phải đứng trước `@Get(":id")` trong `DebriefController`; `@Get("slugs")` phải đứng trước `@Get(":slug")` trong `GuidesController`.
- [ ] **ID không thuộc user hoặc không tồn tại:** Nếu user truyền `?jobApplicationIds=invalid_id`, lọc an toàn theo `userId` (trả `items: []` thay vì rò rỉ dữ liệu user khác).
- [ ] **Payload `InterviewScorecard` cũ hoặc lỗi định dạng:** Dùng `interviewScorecardSchema.safeParse` và bỏ qua phần tử lỗi thay vì làm sập toàn bộ Vault.

---

## 3. Chặng 2 — BFF Proxy, Interview Prep Vault UI/PDF & Public Guides ISR (`apps/web`)

### 3.1. BFF Proxy, Route Protection & DRY PDF Fonts
- [ ] `apps/web/src/lib/api-proxy.ts`: thêm `"/api/guides"` vào `ALLOWED_PROXY_PREFIXES` (`"/api/debriefs"` đã có sẵn, tự động cover `/api/debriefs/vault`). Cho phép pass-through `Cache-Control` khi phản hồi từ `/api/guides` có header cache công khai.
- [ ] `apps/web/src/proxy.ts` & `apps/web/src/lib/proxy-logic.ts`:
  - Thêm `"/vault/:path*"` vào `PROTECTED_SSR_PREFIXES` và matcher.
  - **Không** thêm `/interview-guides` hay `/api/guides` vào danh sách protected (giữ public cho SEO/ISR).
- [ ] Cập nhật `api-proxy.test.ts` và `proxy-logic.test.ts`.
- [ ] **DRY PDF Fonts:** Tách `ensurePdfFontsRegistered()` từ `CvPdfDocument.tsx` ra **`apps/web/src/lib/pdf-fonts.ts`** và import dùng chung cho cả `CvPdfDocument.tsx` và `VaultPdfDocument.tsx`.

### 3.2. Phân hệ Interview Prep Vault (`apps/web/src/features/debrief/` hoặc `apps/web/src/features/vault/`)
*(Đặt tại `apps/web/src/features/vault/` để tách biệt gọn khỏi form/report của từng buổi Debrief, dễ trace theo route `/vault`.)*
- [ ] **Route `/vault/page.tsx`** (`apps/web/src/app/(dashboard)/vault/page.tsx`):
  - Server Component đọc `await searchParams` (`applicationIds`, `scope`), gọi `serverApiFetch("/api/debriefs/vault?...")`, xử lý `401 -> redirect("/login")`.
- [ ] **Điểm vào (Entry Points):**
  - Thêm nút **"Interview Vault"** trên header `/dashboard/page.tsx`.
  - Thêm nút **"Mở trong Vault"** trên `PowerEditWorkspace.tsx` (`/scanner/[id]`) và `DebriefReportView.tsx` (`/debrief/[id]`) trỏ sang `/vault?applicationIds=<jobApplicationId>`.
- [ ] **`VaultWorkspace.tsx`:**
  - **Thanh chọn nhiều hồ sơ (`ApplicationSelector`):** Checkbox chọn 1 hoặc nhiều `JobApplication` + nút chọn nhanh *"Tất cả"*, *"Cùng ngành"* (chọn nhanh các hồ sơ có chung `industry`) -> gọi lại `/api/debriefs/vault` qua `apiFetch` và đồng bộ URL query.
  - **Bộ lọc nhanh:** Toggle `Chỉ câu yếu (< 70 & Mock WEAK/ADEQUATE)` vs `Tất cả câu`, lọc theo nguồn (`All | Debrief | Mock`), lọc theo vòng phỏng vấn (`R1–R4`).
  - **Khối tóm tắt ôn gấp:** Hiển thị tổng hợp `JD Keywords`, `Missing Keywords` (nổi bật) và `CV Metric Highlights` (có thể bật/tắt đưa vào PDF).
  - **Danh sách câu hỏi có checkbox chọn in:** Mỗi card hiển thị tên công ty/vị trí, vòng, badge nguồn & mức độ (`CRITICAL` đỏ / `WEAK` vàng / `ADEQUATE` cam / `STRONG` xanh), `question`, `redFlags`, `critique`, `goldenAnswer` (có nút Copy), cùng nút *"Chọn tất cả / Bỏ chọn tất cả"*.
- [ ] **Lazy-load PDF Export (`VaultPdfExportButton.tsx` + `VaultPdfDocument.tsx`):**
  - Nạp `VaultPdfExportButton` trong `VaultWorkspace.tsx` bằng **`next/dynamic(() => import("./VaultPdfExportButton"), { ssr: false })`** (kèm fallback skeleton button) để `@react-pdf/renderer` tách hẳn sang async chunk.
  - `VaultPdfDocument.tsx`: xuất **PDF đa trang A4** (`size="A4"`, font `Be Vietnam Pro` từ `pdf-fonts.ts`):
    - Trang đầu: tiêu đề *"Interview Prep Vault"*, danh sách vị trí/công ty đã gộp, ngày xuất, khối `JD & Missing Keywords` + `CV Metric Highlights`.
    - Các khối Q&A đã chọn: bọc `<View wrap={false}>` để không bao giờ bị cắt đôi câu giữa 2 trang, hiển thị đủ `Question`, `Company / Round / Badge`, `Red Flags`, và trọn vẹn `Golden Answer`.
    - Footer cố định (`fixed`): tên tài liệu + số trang `Page {pageNumber} / {totalPages}`.

### 3.3. Phân hệ Public Interview Guides (`apps/web/src/features/guides/` & `apps/web/src/app/interview-guides/`)
- [ ] **`apps/web/src/features/guides/lib/guides-api.ts`:**
  - Server-only fetch gọi `API_INTERNAL_URL` với `{ next: { revalidate: 3600 } }`:
    - `fetchPublicGuides()`
    - `fetchPublicGuideSlugs()` (dùng `AbortSignal.timeout(3000)` + `catch` trả `[]` để build offline không lỗi)
    - `fetchPublicGuideBySlug(slug)` (trả `null` khi `404`)
- [ ] **Route `/interview-guides/page.tsx`** (`export const revalidate = 3600`):
  - Metadata SEO tĩnh + component `GuideCatalog.tsx` lọc theo ngành (`Industry` tabs) và tìm kiếm từ khóa phía client.
- [ ] **Route `/interview-guides/[slug]/page.tsx`:**
  - `export const revalidate = 3600;`
  - `export const dynamicParams = true;`
  - `generateStaticParams()` gọi `fetchPublicGuideSlugs()`.
  - `generateMetadata({ params })` sinh `title`, `description`, `openGraph`, `alternates.canonical`.
  - Gọi `fetchPublicGuideBySlug(slug)` -> nếu `null` gọi `notFound()`.
  - Component `GuideDetailView.tsx`: mục lục nhanh, *Key Concepts*, *Câu hỏi phỏng vấn mẫu* (mục đích người hỏi, dàn ý trả lời, bẫy cần tránh), *Red Flags theo ngành*, *Checklist trước giờ phỏng vấn*, và CTA *"Luyện Mock Interview với AI"* trỏ về `/dashboard`.
- [ ] **SEO & Điều hướng:**
  - Tạo **`apps/web/src/app/sitemap.ts`** sinh URL `/interview-guides` và tất cả `/interview-guides/[slug]`.
  - Gắn link **"Interview Guides"** trên header trang chủ/dashboard.
- [ ] Unit tests frontend: `vault-selection.test.ts` (chọn/bỏ chọn câu & lọc đa hồ sơ) và `guides-api.test.ts` (fallback an toàn khi API offline).

---

## 4. Cổng Kiểm chứng

### Cuối Chặng 1
```bash
pnpm db:validate
pnpm db:migrate
pnpm db:seed
pnpm typecheck
pnpm lint
pnpm test
```

### Cuối Chặng 2
```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```
- Xác nhận trong output `pnpm build`: `/interview-guides/[slug]` được đánh dấu **ISR (`1h`)** và `@react-pdf/renderer` chỉ nằm trong chunk lazy-load của `VaultPdfExportButton`.
- Kiểm thử E2E trên `http://localhost:3000`:
  1. Mở `/vault` -> chọn gộp 2+ hồ sơ -> đổi qua lại `scope=weak` và `scope=all` -> tick chọn câu -> tải PDF đa trang A4 kiểm tra tiếng Việt, ngắt trang sạch (`wrap={false}`), số trang footer.
  2. Mở `/interview-guides` ở cửa sổ ẩn danh (chưa login) -> lọc theo ngành -> vào `/interview-guides/[slug]` kiểm tra SEO metadata (`<title>`, `meta description`, `og:title`) và `/sitemap.xml`.

---

## 5. 5 Điểm Nhấn Kiến Trúc Dễ Trả Lời Khi Phỏng Vấn Tech Lead

1. **Chống N+1 khi gộp nhiều hồ sơ (`/api/debriefs/vault`):** Dùng Prisma `relationLoadStrategy: "join"` + selective `select` + tận dụng composite index `@@index([debriefId, score])` để lọc câu `< 70` ngay tại tầng PostgreSQL.
2. **Tách pure logic khỏi DB/UI (`debrief-vault.ts` & `extractCvMetricHighlights`):** Toàn bộ logic gộp, xếp hạng ưu tiên, khử trùng từ khóa đều là pure functions -> dễ đọc, dễ trace luồng dữ liệu và unit test chạy trong vài mili-giây không cần mock DB.
3. **DRY + Bundle Optimization cho PDF:** Tách `pdf-fonts.ts` dùng chung giữa Module 1 & Module 4; dùng `next/dynamic(..., { ssr: false })` tách `@react-pdf/renderer` (~vài trăm KB) ra khỏi bundle trang chính để bảo vệ LCP/INP.
4. **Next.js 16 ISR an toàn cho CI/Docker:** Kết hợp `generateStaticParams` + `revalidate = 3600` + `dynamicParams = true` + timeout/fallback `[]` giúp trang `/interview-guides/[slug]` vừa đạt tốc độ tĩnh + SEO tối đa, vừa không làm gãy Docker build khi API chưa chạy.
5. **Ranh giới bảo mật rõ ràng tại `src/proxy.ts`:** Bảo vệ `/vault` và `/api/debriefs/vault` bằng JWT cookie, đồng thời giữ `/interview-guides` và `/api/guides` công khai kèm `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400`.
