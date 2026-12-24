"use client";

import * as React from "react";
import { Plus, Sparkles } from "lucide-react";
import { AppModal } from "@/components/shared/AppModal";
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

  return (
    <>
      <Button
        type="button"
        onClick={() => setIsOpen(true)}
        className="h-9 gap-1.5 px-3.5 text-xs"
      >
        <Plus className="h-3.5 w-3.5" />
        New CV-JD Scan
      </Button>

      <AppModal
        open={isOpen}
        onClose={handleClose}
        size="2xl"
        disableClose={isSubmitting}
        closeOnBackdropClick={false}
        title={
          <span className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 shrink-0 text-slate-800" />
            <span>New CV-JD Scan</span>
          </span>
        }
      >
        <NewScanForm
          onCancel={handleClose}
          onSubmittingChange={setIsSubmitting}
        />
      </AppModal>
    </>
  );
}
