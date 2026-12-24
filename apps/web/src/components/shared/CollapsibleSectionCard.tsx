"use client";

import * as React from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface CollapsibleSectionCardProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  leading?: React.ReactNode;
  titleSuffix?: React.ReactNode;
  headerActions?: React.ReactNode;
  collapsible?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (nextOpen: boolean) => void;
  toggleAriaLabel?: string;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

export function CollapsibleSectionCard({
  title,
  description,
  leading,
  titleSuffix,
  headerActions,
  collapsible = true,
  open,
  defaultOpen = true,
  onOpenChange,
  toggleAriaLabel,
  className,
  contentClassName,
  children,
}: CollapsibleSectionCardProps) {
  const [internalOpen, setInternalOpen] = React.useState(defaultOpen);
  const isControlled = typeof open === "boolean";
  const isOpen = collapsible ? (isControlled ? open : internalOpen) : true;

  const handleToggle = () => {
    const nextOpen = !isOpen;
    if (!isControlled) {
      setInternalOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  };

  return (
    <Card className={cn("min-w-0 max-w-full overflow-hidden", className)}>
      {/* Fixed py-3.5 padding and min-h-8 row so the title never jumps when actions toggle */}
      <CardHeader className="py-3.5">
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {leading}
            <CardTitle className="text-base">{title}</CardTitle>
            {titleSuffix}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {headerActions}
            {collapsible ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={isOpen}
                aria-label={toggleAriaLabel ?? "Toggle section"}
                onClick={handleToggle}
                className="h-7 w-7 shrink-0 p-0 text-slate-500 hover:text-slate-900"
              >
                {isOpen ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            ) : null}
          </div>
        </div>

        {isOpen && description ? (
          <CardDescription className="text-xs">{description}</CardDescription>
        ) : null}
      </CardHeader>

      {isOpen ? (
        <CardContent className={cn("pt-0", contentClassName)}>
          {children}
        </CardContent>
      ) : null}
    </Card>
  );
}
