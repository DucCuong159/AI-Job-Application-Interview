"use client";

import * as React from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Languages,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import type {
  EmailLanguage,
  GeneratedEmailEntry,
  GeneratedEmailsMap,
} from "@career-os/shared";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api-client";
import { buildGmailComposeUrl } from "../lib/gmail-compose";

interface EmailGeneratorPanelProps {
  applicationId: string;
  initialEmails?: GeneratedEmailsMap | null;
}

function getKeyForLanguage(
  lang: EmailLanguage,
): "application_en" | "application_vi" {
  return lang === "VI" ? "application_vi" : "application_en";
}

export function EmailGeneratorPanel({
  applicationId,
  initialEmails = null,
}: EmailGeneratorPanelProps) {
  const [isOpen, setIsOpen] = React.useState(true);
  const [language, setLanguage] = React.useState<EmailLanguage>(() =>
    initialEmails?.application_vi && !initialEmails?.application_en
      ? "VI"
      : "EN",
  );
  const [emails, setEmails] = React.useState<GeneratedEmailsMap>(
    initialEmails ?? {},
  );
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [saveStatusByLang, setSaveStatusByLang] = React.useState<
    Record<EmailLanguage, "idle" | "saving" | "saved" | "error">
  >({ EN: "idle", VI: "idle" });
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const saveTimersRef = React.useRef<Record<EmailLanguage, number | null>>({
    EN: null,
    VI: null,
  });
  const copyTimerRef = React.useRef<number | null>(null);
  const saveSeqRef = React.useRef<Record<EmailLanguage, number>>({
    EN: 0,
    VI: 0,
  });

  React.useEffect(() => {
    const timers = saveTimersRef.current;
    return () => {
      for (const id of Object.values(timers)) {
        if (id !== null) {
          window.clearTimeout(id);
        }
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const activeKey = getKeyForLanguage(language);
  const currentEmail =
    emails[activeKey] ?? (language === "EN" ? emails.application : undefined);
  const saveStatus = saveStatusByLang[language];
  const gmailCompose = currentEmail
    ? buildGmailComposeUrl({
        to: currentEmail.recipientEmail,
        subject: currentEmail.subject,
        body: currentEmail.body,
      })
    : null;

  function setLangSaveStatus(
    targetLang: EmailLanguage,
    status: "idle" | "saving" | "saved" | "error",
  ) {
    setSaveStatusByLang((prev) =>
      prev[targetLang] === status ? prev : { ...prev, [targetLang]: status },
    );
  }

  async function persistEmailDraft(targetLang: EmailLanguage, entry: GeneratedEmailEntry) {
    const seq = ++saveSeqRef.current[targetLang];
    setLangSaveStatus(targetLang, "saving");

    try {
      const response = await apiFetch(`/api/scans/${applicationId}/email`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: targetLang,
          recipientEmail: entry.recipientEmail,
          subject: entry.subject,
          body: entry.body,
        }),
      });
      if (seq !== saveSeqRef.current[targetLang]) return;
      setLangSaveStatus(targetLang, response.ok ? "saved" : "error");
    } catch {
      if (seq !== saveSeqRef.current[targetLang]) return;
      setLangSaveStatus(targetLang, "error");
    }
  }

  function updateField(
    field: keyof Pick<GeneratedEmailEntry, "subject" | "body">,
    value: string,
  ) {
    if (!currentEmail) return;
    const nextEntry: GeneratedEmailEntry = {
      ...currentEmail,
      [field]: value,
    };
    const targetLang = language;

    setEmails((prev) => ({
      ...prev,
      [activeKey]: nextEntry,
    }));

    const existingTimer = saveTimersRef.current[targetLang];
    if (existingTimer !== null) {
      window.clearTimeout(existingTimer);
      saveTimersRef.current[targetLang] = null;
    }

    if (nextEntry.subject.trim().length > 0 && nextEntry.body.trim().length > 0) {
      setLangSaveStatus(targetLang, "saving");
      saveTimersRef.current[targetLang] = window.setTimeout(() => {
        saveTimersRef.current[targetLang] = null;
        void persistEmailDraft(targetLang, nextEntry);
      }, 1200);
    } else {
      saveSeqRef.current[targetLang] += 1;
      setLangSaveStatus(targetLang, "idle");
    }
  }

  async function handleGenerate(targetLang: EmailLanguage = language) {
    if (isGenerating) return;
    const pendingTimer = saveTimersRef.current[targetLang];
    if (pendingTimer !== null) {
      window.clearTimeout(pendingTimer);
      saveTimersRef.current[targetLang] = null;
    }
    saveSeqRef.current[targetLang] += 1;
    setLangSaveStatus(targetLang, "idle");
    setError(null);
    setIsGenerating(true);

    try {
      const response = await apiFetch(`/api/scans/${applicationId}/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: targetLang }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        if (response.status === 429) {
          setError(
            payload?.error?.message ??
              "Rate limit reached (20 requests/hour). Please try again later.",
          );
          return;
        }
        setError(
          payload?.error?.message ??
            `Failed to generate email (HTTP ${response.status}).`,
        );
        return;
      }

      const data = (await response.json()) as {
        email: GeneratedEmailEntry;
        generatedEmails: GeneratedEmailsMap;
      };
      const key = getKeyForLanguage(targetLang);
      setEmails((prev) => ({
        ...prev,
        ...data.generatedEmails,
        [key]: data.email,
      }));
    } catch {
      setError("Network error while generating email.");
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleCopyEmail() {
    if (!currentEmail) return;
    const text = `Subject: ${currentEmail.subject}\n\n${currentEmail.body}`;
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      // Clipboard API may be blocked in restricted browser contexts
    }
  }

  return (
    <Card>
      <CardHeader className={isOpen ? "pb-3" : "py-3.5"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base">Application Email</CardTitle>
          </div>
          <div className="flex items-center gap-1.5">
            {isOpen ? (
              <div
                role="group"
                aria-label="Email language switch"
                className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5"
              >
                <Languages className="mx-1.5 h-3.5 w-3.5 text-slate-500" />
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => {
                    setLanguage("EN");
                    setError(null);
                  }}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                    language === "EN"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => {
                    setLanguage("VI");
                    setError(null);
                  }}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                    language === "VI"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Tiếng Việt
                </button>
              </div>
            ) : null}

            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-expanded={isOpen}
              aria-label="Toggle Application Email"
              onClick={() => setIsOpen((prev) => !prev)}
              className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900"
            >
              {isOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>

        {isOpen ? (
          <CardDescription>
            Generate an application email from your CV &amp; JD (with your
            phone, LinkedIn, and GitHub signature), then copy it.
          </CardDescription>
        ) : null}
      </CardHeader>

      {isOpen ? (
        <CardContent className="space-y-4">
          {error ? <Alert variant="destructive">{error}</Alert> : null}

          {!currentEmail ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center">
              <p className="max-w-sm text-xs leading-relaxed text-slate-600">
                {language === "VI"
                  ? "Tạo email ứng tuyển bằng tiếng Việt kèm chữ ký SĐT, LinkedIn và GitHub từ CV."
                  : "Create an English application email highlighting your CV achievements and contact links."}
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleGenerate(language)}
                disabled={isGenerating}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Generate Email ({language})
                  </>
                )}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="email-subject" className="text-xs">
                  Subject
                </Label>
                <Input
                  id="email-subject"
                  value={currentEmail.subject}
                  onChange={(e) => updateField("subject", e.target.value)}
                  className="h-8 text-xs font-medium"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="email-body" className="text-xs">
                    Email Body
                  </Label>
                  {saveStatus !== "idle" ? (
                    <span
                      className={`text-[11px] ${
                        saveStatus === "error"
                          ? "text-red-600"
                          : saveStatus === "saved"
                            ? "text-emerald-600"
                            : "text-slate-500"
                      }`}
                    >
                      {saveStatus === "saving"
                        ? "Saving..."
                        : saveStatus === "saved"
                          ? "Saved"
                          : "Save failed"}
                    </span>
                  ) : null}
                </div>
                <Textarea
                  id="email-body"
                  rows={8}
                  value={currentEmail.body}
                  onChange={(e) => updateField("body", e.target.value)}
                  className="resize-y text-xs leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleGenerate(language)}
                  disabled={isGenerating}
                  className="h-8 px-2.5 text-xs"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isGenerating ? "animate-spin" : ""}`}
                  />
                  {isGenerating ? "Regenerating..." : "Regenerate"}
                </Button>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCopyEmail}
                    className="h-8 text-xs"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied ? "Copied Email" : "Copy Email"}
                  </Button>

                  {gmailCompose ? (
                    <a
                      href={gmailCompose.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open in Gmail
                    </a>
                  ) : null}
                </div>
              </div>

              {gmailCompose?.isTruncated ? (
                <p className="text-[11px] text-amber-700">
                  Email body exceeds Gmail URL limit; use Copy Email for the full text.
                </p>
              ) : null}
            </div>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
