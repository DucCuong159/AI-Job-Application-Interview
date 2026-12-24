"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Briefcase, FileUp, Loader2, Sparkles, X } from "lucide-react";
import {
  CV_MAX_FILE_BYTES,
  CV_MIN_TEXT_CHARS,
  getTaxonomyLabels,
  JD_MIN_CHARS,
} from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  TaxonomyPickerModal,
  type SingleTaxonomyPick,
} from "@/features/question-bank/components/TaxonomyPickerModal";
import { apiFetch } from "@/lib/api-client";

export interface NewScanFormProps {
  onCancel?: () => void;
  onSubmittingChange?: (submitting: boolean) => void;
}

type SourceMode = "file" | "text";

function validatePdfFile(nextFile: File): string | null {
  const lowerName = nextFile.name.toLowerCase();
  if (
    !lowerName.endsWith(".pdf") ||
    (nextFile.type && nextFile.type !== "application/pdf")
  ) {
    return "Only PDF (.pdf) files are supported.";
  }
  if (nextFile.size > CV_MAX_FILE_BYTES) {
    return "Selected file exceeds the 5MB limit.";
  }
  return null;
}

interface PdfDropZoneProps {
  file: File | null;
  disabled: boolean;
  inputAriaLabel: string;
  clearAriaLabel: string;
  emptyPrompt: string;
  emptySubtext: string;
  onSelectFile: (file: File | null) => void;
}

function PdfDropZone({
  file,
  disabled,
  inputAriaLabel,
  clearAriaLabel,
  emptyPrompt,
  emptySubtext,
  onSelectFile,
}: PdfDropZoneProps) {
  const [isDragging, setIsDragging] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (disabled) return;
        const droppedFile = e.dataTransfer.files?.[0] ?? null;
        onSelectFile(droppedFile);
      }}
      onClick={() => {
        if (!disabled) inputRef.current?.click();
      }}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors ${
        isDragging
          ? "border-slate-900 bg-slate-100"
          : "border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50"
      }`}
    >
      <input
        ref={inputRef}
        aria-label={inputAriaLabel}
        type="file"
        accept=".pdf,application/pdf"
        onChange={(e) => onSelectFile(e.target.files?.[0] ?? null)}
        disabled={disabled}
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
            aria-label={clearAriaLabel}
            onClick={(e) => {
              e.stopPropagation();
              onSelectFile(null);
              if (inputRef.current) inputRef.current.value = "";
            }}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm font-medium text-slate-700">{emptyPrompt}</p>
          <p className="mt-1 text-xs text-slate-500">{emptySubtext}</p>
        </>
      )}
    </div>
  );
}

export function NewScanForm({
  onCancel,
  onSubmittingChange,
}: NewScanFormProps) {
  const router = useRouter();
  const [cvMode, setCvMode] = React.useState<SourceMode>("file");
  const [cvFile, setCvFile] = React.useState<File | null>(null);
  const [cvText, setCvText] = React.useState("");

  const [jdMode, setJdMode] = React.useState<SourceMode>("text");
  const [jdFile, setJdFile] = React.useState<File | null>(null);
  const [jdText, setJdText] = React.useState("");

  const [companyName, setCompanyName] = React.useState("");
  const [jobTitle, setJobTitle] = React.useState("");
  const [taxonomy, setTaxonomy] = React.useState<{
    industryGroup: string | null;
    discipline: string | null;
    role: string | null;
  }>({ industryGroup: null, discipline: null, role: null });
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const selectedTaxonomyLabels = React.useMemo(
    () =>
      getTaxonomyLabels(
        taxonomy.industryGroup,
        taxonomy.discipline,
        taxonomy.role,
      ),
    [taxonomy.industryGroup, taxonomy.discipline, taxonomy.role],
  );
  const selectedTaxonomySummary =
    selectedTaxonomyLabels.roleLabel ??
    selectedTaxonomyLabels.disciplineLabel ??
    selectedTaxonomyLabels.groupLabel;

  function handleSelectSingleTaxonomy(picked: SingleTaxonomyPick) {
    setJobTitle(picked.label);
    setTaxonomy({
      industryGroup: picked.industryGroup,
      discipline: picked.discipline,
      role: picked.role,
    });
  }

  function updateSubmitting(next: boolean) {
    setIsSubmitting(next);
    onSubmittingChange?.(next);
  }

  function handleSelectPdf(
    nextFile: File | null,
    setter: React.Dispatch<React.SetStateAction<File | null>>,
  ) {
    setError(null);
    if (!nextFile) {
      setter(null);
      return;
    }
    const validationError = validatePdfFile(nextFile);
    if (validationError) {
      setError(validationError);
      return;
    }
    setter(nextFile);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setError(null);

    const trimmedCv = cvText.trim();
    if (cvMode === "file") {
      if (!cvFile) {
        setError("Please select a .pdf CV file, or switch to Paste CV Text.");
        return;
      }
      const cvErr = validatePdfFile(cvFile);
      if (cvErr) {
        setError(cvErr);
        return;
      }
    } else if (trimmedCv.length < CV_MIN_TEXT_CHARS) {
      setError(`CV text must be at least ${CV_MIN_TEXT_CHARS} characters.`);
      return;
    }

    const trimmedJd = jdText.trim();
    if (jdMode === "file") {
      if (!jdFile) {
        setError(
          "Please select a .pdf Job Description file, or switch to Paste JD Text.",
        );
        return;
      }
      const jdErr = validatePdfFile(jdFile);
      if (jdErr) {
        setError(jdErr);
        return;
      }
    } else if (trimmedJd.length < JD_MIN_CHARS) {
      setError(`Job Description must be at least ${JD_MIN_CHARS} characters.`);
      return;
    }

    updateSubmitting(true);
    try {
      let response: Response;
      const usesMultipart = cvMode === "file" || jdMode === "file";

      if (usesMultipart) {
        const formData = new FormData();
        if (cvMode === "file" && cvFile) {
          formData.append("file", cvFile);
        } else {
          formData.append("cvText", trimmedCv);
        }

        if (jdMode === "file" && jdFile) {
          formData.append("jdFile", jdFile);
        } else {
          formData.append("jdText", trimmedJd);
        }

        if (companyName.trim()) {
          formData.append("companyName", companyName.trim());
        }
        if (jobTitle.trim()) {
          formData.append("jobTitle", jobTitle.trim());
        }
        if (taxonomy.industryGroup) {
          formData.append("industryGroup", taxonomy.industryGroup);
        }
        if (taxonomy.discipline) {
          formData.append("discipline", taxonomy.discipline);
        }
        if (taxonomy.role) {
          formData.append("role", taxonomy.role);
        }

        response = await apiFetch("/api/scans", {
          method: "POST",
          body: formData,
        });
      } else {
        response = await apiFetch("/api/scans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cvText: trimmedCv,
            jdText: trimmedJd,
            ...(companyName.trim() ? { companyName: companyName.trim() } : {}),
            ...(jobTitle.trim() ? { jobTitle: jobTitle.trim() } : {}),
            industryGroup: taxonomy.industryGroup,
            discipline: taxonomy.discipline,
            role: taxonomy.role,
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
          <PdfDropZone
            file={cvFile}
            disabled={isSubmitting}
            inputAriaLabel="Upload CV file"
            clearAriaLabel="Clear selected CV file"
            emptyPrompt="Click to choose or drag & drop your CV here"
            emptySubtext="Supports .pdf up to 5MB (auto-converted to ATS Markdown)"
            onSelectFile={(nextFile) => handleSelectPdf(nextFile, setCvFile)}
          />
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
          <Label htmlFor="scan-job-title">Target Role / Position (Optional)</Label>
          <div className="flex gap-2">
            <Input
              id="scan-job-title"
              placeholder="Pick or type a role (auto-detect if blank)"
              value={jobTitle}
              onChange={(e) => {
                setJobTitle(e.target.value);
                setTaxonomy({ industryGroup: null, discipline: null, role: null });
              }}
              disabled={isSubmitting}
              className="flex-1"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setPickerOpen(true)}
              disabled={isSubmitting}
              className="h-10 shrink-0 gap-1.5 px-3 text-xs"
            >
              <Briefcase className="h-3.5 w-3.5" />
              Select role
            </Button>
          </div>
          {selectedTaxonomySummary ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-700">
              <span>
                Category:{" "}
                <strong className="font-semibold text-slate-900">
                  {selectedTaxonomySummary}
                </strong>
              </span>
              <button
                type="button"
                aria-label="Clear selected taxonomy"
                onClick={() =>
                  setTaxonomy({ industryGroup: null, discipline: null, role: null })
                }
                className="rounded-full p-0.5 text-slate-500 transition hover:bg-slate-200 hover:text-slate-900"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ) : null}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="scan-jd">Job Description (JD)</Label>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={jdMode === "text" ? "default" : "outline"}
            onClick={() => {
              setJdMode("text");
              setError(null);
            }}
            disabled={isSubmitting}
          >
            Paste JD Text
          </Button>
          <Button
            type="button"
            size="sm"
            variant={jdMode === "file" ? "default" : "outline"}
            onClick={() => {
              setJdMode("file");
              setError(null);
            }}
            disabled={isSubmitting}
          >
            Upload PDF (.pdf)
          </Button>
        </div>

        {jdMode === "file" ? (
          <PdfDropZone
            file={jdFile}
            disabled={isSubmitting}
            inputAriaLabel="Upload JD file"
            clearAriaLabel="Clear selected JD file"
            emptyPrompt="Click to choose or drag & drop your Job Description PDF here"
            emptySubtext="Supports .pdf up to 5MB (English or Vietnamese)"
            onSelectFile={(nextFile) => handleSelectPdf(nextFile, setJdFile)}
          />
        ) : (
          <Textarea
            id="scan-jd"
            rows={6}
            placeholder={`Paste the full job description here (English or Vietnamese, minimum ${JD_MIN_CHARS} characters)...`}
            value={jdText}
            onChange={(e) => setJdText(e.target.value)}
            disabled={isSubmitting}
            className="resize-y"
            required={jdMode === "text"}
          />
        )}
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

      {pickerOpen ? (
        <TaxonomyPickerModal
          open={pickerOpen}
          mode="single"
          initialSelection={{ industryGroups: [], disciplines: [], roles: [] }}
          onClose={() => setPickerOpen(false)}
          onApply={() => setPickerOpen(false)}
          onSelectSingle={handleSelectSingleTaxonomy}
        />
      ) : null}
    </form>
  );
}
