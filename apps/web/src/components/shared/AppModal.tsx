"use client";

import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export type AppModalSize = "md" | "lg" | "xl" | "2xl" | "5xl";

const MODAL_SIZE_CLASS: Record<AppModalSize, string> = {
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-xl",
  "2xl": "max-w-2xl",
  "5xl": "max-w-5xl",
};

export interface AppModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  ariaLabel?: string;
  size?: AppModalSize;
  closeOnBackdropClick?: boolean;
  disableClose?: boolean;
  className?: string;
  bodyClassName?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Shared modal shell with fixed header & optional fixed footer so zooming or
 * small viewports scroll only the body region without pushing actions off-screen.
 */
export function AppModal({
  open,
  onClose,
  title,
  ariaLabel,
  size = "2xl",
  closeOnBackdropClick = false,
  disableClose = false,
  className,
  bodyClassName,
  footer,
  children,
}: AppModalProps) {
  const titleId = React.useId();

  React.useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !disableClose) {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, disableClose, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={() => {
        if (closeOnBackdropClick && !disableClose) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : titleId}
        className={cn(
          "flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl",
          MODAL_SIZE_CLASS[size],
          className,
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-5 py-3.5">
          <h2 id={titleId} className="min-w-0 truncate text-base font-bold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close modal"
            disabled={disableClose}
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className={cn("min-h-0 flex-1 overflow-y-auto p-5", bodyClassName)}>
          {children}
        </div>

        {footer ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-white px-5 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
