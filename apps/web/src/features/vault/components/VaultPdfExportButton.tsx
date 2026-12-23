"use client";

import * as React from "react";
import { VAULT_LABELS } from "@career-os/shared";
import { FileDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { VaultPdfPayload } from "./VaultPdfDocument";

interface VaultPdfExportButtonProps {
  payload: Omit<VaultPdfPayload, "exportedDate">;
  disabled?: boolean;
}

export function VaultPdfExportButton({
  payload,
  disabled = false,
}: VaultPdfExportButtonProps) {
  const [exporting, setExporting] = React.useState(false);
  const labels = VAULT_LABELS[payload.labelLanguage];

  const handleExport = async () => {
    if (disabled || exporting || payload.items.length === 0) return;
    setExporting(true);
    try {
      const { downloadVaultAsPdf } = await import("./VaultPdfDocument");
      const exportedDate = new Date().toISOString().slice(0, 10);
      await downloadVaultAsPdf({ ...payload, exportedDate });
      toast.success(
        payload.labelLanguage === "VI"
          ? `Đã xuất ${payload.items.length} câu hỏi ra PDF`
          : `Exported ${payload.items.length} questions to PDF`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "PDF export failed";
      toast.error(message);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Button
      type="button"
      size="sm"
      disabled={disabled || exporting || payload.items.length === 0}
      onClick={handleExport}
      className="h-9 gap-1.5 px-3.5 text-xs"
    >
      {exporting ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <FileDown className="h-3.5 w-3.5" />
      )}
      {labels.exportPdfLabel} ({payload.items.length})
    </Button>
  );
}
