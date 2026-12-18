# Spec Kỹ Thuật — Nâng Cấp Voice Interview (Gemini Audio + Sóng Âm Trực Tiếp)

- **Dự án:** `AI-Job-Application-Interview` (`ai-career-os`)
- **Phạm vi:** Module 2 — Phòng phỏng vấn (`apps/api`, `apps/web`, `packages/shared`)
- **Ngày tạo:** 2026-12-18
- **Mục tiêu:** Thay thế lõi Speech-to-Text phụ thuộc Web Speech API bằng **MediaRecorder + Gemini Audio (`@google/genai`)** kết hợp **sóng âm trực tiếp (`Web Audio API` `AnalyserNode`)**, đạt độ chính xác cao với tiếng Việt pha trộn thuật ngữ tiếng Anh (*code-switching*), chạy ổn định trên mọi trình duyệt (Chrome, Edge, Firefox, Safari, Brave) mà **không cài thêm thư viện ngoài và không cần API key mới**.

## 1. Yêu cầu tính năng (Functional Requirements)

1. **Bật / Tắt ghi âm trực tiếp (`toggle` / `stop`):** Nút `Mic` / `Stop` cạnh ô nhập câu trả lời; vô hiệu hóa khi trình duyệt không hỗ trợ `MediaRecorder`/`getUserMedia`, khi AI đang stream (`isStreaming`), khi đang phiên âm (`isTranscribing`) hoặc khi phiên đã sẵn sàng kết thúc (`effectiveReadyToFinish`).
2. **Sóng âm trực tiếp khi đang nói:** Hiển thị thanh sóng âm 16–24 cột chuyển động 60fps theo cường độ giọng nói cùng bộ đếm thời gian (`MM:SS`) và cảnh báo nhẹ nếu micro không thu được tín hiệu.
3. **Song ngữ Việt – Anh & thuật ngữ chuyên ngành:** Nhận diện tự nhiên cả câu nói tiếng Việt, tiếng Anh và câu pha trộn (*code-switching*), tận dụng `language`, `jobTitle`, và `jdKeywords` của phiên để viết đúng tên công nghệ/thuật ngữ và tự thêm dấu câu chuẩn.
4. **Nối tiếp văn bản đang gõ (`baseText`):** Giữ nguyên nội dung ứng viên đã nhập sẵn trong ô textarea và nối kết quả phiên âm vào phía sau, không ghi đè mất dữ liệu cũ.
5. **Chống mất lời khi lỗi mạng (Retry bằng Blob đã lưu):** Nếu request phiên âm gặp lỗi mạng/timeout, giữ lại `Blob` audio trong state và hiển thị nút **"Thử lại"** để gửi lại ngay mà không bắt ứng viên nói lại từ đầu.
6. **An toàn SSR trên Next.js 16:** Kiểm tra hỗ trợ trình duyệt bằng `useSyncExternalStore` (server trả `false`) để không gây lỗi hydration mismatch.
7. **Đồng bộ vòng đời UX & giải phóng phần cứng:** Khóa ô nhập (`readOnly`) khi đang ghi âm hoặc đang phiên âm; tự dừng ghi âm khi gửi, `Skip`, `Finish`, `Abort` hoặc unmount; bắt buộc đóng `AudioContext`, hủy `requestAnimationFrame` và gọi `track.stop()` để tắt hẳn đèn micro.

## 2. Kiến trúc & Luồng dữ liệu

```mermaid
sequenceDiagram
  participant U as "Ứng viên (Browser)"
  participant W as "Next.js BFF (/api/*)"
  participant A as "NestJS API (InterviewController)"
  participant G as "Gemini Flash (@google/genai)"

  U->>U: "getUserMedia() -> AnalyserNode (Sóng âm) + MediaRecorder"
  U->>U: "Bấm Dừng -> chốt audio Blob (~240KB/phút) & tắt mic"
  U->>W: "POST /api/interviews/:id/transcribe (multipart/form-data)"
  W->>A: "Stream multipart proxy (JWT cookie)"
  A->>A: "Kiểm tra ownership session + lấy language, jobTitle, jdKeywords"
  A->>G: "generateContent(inlineData audio + transcription prompt)"
  G-->>A: "Transcript chuẩn dấu câu & thuật ngữ"
  A-->>W: "200 OK { transcript, provider }"
  W-->>U: "200 OK { transcript, provider }"
  U->>U: "Nối transcript vào baseText & giải phóng Blob tạm"
```

## 3. Hợp đồng API & Shared Contracts (`packages/shared`)

### 3.1. Endpoint mới
- **Method & Path:** `POST /api/interviews/:id/transcribe`
- **Guards:** `JwtAuthGuard`, `RedisRateLimitGuard` (`limit: 30, windowSec: 600, prefix: "interviews-transcribe"`)
- **Content-Type:** `multipart/form-data`
- **Field:** `file` (audio file)

### 3.2. Ràng buộc đầu vào
- **Dung lượng tối đa:** `10 MB` (ở bitrate `32kbps`, 5 phút chỉ ~1.2 MB).
- **Thời lượng ghi tối đa ở client:** `5 phút` (`300_000 ms`) — tự động dừng và gửi phiên âm khi chạm mốc.
- **MIME types hợp lệ:** `audio/webm`, `audio/mp4`, `audio/mpeg`, `audio/ogg`, `audio/wav`, `audio/x-m4a` (bỏ qua phần `;codecs=...` khi kiểm tra).
- **Trạng thái phiên hợp lệ:** Session thuộc sở hữu của `user.userId` và có `status === "IN_PROGRESS"`.

### 3.3. Response & Error Codes
Bổ sung vào `packages/shared/src/schemas/interview.schema.ts`:

```ts
export const transcribeInterviewResponseSchema = z.object({
  transcript: z.string(),
  provider: z.enum(["gemini", "mock"])
});

export type TranscribeInterviewResponse = z.infer<typeof transcribeInterviewResponseSchema>;
```

| HTTP Status | Error Code | Ngữ cảnh |
| :--- | :--- | :--- |
| `400` | `AUDIO_FILE_REQUIRED` | Thiếu field `file` hoặc file rỗng (`0 bytes`) |
| `400` | `AUDIO_UNSUPPORTED_MIME` | Định dạng không nằm trong danh sách `audio/*` cho phép |
| `400` | `INTERVIEW_NOT_ACTIVE` | Phiên phỏng vấn không ở trạng thái `IN_PROGRESS` |
| `413` | `AUDIO_FILE_TOO_LARGE` | File vượt quá `10 MB` |
| `504` | `AI_PROVIDER_TIMEOUT` | Gemini phản hồi quá thời gian chờ |
| `502` | `AI_PROVIDER_ERROR` | Lỗi từ phía Gemini hoặc phản hồi không hợp lệ |

## 4. Thiết kế Backend (`apps/api/src/modules/interview/`)

### 4.1. `interview.controller.ts`
- Thêm route `@Post(":id/transcribe")` với `@HttpCode(HttpStatus.OK)` và `@UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }))`.
- Chuẩn hóa `mimeType` (cắt phần `;codecs=...` trước khi truyền vào Gemini `inlineData`), ví dụ `audio/webm;codecs=opus` → `audio/webm`.
- Tái sử dụng cùng cơ chế bắt lỗi `isDomainOrHttpError` / `isAbortOrTimeoutError` đã có trong controller.

### 4.2. `interview.service.ts`
- Thêm method `transcribeAnswerAudio({ userId, sessionId, buffer, mimeType })`:
  1. Tải thông tin phiên (kèm `jobApplication.jobTitle`, `jobApplication.scanResult.jdKeywords`, `language`, `status`) bằng truy vấn có kiểm tra `userId`.
  2. Nếu `session.status !== "IN_PROGRESS"`, ném `InterviewServiceError("INTERVIEW_NOT_ACTIVE", 400)`.
  3. Gọi `aiProvider.transcribeAudio({ audioBase64, mimeType, language, jobTitle, jdKeywords })`.
  4. Strip ký tự NUL (`\u0000`), trim và trả về `{ transcript, provider }`.

### 4.3. `interview-prompts.ts`
- Thêm `buildAudioTranscriptionPrompt(input: { language, jobTitle, jdKeywords })`:
  - Chỉ dẫn model **chỉ trả về duy nhất văn bản lời nói của ứng viên** (không lời chào, không giải thích, không markdown).
  - Giữ nguyên ngôn ngữ gốc và thuật ngữ chuyên ngành tiếng Anh khi ứng viên nói xen kẽ Việt–Anh (*code-switching*), ưu tiên chính tả theo danh sách `jdKeywords` (tối đa ~25 từ khóa đã escape).
  - Tự động thêm dấu chấm, dấu phẩy hợp lý; nếu đoạn âm thanh chỉ có tạp âm/im lặng thì trả về chuỗi rỗng `""` (tuyệt đối không bịa lời).

### 4.4. `interview-ai.provider.ts`
- Thêm method `transcribeAudio(...)` vào interface `InterviewAiProvider`:
  - **Chế độ `gemini`:** Dùng `@google/genai` gửi `contents` gồm prompt text + part `{ inlineData: { mimeType, data: audioBase64 } }` tới model Flash hiện dùng của dự án (có timeout rõ ràng, ví dụ `30_000 ms`, và hỗ trợ fallback model).
  - **Chế độ `mock` (`AI_PROVIDER_MODE=mock`):** Trả về chuỗi mock hợp lệ theo ngôn ngữ `VI`/`EN` để unit test, CI và Playwright hoạt động không cần `GEMINI_API_KEY`.

## 5. Thiết kế Frontend (`apps/web/src/features/interview/`)

### 5.1. State Machine trong `hooks/use-voice-input.ts`
Chuyển từ Web Speech API sang `MediaRecorder` + `AnalyserNode`, giữ nguyên cấu trúc dễ test:

- **Trạng thái (`VoiceRecorderStatus`):** `"idle" | "recording" | "transcribing" | "error"`
- **Chọn codec đa trình duyệt (`selectSupportedAudioMimeType()`):**
  1. `"audio/webm;codecs=opus"` (Chrome, Edge, Firefox)
  2. `"audio/webm"`
  3. `"audio/mp4"` (Safari)
  4. Fallback rỗng để trình duyệt tự chọn mặc định.
- **Cấu hình ghi âm tối ưu dung lượng:**
  - `getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })`
  - `new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 })`
- **Sóng âm (`AnalyserNode`):**
  - Tạo `AudioContext` + `MediaStreamAudioSourceNode` + `AnalyserNode` (`fftSize = 64`, `smoothingTimeConstant = 0.8`).
  - Xuất `analyserNode` (hoặc callback/ref đọc mức âm lượng) và `elapsedMs` để UI vẽ sóng âm.
- **Bảo toàn lời nói khi lỗi mạng (`retryLastRecording()`):**
  - Khi dừng ghi âm, giữ `pendingBlobRef` + `pendingBaseTextRef`.
  - Gửi `POST /api/interviews/${sessionId}/transcribe`.
  - Thành công → nối `transcript` vào `pendingBaseTextRef`, xóa `pendingBlobRef`, chuyển về `"idle"`.
  - Thất bại → giữ nguyên `pendingBlobRef`, chuyển sang `"error"` kèm cờ `canRetry: true` để người dùng bấm **"Thử lại"**.
- **Dọn dẹp tài nguyên (`dispose()`):**
  - Dừng `MediaRecorder`, hủy `maxDurationTimer`, đóng `AudioContext.close()`, gọi `stream.getTracks().forEach((t) => t.stop())` khi dừng hoặc unmount.

### 5.2. Component sóng âm `components/VoiceWaveformBar.tsx`
- Vẽ **20 thanh sóng âm** trên `<canvas>` (hoặc `div` height động) bằng `requestAnimationFrame` đọc `analyser.getByteFrequencyData(bins)`.
- Hiển thị chấm đỏ nhấp nháy + bộ đếm thời gian `MM:SS` (ví dụ `00:24 / 05:00`) + nút **Dừng & Chuyển thành chữ**.
- Nếu biên độ trung bình gần `0` liên tục quá `3 giây`, hiện gợi ý nhỏ: *"Chưa nghe thấy âm thanh — kiểm tra micro của bạn"*.

### 5.3. Tích hợp vào `InterviewRoomWorkspace.tsx`
- Thay khối mic hiện tại bằng giao diện theo 3 trạng thái:
  - `idle`: Nút **Mic** bình thường.
  - `recording`: Hiện `VoiceWaveformBar` ngay phía trên/trong thanh nhập, đặt textarea `readOnly`.
  - `transcribing`: Hiện spinner *"Đang chuyển giọng nói thành văn bản..."*, khóa nút Gửi và Mic.
  - `error` (khi `canRetry === true`): Hiện thông báo lỗi ngắn + nút **"Thử lại"** và **"Hủy bản ghi"**.
- Giữ nguyên hành vi tự gọi `voice.stop()` khi bấm Gửi / `Skip` / `Finish` / `Abort`.

## 6. Kế hoạch Kiểm thử & Nghiệm thu

### 6.1. Automated Tests
- **`packages/shared`**: Test `transcribeInterviewResponseSchema`.
- **`apps/api`**:
  - `interview.controller.test.ts`: Test reject thiếu file (`400`), sai MIME (`400`), quá dung lượng (`413`), và trả `200` khi hợp lệ.
  - `interview.service.test.ts`: Test ownership check, chặn session không `IN_PROGRESS`, truyền đúng `language`/`jdKeywords`.
  - `interview-ai.provider.test.ts`: Test chế độ `mock` trả chuỗi theo `VI`/`EN` và chế độ `gemini` gửi đúng payload `inlineData`.
- **`apps/web`**:
  - `use-voice-input.test.ts`: Test chuyển trạng thái `idle -> recording -> transcribing -> idle`, nối `baseText`, retry thành công sau khi lỗi mạng (`canRetry`), tự dừng ở mốc 5 phút, và dọn `track.stop()` khi unmount.

### 6.2. Kiểm thử thủ công (Manual QA)
- Nói câu pha trộn Việt–Anh (ví dụ: *"Em dùng Next.js 16 với NestJS và BullMQ để xử lý background job"*) → xác nhận đúng chính tả kỹ thuật và có dấu câu.
- Kiểm tra trên **Chrome, Edge, Firefox** (và Safari nếu có) → sóng âm nhảy mượt, tắt mic là đèn webcam/mic trình duyệt tắt ngay.
- Ngắt mạng tạm thời khi bấm Dừng → xác nhận hiện nút **Thử lại**, bật lại mạng bấm **Thử lại** → nhận lại đầy đủ văn bản mà không phải nói lại.

### 6.3. Lệnh kiểm chứng sau khi triển khai
```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```
