"use client";

import * as React from "react";
import Link from "next/link";
import {
  getTaxonomyLabels,
  QUESTION_DIFFICULTY_LABELS,
  QUESTION_LEVEL_LABELS,
  QUESTION_ROUND_SHORT_LABELS,
  type ApplicationListItem,
  type InterviewLanguage,
  type QuestionBankItemDto,
  type QuestionDifficulty,
  type QuestionPracticeAttemptDto,
} from "@career-os/shared";
import {
  ArrowLeft,
  BarChart2,
  Building2,
  Check,
  Copy,
  Lightbulb,
  Loader2,
  Mic,
  Send,
  Square,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api-client";

const DIFFICULTY_STYLES: Record<QuestionDifficulty, string> = {
  EASY: "border-emerald-200 bg-emerald-50 text-emerald-700",
  MEDIUM: "border-amber-200 bg-amber-50 text-amber-700",
  HARD: "border-rose-200 bg-rose-50 text-rose-700",
};

interface QuestionPracticeWorkspaceProps {
  question: QuestionBankItemDto;
  initialLanguage: InterviewLanguage;
  initialAttempts: QuestionPracticeAttemptDto[];
  applications: ApplicationListItem[];
}

type VoiceStatus = "idle" | "recording" | "transcribing";

export function QuestionPracticeWorkspace({
  question,
  initialLanguage,
  initialAttempts,
  applications,
}: QuestionPracticeWorkspaceProps) {
  const [activeLanguage, setActiveLanguage] =
    React.useState<InterviewLanguage>(initialLanguage);
  const [answerText, setAnswerText] = React.useState("");
  const [selectedAppId, setSelectedAppId] = React.useState("");
  const [practiceCount, setPracticeCount] = React.useState(question.practiceCount);
  const [attempts, setAttempts] = React.useState<QuestionPracticeAttemptDto[]>(initialAttempts);
  const [latestAttempt, setLatestAttempt] = React.useState<QuestionPracticeAttemptDto | null>(
    initialAttempts[0] ?? null,
  );
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);

  // Voice recording state with isStarting lock to prevent double-start/unmount leaks
  const [voiceStatus, setVoiceStatus] = React.useState<VoiceStatus>("idle");
  const isStartingRef = React.useRef(false);
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const mountedRef = React.useRef(true);
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const taxonomy = getTaxonomyLabels(
    question.industryGroup,
    question.discipline,
    question.role,
  );
  const activeQuestionText =
    activeLanguage === "EN" ? question.questionTextEn : question.questionTextVi;

  const handleLanguageChange = (nextLang: InterviewLanguage) => {
    setActiveLanguage(nextLang);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextLang === "EN") {
        url.searchParams.set("lang", "EN");
      } else {
        url.searchParams.delete("lang");
      }
      window.history.replaceState(null, "", url.pathname + url.search);
    }
  };

  const handleToggleVoice = async () => {
    if (voiceStatus === "transcribing") return;

    if (voiceStatus === "recording") {
      mediaRecorderRef.current?.stop();
      return;
    }

    if (isStartingRef.current) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Trình duyệt không hỗ trợ ghi âm.");
      return;
    }

    isStartingRef.current = true;
    setError(null);
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      mediaStreamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        stream?.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        chunksRef.current = [];
        if (mountedRef.current) {
          setVoiceStatus("idle");
          toast.error("Lỗi ghi âm. Vui lòng thử lại.");
        }
      };

      recorder.onstop = () => {
        stream?.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;

        if (!mountedRef.current) return;
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        chunksRef.current = [];
        if (blob.size === 0) {
          setVoiceStatus("idle");
          return;
        }

        void (async () => {
          setVoiceStatus("transcribing");
          try {
            const formData = new FormData();
            formData.append("file", blob, "practice.webm");
            formData.append("language", activeLanguage);
            const response = await apiFetch("/api/questions/transcribe", {
              method: "POST",
              body: formData,
            });
            const body = (await response.json().catch(() => null)) as {
              transcript?: string;
              error?: { message?: string };
            } | null;

            if (!mountedRef.current) return;
            if (!response.ok || !body?.transcript) {
              toast.error(body?.error?.message ?? "Không thể chuyển giọng nói thành văn bản.");
              return;
            }
            setAnswerText((prev) =>
              prev.trim() ? `${prev.trim()} ${body.transcript}` : (body.transcript ?? ""),
            );
          } catch {
            if (mountedRef.current) {
              toast.error("Lỗi kết nối khi chuyển đổi giọng nói.");
            }
          } finally {
            if (mountedRef.current) {
              setVoiceStatus("idle");
            }
          }
        })();
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setVoiceStatus("recording");
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
      mediaRecorderRef.current = null;
      chunksRef.current = [];
      if (mountedRef.current) {
        setVoiceStatus("idle");
        toast.error("Không thể truy cập micro. Vui lòng cấp quyền trình duyệt.");
      }
    } finally {
      isStartingRef.current = false;
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || voiceStatus !== "idle") return;
    setError(null);
    setSubmitting(true);

    try {
      const response = await apiFetch(
        `/api/questions/${encodeURIComponent(question.id)}/practice`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            answerText: answerText.trim(),
            language: activeLanguage,
            ...(selectedAppId ? { jobApplicationId: selectedAppId } : {}),
          }),
        },
      );

      const body = (await response.json().catch(() => null)) as {
        attempt?: QuestionPracticeAttemptDto;
        practiceCount?: number;
        error?: { message?: string };
      } | null;

      if (!response.ok || !body?.attempt) {
        setError(body?.error?.message ?? `Chấm điểm thất bại (HTTP ${response.status}).`);
        return;
      }

      const attempt = body.attempt;
      setLatestAttempt(attempt);
      setAttempts((prev) => [attempt, ...prev]);
      if (typeof body.practiceCount === "number") {
        setPracticeCount(body.practiceCount);
      }
      setAnswerText("");
      toast.success(`Đã chấm điểm: ${attempt.scoreOutOf10}/10`);
    } catch {
      setError("Lỗi kết nối khi chấm điểm AI. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyOptimal = async (attemptId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(attemptId);
      toast.success("Đã sao chép câu trả lời mẫu");
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast.error("Không thể sao chép.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Link
          href="/question-bank"
          className="inline-flex items-center gap-1.5 font-medium text-slate-600 transition hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Question Bank
        </Link>
        <Link href="/dashboard" className="text-slate-500 transition hover:text-slate-900">
          Dashboard
        </Link>
      </div>

      {/* Question Card */}
      <Card className="border-slate-200 bg-white">
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant="outline"
                className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${DIFFICULTY_STYLES[question.difficulty]}`}
              >
                {QUESTION_DIFFICULTY_LABELS[question.difficulty]}
              </Badge>
              <Badge variant="secondary" className="text-[11px]">
                {QUESTION_LEVEL_LABELS[question.level]}
              </Badge>
              <Badge
                variant="outline"
                className="border-slate-200 bg-white text-[11px] font-medium text-slate-700"
              >
                {QUESTION_ROUND_SHORT_LABELS[question.roundType]}
              </Badge>
              {question.isGeneral ? (
                <Badge variant="outline" className="border-slate-300 bg-slate-100 text-[11px] text-slate-700">
                  Câu hỏi chung
                </Badge>
              ) : taxonomy.roleLabel || taxonomy.disciplineLabel || taxonomy.groupLabel ? (
                <Badge variant="outline" className="border-slate-200 bg-slate-50 text-[11px]">
                  {taxonomy.roleLabel ?? taxonomy.disciplineLabel ?? taxonomy.groupLabel}
                </Badge>
              ) : null}
              {question.tags.map((tag) => (
                <Badge key={tag} variant="secondary" className="text-[10px] font-normal">
                  {tag}
                </Badge>
              ))}
            </div>

            <div
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
              role="group"
              aria-label="Ngôn ngữ luyện tập"
            >
              <button
                type="button"
                aria-pressed={activeLanguage === "VI"}
                onClick={() => handleLanguageChange("VI")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  activeLanguage === "VI"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Tiếng Việt
              </button>
              <button
                type="button"
                aria-pressed={activeLanguage === "EN"}
                onClick={() => handleLanguageChange("EN")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  activeLanguage === "EN"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                English
              </button>
            </div>
          </div>

          <h1 className="text-xl font-bold leading-snug text-slate-900 sm:text-2xl">
            {activeQuestionText}
          </h1>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
            {question.companyName ? (
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5" />
                {question.companyName}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1">
              <BarChart2 className="h-3.5 w-3.5" />
              {practiceCount} lần luyện tập
            </span>
          </div>
        </CardHeader>
      </Card>

      {/* Practice Form */}
      <Card className="border-slate-200 bg-white">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-slate-900">
            Câu trả lời của bạn
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? <Alert variant="destructive">{error}</Alert> : null}

            <div className="space-y-1.5">
              <Label htmlFor="practice-app" className="text-xs text-slate-600">
                Tham chiếu CV/JD (tùy chọn — giúp AI viết câu mẫu sát kinh nghiệm của bạn)
              </Label>
              <select
                id="practice-app"
                value={selectedAppId}
                onChange={(event) => setSelectedAppId(event.target.value)}
                className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-700 sm:max-w-md"
              >
                <option value="">-- Luyện độc lập (không gắn CV) --</option>
                {applications.map((app) => (
                  <option key={app.id} value={app.id}>
                    {app.jobTitle} — {app.companyName}
                  </option>
                ))}
              </select>
            </div>

            <Textarea
              required
              minLength={10}
              maxLength={5000}
              rows={6}
              disabled={voiceStatus === "recording" || voiceStatus === "transcribing"}
              value={answerText}
              onChange={(event) => setAnswerText(event.target.value)}
              placeholder={
                activeLanguage === "VI"
                  ? "Nhập câu trả lời của bạn (hoặc bấm Mic để ghi âm)..."
                  : "Type your answer here (or click Mic to dictate)..."
              }
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant={voiceStatus === "recording" ? "destructive" : "outline"}
                size="sm"
                onClick={handleToggleVoice}
                disabled={voiceStatus === "transcribing" || submitting}
                className="gap-1.5 text-xs"
              >
                {voiceStatus === "recording" ? (
                  <>
                    <Square className="h-3.5 w-3.5" />
                    Dừng ghi âm
                  </>
                ) : voiceStatus === "transcribing" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Đang chuyển giọng nói...
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5" />
                    Trả lời bằng giọng nói
                  </>
                )}
              </Button>

              <Button
                type="submit"
                size="sm"
                disabled={submitting || voiceStatus !== "idle" || answerText.trim().length < 10}
                className="gap-1.5 bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {submitting ? "Đang chấm điểm..." : "Chấm điểm với AI"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Latest Feedback Highlight */}
      {latestAttempt ? (
        <Card className="border-slate-300 bg-white">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base font-semibold text-slate-900">
                Đánh giá mới nhất
              </CardTitle>
              <div className="flex items-center gap-2">
                <Badge
                  variant="outline"
                  className={
                    latestAttempt.scoreOutOf10 >= 7
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : latestAttempt.scoreOutOf10 >= 5
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : "border-rose-200 bg-rose-50 text-rose-700"
                  }
                >
                  {latestAttempt.scoreOutOf10}/10
                </Badge>
                <Badge variant="secondary" className="text-[11px]">
                  {latestAttempt.provider}
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-emerald-900">
                  <Check className="h-3.5 w-3.5" />
                  Điểm mạnh
                </p>
                <ul className="list-disc space-y-1 pl-4 text-slate-700">
                  {latestAttempt.feedback.strengths.map((s, idx) => (
                    <li key={`str-${idx}`}>{s}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-amber-900">
                  <TriangleAlert className="h-3.5 w-3.5" />
                  Lỗ hổng cần cải thiện
                </p>
                <ul className="list-disc space-y-1 pl-4 text-slate-700">
                  {latestAttempt.feedback.blindSpots.map((b, idx) => (
                    <li key={`bs-${idx}`}>{b}</li>
                  ))}
                </ul>
              </div>
            </div>

            {latestAttempt.feedback.optimalAnswer ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="font-semibold text-slate-900">Câu trả lời mẫu tối ưu</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 bg-white px-2 text-[11px]"
                    onClick={() =>
                      handleCopyOptimal(
                        latestAttempt.id,
                        latestAttempt.feedback.optimalAnswer,
                      )
                    }
                  >
                    {copiedId === latestAttempt.id ? (
                      <>
                        <Check className="mr-1 h-3 w-3" />
                        Đã chép
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1 h-3 w-3" />
                        Copy
                      </>
                    )}
                  </Button>
                </div>
                <p className="whitespace-pre-line leading-relaxed text-slate-800">
                  {latestAttempt.feedback.optimalAnswer}
                </p>
              </div>
            ) : null}

            {latestAttempt.feedback.followUpTip ? (
              <div className="flex gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold text-slate-900">Câu hỏi xoáy có thể gặp tiếp</p>
                  <p className="mt-0.5 leading-relaxed">{latestAttempt.feedback.followUpTip}</p>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* History */}
      {attempts.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            Lịch sử luyện tập của bạn ({attempts.length})
          </h2>
          <div className="space-y-2.5">
            {attempts.map((att) => (
              <Card key={att.id} className="border-slate-200 bg-white">
                <CardContent className="space-y-1.5 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-[11px] font-semibold">
                        {att.scoreOutOf10}/10
                      </Badge>
                      <Badge variant="outline" className="border-slate-200 text-[10px] text-slate-600">
                        {att.language}
                      </Badge>
                      <span className="text-slate-500" suppressHydrationWarning>
                        {new Date(att.createdAt).toLocaleString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })}
                      </span>
                      {att.jobTitle && att.companyName ? (
                        <Badge variant="secondary" className="text-[10px]">
                          {att.jobTitle} — {att.companyName}
                        </Badge>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => setLatestAttempt(att)}
                    >
                      Xem đánh giá
                    </Button>
                  </div>
                  <p className="line-clamp-2 text-slate-700">{att.answerText}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
