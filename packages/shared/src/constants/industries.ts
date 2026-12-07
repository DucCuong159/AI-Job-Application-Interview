export const INDUSTRIES = [
  "MARKETING",
  "SALES",
  "FINANCE",
  "PRODUCT",
  "HR",
  "OPERATIONS",
  "SOFTWARE_ENGINEERING",
  "OTHER"
] as const;

export type IndustryType = (typeof INDUSTRIES)[number];

export const INDUSTRY_LABELS: Record<IndustryType, string> = {
  MARKETING: "Marketing & Growth",
  SALES: "Sales & Business Development",
  FINANCE: "Finance & Accounting",
  PRODUCT: "Product Management",
  HR: "Human Resources & Talent",
  OPERATIONS: "Operations & Supply Chain",
  SOFTWARE_ENGINEERING: "Software Engineering",
  OTHER: "Other Industries"
};

