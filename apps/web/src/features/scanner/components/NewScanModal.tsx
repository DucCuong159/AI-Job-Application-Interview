"use client";

import * as React from "react";
import { Plus, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NewScanForm } from "./NewScanForm";

export function NewScanModal() {
  const [isOpen, setIsOpen] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleClose = React.useCallback(() => {
    if (!isSubmitting) {
      setIsOpen(false);
    }
  }, [isSubmitting]);

  React.useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        handleClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, handleClose]);

  return (
    <>
      <Button type="button" onClick={() => setIsOpen(true)}>
        <Plus className="h-4 w-4" />
        New CV-JD Scan
      </Button>

      {isOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-[1px]"
          onClick={handleClose}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-scan-modal-title"
            className="my-8 w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
              <div>
                <h2
                  id="new-scan-modal-title"
                  className="flex items-center gap-2 text-lg font-semibold text-slate-900"
                >
                  <Sparkles className="h-5 w-5 text-slate-800" />
                  New CV-JD Scan
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Upload your resume (.pdf) or paste CV text directly alongside
                  a Job Description to launch ATS diagnostics and the Markdown
                  CV Studio.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={handleClose}
                disabled={isSubmitting}
                className="rounded-lg bg-slate-100 p-1.5 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-6 py-5">
              <NewScanForm
                onCancel={handleClose}
                onSubmittingChange={setIsSubmitting}
              />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
