# Kế hoạch Triển khai Module 3 — Post-Interview Debrief

- **Dự án:** `AI-Job-Application-Interview` (`ai-career-os`)
- **Ngày lập kế hoạch:** 2026-12-22
- **Mục tiêu:** Cho phép ứng viên nhập lại các cặp **Câu hỏi thực tế + Câu trả lời thực tế** (+ ghi chú phản ứng của người phỏng vấn) sau khi đi phỏng vấn thật về. AI đối chiếu với CV + JD của hồ sơ để đánh giá `assessedLevel` (`JUNIOR | MID | SENIOR | LEAD`), điểm (`0–100`), `critique`, `redFlags`, `missingPoints`, và `goldenAnswer` (`< 200` từ, bám sát CV thật).
- **Nguyên tắc triển khai:** Cuốn chiếu 2 Chặng theo `AGENTS.md`, cân bằng giữa chuẩn production ở phần thời gian thực/voice và cấu trúc gọn gàng 1 đường thẳng ở tầng service/DB để dễ đọc và bảo trì.

---

## 1. Tóm tắt Quyết định Kiến trúc đã chốt

| Hạng mục | Thiết kế chốt |
| :--- | :--- |
| **Luồng chấm AI & Tiến độ** | **BullMQ (`debrief-evaluation`) + Redis Pub/Sub + SSE `GET /api/debriefs/:id/stream`** (có heartbeat 15s, cleanup subscriber an toàn, và nút `POST /api/debriefs/:id/retry` khi `FAILED`). |
| **Voice Transcribe** | Tách **`SpeechModule`** (`apps/api/src/modules/speech/`) dùng chung, refactor `InterviewModule` sang gọi `SpeechService`, và mở endpoint `POST /api/debriefs/transcribe`. |
| **Cấu trúc Backend** | Gọn 1 đường thẳng: `DebriefService` gọi trực tiếp `PrismaService` (không tách DB interface / Symbol DI tokens), bảo vệ endpoint bằng `JwtAuthGuard` + `RedisRateLimitGuard` (không gắn `IdempotencyInterceptor`, khóa nút Submit ở FE). |
| **Lưu nháp & Vòng đời** | Auto-save nháp cục bộ ở `localStorage` phía client theo `jobApplicationId`; Backend chỉ lưu khi bấm Submit, bất biến sau khi `COMPLETED`, cho phép `Retry` khi `FAILED`. |
| **Liên kết hồ sơ & Route** | **Bắt buộc** gắn với 1 `JobApplication` đã quét CV–JD (`jobApplicationId` non-null). Tạo mới tại `/scanner/[id]/debrief/new` (gọi `notFound()` nếu hồ sơ không tồn tại) và xem báo cáo tại `/debrief/[id]` (đồng bộ với `/interview/[id]`). |
| **Dữ liệu đối chiếu** | Dùng `cvTextSnapshot` (fallback `scannedCvText`) + `jdText`; **không** tự động thay đổi `JobApplication.status`. |
| **Chấm điểm & Giới hạn từ** | `overallScore` tính **deterministic** (`Math.round` trung bình cộng điểm từng câu); prompt ép `goldenAnswer <= 180` từ, Zod đặt biên mềm `<= 220` từ để tránh fail job oan. |

---

## 2. Chặng 1 — Shared Schema, Prisma Migration, `SpeechModule` & `DebriefModule`

### 2.1. Shared Contracts (`packages/shared`)
- [x] Tạo **`packages/shared/src/schemas/debrief.schema.ts`** và export qua `packages/shared/src/index.ts`:
  - Hằng số:
    - `ASSESSED_LEVELS = ["JUNIOR", "MID", "SENIOR", "LEAD"] as const`
    - `DEBRIEF_STATUSES = ["PENDING", "PROCESSING", "COMPLETED", "FAILED"] as const`
    - `DEBRIEF_MIN_ITEMS = 1`, `DEBRIEF_MAX_ITEMS = 20`, `DEBRIEF_WEAK_SCORE_THRESHOLD = 70`
    - `DEBRIEF_GOLDEN_ANSWER_TARGET_WORDS = 180`, `DEBRIEF_GOLDEN_ANSWER_MAX_WORDS = 220`
  - Helper `sanitizedText(min, max)` tự động loại bỏ NUL byte (`\u0000`) và `.trim()`.
  - Helper `countWords(text)` hỗ trợ đếm từ cho cả tiếng Anh và tiếng Việt.
  - `createDebriefSchema`: `jobApplicationId`, `roundType` (tái sử dụng `interviewRoundTypeSchema`), `language?` (`EN | VI`), `interviewDate?`, `items` (`1..20` cặp `{ question, candidateAnswer, interviewerReaction? }`).
  - `debriefItemAiOutputSchema` & `debriefAiOutputSchema`: `assessedLevel`, `summary`, và mảng `items[]` gồm `orderIndex`, `score` (`0..100`), `assessedLevel`, `critique`, `redFlags[]`, `missingPoints[]`, `goldenAnswer` (`countWords <= 220`).
  - DTOs & SSE event types: `DebriefSummaryDto`, `DebriefDetailDto`, `DebriefStreamEvent` (`status` | `completed` | `failed` | `heartbeat`).
- [x] Viết unit test `packages/shared/src/schemas/__tests__/debrief.schema.test.ts`.

### 2.2. Database & Migration (`apps/api/prisma/schema.prisma`)
- [x] Thêm enum `AssessedLevel` (`JUNIOR`, `MID`, `SENIOR`, `LEAD`) và `DebriefStatus` (`PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`).
- [x] Thêm quan hệ `debriefs InterviewDebrief[]` vào model `User` và `JobApplication`.
- [x] Thêm model **`InterviewDebrief`** (`@@map("interview_debriefs")`):
  - Cột: `id`, `userId`, `jobApplicationId`, `roundType`, `language`, `interviewDate`, `status`, `overallScore`, `assessedLevel`, `summary`, `errorMessage`, `provider`, `createdAt`, `updatedAt`.
  - Index: `@@index([userId, jobApplicationId])`, `@@index([jobApplicationId, status])`.
- [x] Thêm model **`DebriefItem`** (`@@map("debrief_items")`):
  - Cột: `id`, `debriefId`, `orderIndex`, `question`, `candidateAnswer`, `interviewerReaction`, `score`, `assessedLevel`, `critique`, `redFlagsJson`, `missingPointsJson`, `goldenAnswer`, `createdAt`, `updatedAt`.
  - Ràng buộc & Index: `@@unique([debriefId, orderIndex])`.
- [x] Chạy `pnpm db:validate` và tạo migration `add_post_interview_debrief`.

### 2.3. Tách `SpeechModule` & Cập nhật `InterviewModule` (`apps/api/src/modules/speech/`)
- [x] Tạo `apps/api/src/modules/speech/speech.service.ts`: gom toàn bộ logic Gemini audio transcription (validate MIME/size, gọi `@google/genai`, API key/model fallback, chế độ `mock`) qua phương thức `transcribeAudio({ buffer, mimeType, language })`.
- [x] Tạo `apps/api/src/modules/speech/speech.module.ts` và đăng ký vào `AppModule`.
- [x] Refactor `InterviewModule`: import `SpeechModule` và chuyển luồng `POST /api/interviews/:id/transcribe` sang gọi `SpeechService`.
- [x] Viết `speech.service.test.ts` và chạy lại toàn bộ test của `InterviewModule` để đảm bảo không hồi quy.

### 2.4. `DebriefModule` (`apps/api/src/modules/debrief/` — 6 file gọn)
- [x] **`debrief-prompts.ts`**:
  - Hàm `escapeXml` escape đầy đủ `&`, `<`, `>`, `"`, `'` cho mọi dữ liệu người dùng (`companyName`, `jobTitle`, `cvText`, `jdText`, `question`, `candidateAnswer`, `interviewerReaction`) — không nội suy thô vào `systemInstruction`.
  - Khóa ngôn ngữ theo `EN`/`VI`, giữ nguyên `orderIndex`, chấm `score` rõ ràng (`< 70` cần cải thiện), và ép `goldenAnswer <= 180` từ bám sát số liệu thật trong CV.
- [x] **`debrief-ai.provider.ts`**:
  - Hỗ trợ `AI_PROVIDER_MODE=gemini` (`@google/genai` Interactions JSON Schema đã strip `$schema`) và `AI_PROVIDER_MODE=mock`.
  - Quản lý tổng `deadline = Date.now() + totalBudgetMs` cho chuỗi fallback (trừ thời gian đã trôi qua trước mỗi lần thử) và kiểm tra phản hồi `incomplete` / `finishReason` bất thường trước khi parse.
- [x] **`debrief.processor.ts`** (BullMQ Worker cho queue `debrief-evaluation`):
  - Cập nhật `status = "PROCESSING"` -> publish sự kiện Redis Pub/Sub `debrief:events:<id>` (`type: "status"`).
  - Lấy `cvSource = application.cvTextSnapshot.trim() || application.scannedCvText`, gọi `debriefAiProvider.evaluate(...)`.
  - Tính `overallScore = Math.round(sum(item.score) / items.length)` **deterministic**.
  - Cập nhật `InterviewDebrief` (`COMPLETED`) và từng `DebriefItem` trong 1 `prisma.$transaction`, sau đó publish `type: "completed"`.
  - Nếu thất bại -> lưu `status = "FAILED"` + `errorMessage` và publish `type: "failed"`.
- [x] **`debrief.service.ts`** (gọi thẳng `PrismaService`, `@InjectQueue`, `RedisService`, `SpeechService`):
  - `create(userId, dto)`: xác thực quyền sở hữu `jobApplicationId`, lưu `InterviewDebrief` (`PENDING`) + `DebriefItem[]` trong transaction, đẩy job `debrief_<id>` vào BullMQ, trả `{ debrief }`. *(Không thay đổi `JobApplication.status`.)*
  - `listByApplication(userId, jobApplicationId)`: trả danh sách debrief mới nhất trước kèm `weakItemCount` (`score < 70`).
  - `getById(userId, id)`: trả chi tiết debrief kèm `items` sắp xếp theo `orderIndex ASC` (dùng `relationLoadStrategy: "join"` + selective `select`).
  - `retry(userId, id)`: chỉ cho phép khi `status === "FAILED"`, đặt lại `PENDING`, xóa `errorMessage`, enqueue lại job.
  - `delete(userId, id)`: xóa debrief thuộc sở hữu user.
  - `transcribeAudio(file, language)`: ủy quyền sang `SpeechService`.
  - `subscribeDebriefEvents(userId, debriefId, onEvent, signal)`: kiểm tra DB trước khi subscribe (tránh race condition nếu job đã xong), gửi `heartbeat` mỗi 15s, cleanup subscriber an toàn (`removeAllListeners()` + `Promise.race([unsubscribe + quit, 1_500ms])` + fallback `disconnect()`).
- [x] **`debrief.controller.ts`** (`@UseGuards(JwtAuthGuard, RedisRateLimitGuard)`):
  - `POST /api/debriefs` (`202 Accepted`)
  - `GET /api/debriefs?jobApplicationId=...`
  - `GET /api/debriefs/:id`
  - `GET /api/debriefs/:id/stream` (SSE)
  - `POST /api/debriefs/:id/retry` (`202 Accepted`)
  - `DELETE /api/debriefs/:id` (`204 No Content`)
  - `POST /api/debriefs/transcribe` (multipart `file` + `language`)
- [x] **`debrief.module.ts`**: Import `SpeechModule`, đăng ký queue `debrief-evaluation`, thêm vào `AppModule`.
- [x] Viết unit tests: `debrief-prompts.test.ts`, `debrief-ai.provider.test.ts`, `debrief.processor.test.ts`, `debrief.service.test.ts`, `debrief.controller.test.ts`.

### 2.5. Lưu ý Edge Cases cần xử lý trong Chặng 1
- [x] **Chống cắt cụt `MAX_TOKENS` với 15–20 câu:** Đặt `maxOutputTokens` đủ rộng trong `debrief-ai.provider.ts` (hoặc tự động chia batch khi `items.length > 10`) để JSON đầu ra không bị cắt cụt.
- [x] **Xóa Debrief khi job đang chạy:** Trong `debrief.processor.ts`, bắt lỗi Prisma `P2025` (record not found) nếu user đã gọi `DELETE /api/debriefs/:id` trong lúc worker đang `PROCESSING` để dừng job sạch sẽ, không retry vô ích.
- [x] **Chuẩn hóa `interviewDate` không lệch múi giờ:** Validate định dạng date-only `YYYY-MM-DD` (lưu `T00:00:00.000Z` và hiển thị theo date-only) để tránh lệch 1 ngày ở múi giờ `+07:00`.

---

## 3. Chặng 2 — BFF Proxy & Giao diện `features/debrief` (`apps/web`)

### 3.1. BFF Proxy & Route Protection
- [x] `apps/web/src/lib/api-proxy.ts`: thêm `"/api/debriefs"` vào `ALLOWED_PROXY_PREFIXES` (hỗ trợ sẵn unbuffered SSE và `multipart/form-data`).
- [x] `apps/web/src/proxy.ts` & `apps/web/src/lib/proxy-logic.ts`: thêm `"/debrief/:path*"` và `"/api/debriefs/:path*"`.
- [x] Cập nhật `api-proxy.test.ts` và `proxy-logic.test.ts`.

### 3.2. UI & Hooks (`apps/web/src/features/debrief/`)
- [x] **`DebriefHistoryCard.tsx`** gắn vào `/scanner/[id]` (`PowerEditWorkspace`):
  - Server component `/scanner/[id]/page.tsx` gọi song song `/api/debriefs?jobApplicationId=<id>`.
  - Nút **"+ New Post-Interview Debrief"** trỏ sang `/scanner/[id]/debrief/new` và danh sách lịch sử debrief (vòng, level, điểm tổng, số câu `< 70`, trạng thái).
- [x] **`DebriefForm.tsx`** tại `/scanner/[id]/debrief/new`:
  - Server component kiểm tra hồ sơ `[id]` thuộc về user (nếu API trả `404` -> `notFound()`, giống `/scanner/[id]/page.tsx`).
  - Chọn `roundType`, `language` (mặc định theo hồ sơ), `interviewDate?`.
  - Form động `1..20` cặp Q&A (`question`, `candidateAnswer`, `interviewerReaction?`), cho phép thêm/xóa/sắp xếp.
  - **Auto-draft `localStorage`** theo key `career-os:debrief-draft:<jobApplicationId>`, tự xóa khi Submit thành công.
  - **`use-debrief-voice.ts`**: tái sử dụng `MediaRecorder` + `VoiceWaveformBar`, gửi audio lên `POST /api/debriefs/transcribe` qua `apiFetch` (tự động refresh token khi `401`).
  - Khóa nút khi đang gửi (`isSubmitting`), nhận `202` và chuyển thẳng sang `/debrief/[id]`.
- [x] **`DebriefReportView.tsx`** & **`use-debrief-sse.ts`** tại `/debrief/[id]`:
  - Trạng thái `PENDING` / `PROCESSING`: mở SSE `GET /api/debriefs/:id/stream` (tái sử dụng `sse-parser.ts`) để hiển thị tiến độ trực tiếp và tự chuyển sang báo cáo khi nhận `completed`.
  - Trạng thái `FAILED`: hiển thị lỗi + nút **Retry** gọi `POST /api/debriefs/:id/retry` và kết nối lại SSE.
  - Trạng thái `COMPLETED`: hiển thị `assessedLevel` badge, `overallScore/100`, `summary`, bộ lọc **Tất cả | Cần ôn lại (`< 70` điểm)**, phân tích từng câu (màu cảnh báo `< 50` đỏ / `50–69` vàng / `>= 70` xanh, `redFlags`, `missingPoints`, `critique`), hộp **Golden Answer** có nút **Copy**, nút xóa debrief và quay lại `/scanner/[id]`.
- [x] Unit tests frontend: `use-debrief-sse.test.ts` và `debrief-draft-storage.test.ts`.

---

## 4. Cổng Kiểm chứng

### Cuối Chặng 1
```bash
pnpm db:validate
pnpm db:migrate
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
- Kiểm thử E2E trên `http://localhost:3000`: nhập nháp Q&A -> reload kiểm tra khôi phục từ `localStorage` -> thử nhập giọng nói qua `/api/debriefs/transcribe` -> Submit -> theo dõi SSE `PROCESSING -> COMPLETED` -> lọc câu `< 70` -> copy Golden Answer -> kiểm tra nhánh `FAILED -> Retry`.
