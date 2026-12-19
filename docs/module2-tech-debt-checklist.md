# Module 2 — Danh sách Nợ Kỹ Thuật & Bản Vá Cần Xử Lý

- **Dự án:** `AI-Job-Application-Interview` (`ai-career-os`)
- **Phạm vi rà soát:** PR `#38` (Backend Engine, SSE, Hints Cache, BullMQ Worker) & mã nguồn nhánh `main`
- **Ngày tổng hợp:** 2026-12-18
- **Trạng thái chung:** 9/9 inline review threads (CodeRabbit & Codex) đã được `Resolved` và merge vào `main`. Tài liệu này tổng hợp **8 điểm kỹ thuật thực tế còn tồn đọng trong source code** và **6 điểm lệch ở sơ đồ `.drawio`** để xử lý trong một PR dọn nợ kỹ thuật sau.

## Tổng quan Checklist

### Mức độ Cao
- [ ] **#1** Giới hạn tổng thời gian (total deadline) cho chuỗi fallback Gemini (`interview-ai.provider.ts`)
- [ ] **#2** Chống Prompt / XML attribute injection cho `companyName`, `jobTitle` và hàm `escapeXmlDelimiter` (`interview-prompts.ts`)

### Mức độ Trung bình
- [ ] **#3** Giải phóng Redis turn lock trước khi phát SSE `done` và thêm timeout cho `releaseLock` (`interview.service.ts`)
- [ ] **#4** Chặn lấy hint cho tin nhắn `TRANSITION` và chống gọi trùng Gemini khi request đồng thời (`interview.service.ts`)
- [ ] **#5** Kiểm tra trạng thái `incomplete` / `finishReason` của Gemini trước khi lưu câu hỏi (`interview-ai.provider.ts`)

### Mức độ Thấp
- [ ] **#6** Loại bỏ NUL byte (`\u0000`) trong `salaryContextSchema` (`interview.schema.ts`)
- [ ] **#7** Lọc lượt skip trong mock scoring theo `turnKind` thay vì tìm chuỗi `"skip"` (`interview-ai.provider.ts`)
- [ ] **#8** Đợi `subscriber.quit()` và gọi `removeAllListeners()` khi cleanup Redis subscriber (`interview.service.ts`)

### Đồng bộ Tài liệu & Sơ đồ
- [ ] **#9** Cập nhật 6 điểm lệch trong `docs/diagrams/module2-*.drawio`

## Chi tiết từng mục & Hướng xử lý

### #1. Giới hạn tổng deadline cho chuỗi fallback Gemini (Cao)
- **Tệp:** `apps/api/src/modules/interview/interview-ai.provider.ts` (dòng 608–685)
- **Vấn đề:** Tham số nhận `totalBudgetMs` nhưng dòng 621 tính cố định `attemptTimeoutMs = Math.max(totalBudgetMs, PER_MODEL_TIMEOUT_MS)` (`90_000ms`) và truyền nguyên giá trị đó cho *mỗi* lần thử `(activeClient, model)` mà không trừ thời gian đã trôi qua. Worst-case có thể kéo dài gấp nhiều lần ngân sách dự kiến.
- **Hướng xử lý:**
  - Ghi nhận `const deadline = Date.now() + totalBudgetMs;` trước vòng lặp `for`.
  - Trước mỗi lần thử, tính `const remainingMs = deadline - Date.now();`. Nếu `remainingMs <= 0`, dừng fallback và ném `TimeoutError`.
  - Truyền `Math.min(PER_MODEL_TIMEOUT_MS, remainingMs)` vào từng lần gọi model.
- **Kiểm chứng:** Bổ sung test trong `interview-ai.provider.test.ts` xác nhận chuỗi fallback dừng ngay khi hết `totalBudgetMs` và không gọi tiếp model kế tiếp.

### #2. Chống Prompt / XML Attribute Injection (Cao)
- **Tệp:** `apps/api/src/modules/interview/interview-prompts.ts` (dòng 34–36, 223, 267, 313, 343)
- **Vấn đề:**
  - `companyName` và `jobTitle` bị chèn thô trực tiếp vào `systemInstruction` ở dòng 223, 313, 343.
  - Hàm `escapeXmlDelimiter` (dòng 34–36) chỉ thay `<` và `>`, chưa escape `&`, `"`, `'`, nên thuộc tính `<job_application company="..." title="..." />` ở dòng 267 vẫn có thể bị phá vỡ nếu tên công ty/chức danh chứa dấu ngoặc kép.
- **Hướng xử lý:**
  - Mở rộng `escapeXmlDelimiter` (hoặc tạo `escapeXmlAttribute`) để escape đầy đủ `&` → `&amp;`, `<` → `&lt;`, `>` → `&gt;`, `"` → `&quot;`, `'` → `&apos;`.
  - Loại bỏ việc chèn thô `companyName`/`jobTitle` vào `systemInstruction`; đưa chúng vào vùng dữ liệu XML tuần tự hóa đã escape (tương tự cách cô lập `cvText` và `jdText`) và chỉ dẫn model đọc từ thẻ `<job_application>`.
- **Kiểm chứng:** Bổ sung test trong `interview-prompts.test.ts` với `companyName`/`jobTitle` chứa `"`, `<`, `>`, và chuỗi giả lập prompt injection.

### #3. Nhả Redis turn lock trước sự kiện `done` & thêm timeout (Trung bình)
- **Tệp:** `apps/api/src/modules/interview/interview.service.ts` (dòng 362–376)
- **Vấn đề:** `releaseLock` chỉ chạy trong khối `finally` (dòng 375), tức **sau** khi phát `onEvent({ type: "done", ... })` (dòng 362–367). Client nhận `done` và gửi lượt kế ngay lập tức có thể gặp lỗi xung đột lock. Đồng thời `releaseLock` không có timeout nên có thể giữ mở SSE stream nếu Redis chậm.
- **Hướng xử lý:**
  - Tạo helper `releaseTurnLockWithTimeout(key, token, timeoutMs = 2_000)` dùng `Promise.race` kèm cờ `lockReleased` để đảm bảo chỉ gọi 1 lần.
  - Gọi `await releaseTurnLockWithTimeout(...)` **ngay trước** `onEvent({ type: "done", ... })` ở nhánh thành công, và giữ lời gọi dự phòng trong `finally` nếu `!lockReleased`.
- **Kiểm chứng:** Bổ sung test trong `interview.service.test.ts` kiểm tra thứ tự `releaseLock` được gọi trước `onEvent("done")` và không treo stream khi Redis chậm.

### #4. Bảo vệ API `requestHint` trước tin nhắn `TRANSITION` & gọi đồng thời (Trung bình)
- **Tệp:** `apps/api/src/modules/interview/interview.service.ts` (dòng 379–439)
- **Vấn đề:**
  - `requestHint` chỉ kiểm tra `target.role !== "INTERVIEWER"` (dòng 393), chưa từ chối `target.turnKind === "TRANSITION"` ở tầng API (hiện mới ẩn nút ở UI).
  - Chưa có lock/deduplication khi 2 request đồng thời gọi cùng một `messageId` chưa có cache, dẫn tới gọi Gemini 2 lần và ghi đè nhau.
- **Hướng xử lý:**
  - Bổ sung guard: nếu `target.turnKind !== "MAIN" && target.turnKind !== "FOLLOW_UP"`, ném `InterviewServiceError` (400 Bad Request).
  - Dùng Redis lock ngắn theo khóa `interview:hint:${sessionId}:${messageId}` (hoặc in-process singleflight map kết hợp đọc lại cache sau khi lấy được lock) để các request đồng thời dùng chung 1 hint đã lưu.
- **Kiểm chứng:** Bổ sung test trong `interview.service.test.ts` cho cả case `TRANSITION` bị từ chối và 2 lời gọi `requestHint` đồng thời chỉ gọi `aiProvider.generateHint` 1 lần.

### #5. Kiểm tra phản hồi `incomplete` của Gemini trước khi lưu (Trung bình)
- **Tệp:** `apps/api/src/modules/interview/interview-ai.provider.ts` (dòng 717–721, 756–787)
- **Vấn đề:** `generateOpeningQuestion`, `streamNextTurn` và các hàm sinh nội dung chỉ kiểm tra `!text` / `!trimmed`, không kiểm tra trạng thái kết thúc (`status === "incomplete"` hoặc `finishReason` bất thường như `MAX_TOKENS` / `SAFETY`), có thể lưu câu hỏi bị cắt cụt vào DB.
- **Hướng xử lý:**
  - Kiểm tra trạng thái cuối của interaction/response từ `@google/genai`; nếu trạng thái là `incomplete` hoặc bị cắt bất thường, ném lỗi để kích hoạt fallback sang model kế tiếp thay vì lưu nội dung dở dang.
- **Kiểm chứng:** Bổ sung test giả lập response `incomplete` trong `interview-ai.provider.test.ts` để xác nhận provider ném lỗi và thử fallback.

### #6. Loại bỏ NUL byte trong `salaryContextSchema` (Thấp)
- **Tệp:** `packages/shared/src/schemas/interview.schema.ts` (dòng 33–40)
- **Vấn đề:** Các trường `currentSalary`, `expectedSalary`, `initialOffer`, `noticePeriod` mới gọi `.trim().max(80)`, chưa strip `\u0000` (NUL byte gây lỗi lưu chuỗi trên PostgreSQL).
- **Hướng xử lý:**
  - Tạo helper Zod string `sanitizedSalaryNoteSchema = z.string().transform((v) => v.replaceAll("\u0000", "").trim()).pipe(z.string().max(80, ...)).optional()` và áp dụng cho cả 4 trường.
- **Kiểm chứng:** Bổ sung test trong `packages/shared/src/schemas/__tests__/interview.schema.test.ts`.

### #7. Lọc lượt skip trong Mock Scoring theo `turnKind` (Thấp)
- **Tệp:** `apps/api/src/modules/interview/interview-ai.provider.ts` (dòng 454–457)
- **Vấn đề:** `nonSkippedTurns` đang lọc bằng `!item.content.toLowerCase().includes("skip")`, có thể loại nhầm câu trả lời hợp lệ của ứng viên nếu trong câu có từ `"skip"`.
- **Hướng xử lý:**
  - Lọc theo `item.turnKind !== "TRANSITION"` (hoặc cờ skip tường minh từ transcript) thay vì tìm chuỗi con trong nội dung câu trả lời.
- **Kiểm chứng:** Bổ sung test trong `interview-ai.provider.test.ts` với câu trả lời ứng viên chứa từ `"skip"`.

### #8. Dọn dẹp Redis Subscriber an toàn trong `subscribeScoreEvents` (Thấp)
- **Tệp:** `apps/api/src/modules/interview/interview.service.ts` (dòng 566–692)
- **Vấn đề:** `finish()` gọi `resolve()` ngay mà không chờ `subscriber.quit()` hoàn tất (hoặc fallback `disconnect()` sau timeout ngắn) và không gọi `subscriber.removeAllListeners()`.
- **Hướng xử lý:**
  - Gọi `subscriber.removeAllListeners()` ngay khi vào nhánh cleanup.
  - Bọc `unsubscribe` + `quit` trong một `Promise.race` với timeout ngắn (ví dụ `1_500ms`), fallback sang `subscriber.disconnect()` nếu hết hạn rồi mới `resolve()`.
- **Kiểm chứng:** Kiểm tra unit test hiện có của `subscribeScoreEvents` trong `interview.service.test.ts`.

### #9. Đồng bộ 6 điểm lệch trong sơ đồ `docs/diagrams/module2-*.drawio`
1. `docs/diagrams/module2-erd.drawio`: Đồng bộ danh sách cột của `InterviewSession`, `InterviewMessage`, `InterviewScorecard` với `apps/api/prisma/schema.prisma`.
2. `docs/diagrams/module2-interview-sequence.drawio`: Cập nhật payload sự kiện `done` thành `{ session, latestMessage, readyToFinish }`.
3. `docs/diagrams/module2-interview-sequence.drawio`: Thống nhất envelope `{ message: { hint: ... } }` cho cả cache hit và generated hint.
4. `docs/diagrams/module2-interview-sequence.drawio`: Thay trạng thái `QUEUED` không tồn tại bằng `SCORING` / `PENDING` và response `{ session }`.
5. `docs/diagrams/module2-bullmq-scoring-flow.drawio`: Đổi `jobId` từ `score:<sessionId>` sang `score_<sessionId>`.
6. `docs/diagrams/module2-bullmq-scoring-flow.drawio`: Cập nhật đúng envelope sự kiện Pub/Sub (`type`, `sessionId`, `scorecardStatus`, `scorecard`).

## Lệnh kiểm chứng sau khi sửa

```bash
pnpm db:validate
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```
