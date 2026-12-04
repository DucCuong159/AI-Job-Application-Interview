import * as React from "react";
import { cn } from "@/lib/utils";

type AlertVariant = "default" | "destructive";

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: AlertVariant;
}

const ALERT_VARIANTS: Record<AlertVariant, string> = {
  default: "border-slate-200 bg-slate-50 text-slate-800",
  destructive: "border-red-200 bg-red-50 text-red-800"
};

export function Alert({ className, variant = "default", ...props }: AlertProps) {
  return (
    <div
      role="alert"
      className={cn("rounded-lg border px-4 py-3 text-sm", ALERT_VARIANTS[variant], className)}
      {...props}
    />
  );
}

