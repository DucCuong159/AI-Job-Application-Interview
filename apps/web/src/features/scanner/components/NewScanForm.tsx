"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, Sparkles, X } from "lucide-react";
import {
  CV_MAX_FILE_BYTES,
  CV_MIN_TEXT_CHARS,
  INDUSTRIES,
  INDUSTRY_LABELS,
  JD_MIN_CHARS,
  type IndustryType,
} from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api-client";

export interface NewScanFormProps {
  onCancel?: () => void;
  onSubmittingChange?: (submitting: boolean) => void;
}

type CvSourceMode = "file" | "text";

export function NewScanForm({
  onCancel,
  onSubmittingChange,
}: NewScanFormProps) {
  const router = useRouter();
  const [cvMode, setCvMode] = React.useState<CvSourceMode>("file");
  const [file, setFile] = React.useState<File | null>(null);
  const [isDragging, setIsDragging] = React.useState(false);
  const [cvText, setCvText] = React.useState("");
  const [companyName, setCompanyName] = React.useState("");
  const [jobTitle, setJobTitle] = React.useState("");
  const [industry, setIndustry] = React.useState<IndustryType | "">("");
  const [jdText, setJdText] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  function updateSubmitting(next: boolean) {
    setIsSubmitting(next);
    onSubmittingChange?.(next);
  }

  function handleSelectFile(nextFile: File | null) {
    setError(null);
    if (!nextFile) {
      setFile(null);
      return;
    }
    const lowerName = nextFile.name.toLowerCase();
    if (
      !lowerName.endsWith(".pdf") ||
      (nextFile.type && nextFile.type !== "application/pdf")
    ) {
      setError("Only PDF (.pdf) files are supported.");
      return;
    }
    if (nextFile.size > CV_MAX_FILE_BYTES) {
      setError("Selected file exceeds the 5MB limit.");
      return;
    }
    setFile(nextFile);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setError(null);

    const trimmedJd = jdText.trim();
    if (trimmedJd.length < JD_MIN_CHARS) {
      setError(`Job Description must be at least ${JD_MIN_CHARS} characters.`);
      return;
    }

    if (cvMode === "file") {
      if (!file) {
        setError("Please select a .pdf CV file, or switch to Paste CV Text.");
        return;
      }
      if (file.size > CV_MAX_FILE_BYTES) {
        setError("Selected file exceeds the 5MB limit.");
        return;
      }
    } else if (cvText.trim().length < CV_MIN_TEXT_CHARS) {
      setError(`CV text must be at least ${CV_MIN_TEXT_CHARS} characters.`);
      return;
    }

    updateSubmitting(true);
    try {
      let response: Response;

      if (cvMode === "file" && file) {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("jdText", trimmedJd);
        if (companyName.trim())
          formData.append("companyName", companyName.trim());
        if (jobTitle.trim()) formData.append("jobTitle", jobTitle.trim());
        if (industry) formData.append("industry", industry);

        response = await apiFetch("/api/scans", {
          method: "POST",
          body: formData,
        });
      } else {
        response = await apiFetch("/api/scans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cvText: cvText.trim(),
            jdText: trimmedJd,
            ...(companyName.trim() ? { companyName: companyName.trim() } : {}),
            ...(jobTitle.trim() ? { jobTitle: jobTitle.trim() } : {}),
            ...(industry ? { industry } : {}),
          }),
        });
      }

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { code?: string; message?: string };
        } | null;
        if (response.status === 429) {
          setError(
            payload?.error?.message ??
              "Rate limit reached (20 scans/hour). Please try again later.",
          );
          return;
        }
        if (response.status === 502) {
          setError(
            payload?.error?.message ??
              "AI analysis provider failed or returned invalid data (502). Please try again.",
          );
          return;
        }
        setError(
          payload?.error?.message ??
            `Failed to run scan (HTTP ${response.status}).`,
        );
        return;
      }

      const data = (await response.json()) as { application: { id: string } };
      updateSubmitting(false);
      onCancel?.();
      router.push(`/scanner/${data.application.id}`);
    } catch {
      setError("Network error while starting scan. Please try again.");
    } finally {
      updateSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label>Resume / CV Source</Label>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={cvMode === "file" ? "default" : "outline"}
            onClick={() => {
              setCvMode("file");
              setError(null);
            }}
            disabled={isSubmitting}
          >
            Upload PDF (.pdf)
          </Button>
          <Button
            type="button"
            size="sm"
            variant={cvMode === "text" ? "default" : "outline"}
            onClick={() => {
              setCvMode("text");
              setError(null);
            }}
            disabled={isSubmitting}
          >
            Paste CV Text
          </Button>
        </div>

        {cvMode === "file" ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!isSubmitting) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (isSubmitting) return;
              const droppedFile = e.dataTransfer.files?.[0] ?? null;
              handleSelectFile(droppedFile);
            }}
            onClick={() => {
              if (!isSubmitting) fileInputRef.current?.click();
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors ${
              isDragging
                ? "border-slate-900 bg-slate-100"
                : "border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50"
            }`}
          >
            <input
              ref={fileInputRef}
              aria-label="Upload CV file"
              type="file"
              accept=".pdf,application/pdf"
              onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
              disabled={isSubmitting}
              className="hidden"
            />
            <FileUp className="mb-2 h-6 w-6 text-slate-500" />
            {file ? (
              <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                <span>
                  {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)
                </span>
                <button
                  type="button"
                  aria-label="Clear selected CV file"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <>
                <p className="text-sm font-medium text-slate-700">
                  Click to choose or drag & drop your CV here
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Supports .pdf up to 5MB (auto-converted to ATS Markdown)
                </p>
              </>
            )}
          </div>
        ) : (
          <Textarea
            aria-label="Paste CV text"
            rows={5}
            placeholder={`Paste your full CV content here (minimum ${CV_MIN_TEXT_CHARS} characters)...`}
            value={cvText}
            onChange={(e) => setCvText(e.target.value)}
            disabled={isSubmitting}
          />
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="scan-company">Company Name (Optional)</Label>
          <Input
            id="scan-company"
            placeholder="Auto-detect from JD if blank"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            disabled={isSubmitting}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="scan-job-title">Target Job Title (Optional)</Label>
          <Input
            id="scan-job-title"
            placeholder="Auto-detect from JD if blank"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            disabled={isSubmitting}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="scan-industry">Industry (Optional)</Label>
        <select
          id="scan-industry"
          value={industry}
          onChange={(e) => setIndustry(e.target.value as IndustryType | "")}
          disabled={isSubmitting}
          className="flex h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <option value="">Auto-detect from JD</option>
          {INDUSTRIES.map((item) => (
            <option key={item} value={item}>
              {INDUSTRY_LABELS[item]}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="scan-jd">Job Description (JD)</Label>
        <Textarea
          id="scan-jd"
          rows={6}
          placeholder={`Paste the full job description here (English or Vietnamese, minimum ${JD_MIN_CHARS} characters)...`}
          value={jdText}
          onChange={(e) => setJdText(e.target.value)}
          disabled={isSubmitting}
          className="resize-y"
          required
        />
      </div>

      {error ? <Alert variant="destructive">{error}</Alert> : null}

      <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
        {onCancel ? (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
        ) : null}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Analyzing CV &amp; JD...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Start AI Scan
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
