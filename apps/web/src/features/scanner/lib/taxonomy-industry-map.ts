import type { IndustryType } from "@career-os/shared";

const GROUP_TO_INDUSTRY: Record<string, IndustryType> = {
  it: "SOFTWARE_ENGINEERING",
  marketing: "MARKETING",
  sales: "SALES",
  finance: "FINANCE",
  hr: "HR",
  operations_cs: "OPERATIONS",
  logistics: "OPERATIONS",
  manufacturing: "OPERATIONS",
  design: "OTHER",
  consulting: "OTHER",
};

export function mapTaxonomyToScanIndustry(
  industryGroup?: string | null,
  discipline?: string | null,
): IndustryType {
  if (!industryGroup) return "OTHER";
  if (industryGroup === "it" && discipline === "product_management") {
    return "PRODUCT";
  }
  return GROUP_TO_INDUSTRY[industryGroup] ?? "OTHER";
}
