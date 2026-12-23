"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clampPageNumber, getPaginationRange } from "@/lib/pagination";

export interface PaginationBarProps {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  ariaLabel?: string;
}

export function PaginationBar({
  page,
  totalPages,
  onPageChange,
  ariaLabel = "Pagination",
}: PaginationBarProps) {
  const jumpInputId = React.useId();
  const [jumpInput, setJumpInput] = React.useState("");
  const tokens = React.useMemo(
    () => getPaginationRange(page, totalPages),
    [page, totalPages],
  );

  if (totalPages <= 1) {
    return null;
  }

  const handleJumpSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const targetPage = clampPageNumber(jumpInput, totalPages);
    if (targetPage === null) return;
    setJumpInput("");
    if (targetPage !== page) {
      onPageChange(targetPage);
    }
  };

  return (
    <nav
      aria-label={ariaLabel}
      className="flex flex-wrap items-center justify-center gap-2 pt-2"
    >
      <div className="flex flex-wrap items-center justify-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="h-8 gap-1 px-2.5 text-xs"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Prev</span>
        </Button>

        {tokens.map((token, idx) =>
          token === "ellipsis" ? (
            <span
              key={`ellipsis-${idx}`}
              aria-hidden="true"
              className="px-1.5 text-xs text-slate-400"
            >
              …
            </span>
          ) : (
            <Button
              key={token}
              type="button"
              variant={token === page ? "default" : "outline"}
              size="sm"
              aria-current={token === page ? "page" : undefined}
              onClick={() => {
                if (token !== page) onPageChange(token);
              }}
              className={`h-8 min-w-8 px-2 text-xs ${
                token === page
                  ? "bg-slate-900 text-white hover:bg-slate-800"
                  : ""
              }`}
            >
              {token}
            </Button>
          ),
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="h-8 gap-1 px-2.5 text-xs"
        >
          <span>Next</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>

      <form
        onSubmit={handleJumpSubmit}
        className="flex items-center gap-1.5 text-xs text-slate-600"
      >
        <label htmlFor={jumpInputId} className="whitespace-nowrap">
          Go to page
        </label>
        <Input
          id={jumpInputId}
          type="number"
          inputMode="numeric"
          min={1}
          max={totalPages}
          value={jumpInput}
          onChange={(event) => setJumpInput(event.target.value)}
          placeholder={String(page)}
          aria-label="Enter page number"
          className="h-8 w-16 px-2 text-center text-xs"
        />
        <Button
          type="submit"
          variant="outline"
          size="sm"
          className="h-8 px-2.5 text-xs"
        >
          Go
        </Button>
      </form>
    </nav>
  );
}
