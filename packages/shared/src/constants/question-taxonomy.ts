import type { IndustryType } from "./industries";
import { normalizeForSearch } from "../engine/text";

export interface TaxonomyRole {
  code: string;
  label: string;
}

export interface TaxonomyDiscipline {
  code: string;
  label: string;
  roles: readonly TaxonomyRole[];
}

export interface TaxonomyIndustryGroup {
  code: string;
  label: string;
  disciplines: readonly TaxonomyDiscipline[];
}

export const QUESTION_TAXONOMY: readonly TaxonomyIndustryGroup[] = [
  {
    code: "it",
    label: "INFORMATION TECHNOLOGY",
    disciplines: [
      {
        code: "software_engineering",
        label: "Software Engineering",
        roles: [
          { code: "software_engineer", label: "Software Engineer" },
          { code: "backend_developer", label: "Backend Developer" },
          { code: "frontend_developer", label: "Frontend Developer" },
          { code: "mobile_developer", label: "Mobile Developer" },
          { code: "fullstack_developer", label: "Fullstack Developer" },
          { code: "blockchain_engineer", label: "Blockchain Engineer" },
        ],
      },
      {
        code: "software_testing",
        label: "Software Testing",
        roles: [
          { code: "manual_qa", label: "Manual QA Engineer" },
          { code: "automation_qa", label: "Automation QA Engineer" },
          { code: "sdet", label: "SDET" },
        ],
      },
      {
        code: "ai",
        label: "Artificial Intelligence (AI)",
        roles: [
          { code: "ai_engineer", label: "AI Engineer" },
          { code: "ml_engineer", label: "Machine Learning Engineer" },
          { code: "nlp_engineer", label: "NLP / LLM Engineer" },
        ],
      },
      {
        code: "data_science",
        label: "Data Science",
        roles: [
          { code: "data_analyst", label: "Data Analyst" },
          { code: "data_engineer", label: "Data Engineer" },
          { code: "data_scientist", label: "Data Scientist" },
        ],
      },
      {
        code: "it_infrastructure",
        label: "IT Infrastructure and Operations",
        roles: [
          { code: "devops_engineer", label: "DevOps Engineer" },
          { code: "sre", label: "Site Reliability Engineer (SRE)" },
          { code: "cloud_architect", label: "Cloud Architect" },
        ],
      },
      {
        code: "product_management",
        label: "Product Management",
        roles: [
          { code: "product_manager", label: "Product Manager" },
          { code: "product_owner", label: "Product Owner" },
          { code: "business_analyst_it", label: "IT Business Analyst" },
        ],
      },
      {
        code: "game_development",
        label: "Game Development",
        roles: [
          { code: "unity_developer", label: "Unity Developer" },
          { code: "game_designer", label: "Game Designer" },
          { code: "unreal_developer", label: "Unreal Developer" },
        ],
      },
    ],
  },
  {
    code: "marketing",
    label: "MARKETING / PR / ADVERTISING",
    disciplines: [
      {
        code: "digital_growth",
        label: "Performance & Growth Marketing",
        roles: [
          { code: "performance_marketer", label: "Performance Marketing Specialist" },
          { code: "growth_marketer", label: "Growth Marketing Manager" },
          { code: "seo_specialist", label: "SEO Specialist" },
        ],
      },
      {
        code: "content_brand",
        label: "Content & Brand Marketing",
        roles: [
          { code: "content_marketer", label: "Content Marketing Specialist" },
          { code: "brand_manager", label: "Brand Manager" },
          { code: "social_media", label: "Social Media Specialist" },
        ],
      },
      {
        code: "pr_comms",
        label: "PR & Communications",
        roles: [
          { code: "pr_specialist", label: "PR Specialist" },
          { code: "communications_manager", label: "Communications Manager" },
          { code: "event_marketer", label: "Event Marketing Specialist" },
        ],
      },
    ],
  },
  {
    code: "sales",
    label: "SALES & BUSINESS DEVELOPMENT",
    disciplines: [
      {
        code: "b2b_sales",
        label: "B2B Sales",
        roles: [
          { code: "sales_executive", label: "Sales Executive" },
          { code: "sdr", label: "Sales Development Representative (SDR)" },
          { code: "account_executive", label: "Account Executive" },
        ],
      },
      {
        code: "account_bd",
        label: "Account Management & BD",
        roles: [
          { code: "account_manager", label: "Account Manager" },
          { code: "bd_executive", label: "Business Development Executive" },
          { code: "key_account_manager", label: "Key Account Manager" },
        ],
      },
    ],
  },
  {
    code: "finance",
    label: "FINANCE / BANKING / INSURANCE",
    disciplines: [
      {
        code: "fpa_corporate",
        label: "FP&A & Corporate Finance",
        roles: [
          { code: "financial_analyst", label: "Financial Analyst" },
          { code: "fpa_specialist", label: "FP&A Specialist" },
          { code: "investment_analyst", label: "Investment Analyst" },
        ],
      },
      {
        code: "accounting_audit",
        label: "Accounting, Audit & Tax",
        roles: [
          { code: "general_accountant", label: "General Accountant" },
          { code: "internal_auditor", label: "Internal Auditor" },
          { code: "tax_specialist", label: "Tax Specialist" },
        ],
      },
    ],
  },
  {
    code: "hr",
    label: "HR / ADMINISTRATION / LEGAL",
    disciplines: [
      {
        code: "talent_acquisition",
        label: "Talent Acquisition",
        roles: [
          { code: "recruiter", label: "Recruiter" },
          { code: "tech_recruiter", label: "IT Recruiter" },
          { code: "ta_lead", label: "Talent Acquisition Lead" },
        ],
      },
      {
        code: "hrbp_cb",
        label: "HRBP & C&B",
        roles: [
          { code: "hrbp", label: "HR Business Partner (HRBP)" },
          { code: "cb_specialist", label: "C&B Specialist" },
          { code: "ld_specialist", label: "L&D Specialist" },
        ],
      },
    ],
  },
  {
    code: "operations_cs",
    label: "CUSTOMER SERVICE & OPERATIONS",
    disciplines: [
      {
        code: "operations_mgmt",
        label: "Operations Management",
        roles: [
          { code: "operations_executive", label: "Operations Executive" },
          { code: "process_specialist", label: "Process Improvement Specialist" },
          { code: "project_coordinator", label: "Project Coordinator" },
        ],
      },
      {
        code: "customer_success",
        label: "Customer Success & Support",
        roles: [
          { code: "customer_success_manager", label: "Customer Success Manager" },
          { code: "cs_specialist", label: "Customer Support Specialist" },
          { code: "service_quality", label: "Service Quality Specialist" },
        ],
      },
    ],
  },
  {
    code: "logistics",
    label: "LOGISTICS / PROCUREMENT / SUPPLY CHAIN",
    disciplines: [
      {
        code: "supply_chain",
        label: "Supply Chain & Procurement",
        roles: [
          { code: "supply_chain_analyst", label: "Supply Chain Analyst" },
          { code: "procurement_specialist", label: "Procurement Specialist" },
          { code: "demand_planner", label: "Demand Planner" },
        ],
      },
      {
        code: "warehouse_freight",
        label: "Warehouse & Import/Export",
        roles: [
          { code: "warehouse_supervisor", label: "Warehouse Supervisor" },
          { code: "import_export", label: "Import/Export Executive" },
          { code: "logistics_coordinator", label: "Logistics Coordinator" },
        ],
      },
    ],
  },
  {
    code: "design",
    label: "DESIGN",
    disciplines: [
      {
        code: "product_design",
        label: "UI/UX & Product Design",
        roles: [
          { code: "ui_ux_designer", label: "UI/UX Designer" },
          { code: "product_designer", label: "Product Designer" },
          { code: "ux_researcher", label: "UX Researcher" },
        ],
      },
      {
        code: "brand_graphic",
        label: "Graphic & Motion Design",
        roles: [
          { code: "graphic_designer", label: "Graphic Designer" },
          { code: "motion_designer", label: "Motion Designer" },
          { code: "art_director", label: "Art Director" },
        ],
      },
    ],
  },
  {
    code: "manufacturing",
    label: "MANUFACTURING",
    disciplines: [
      {
        code: "production_qa",
        label: "Production & QA/QC",
        roles: [
          { code: "qa_qc_engineer", label: "QA/QC Engineer" },
          { code: "production_planner", label: "Production Planner" },
          { code: "industrial_engineer", label: "Industrial Engineer" },
        ],
      },
      {
        code: "maintenance_hse",
        label: "Maintenance & HSE",
        roles: [
          { code: "maintenance_engineer", label: "Maintenance Engineer" },
          { code: "hse_specialist", label: "HSE Specialist" },
          { code: "plant_supervisor", label: "Plant Supervisor" },
        ],
      },
    ],
  },
  {
    code: "consulting",
    label: "MANAGEMENT & PROFESSIONAL CONSULTING",
    disciplines: [
      {
        code: "management_ba",
        label: "Management & Strategy Consulting",
        roles: [
          { code: "management_consultant", label: "Management Consultant" },
          { code: "business_analyst", label: "Business Analyst" },
          { code: "strategy_analyst", label: "Strategy Analyst" },
        ],
      },
      {
        code: "tech_advisory",
        label: "Digital Transformation Advisory",
        roles: [
          { code: "erp_consultant", label: "ERP Consultant" },
          { code: "solutions_consultant", label: "Solutions Consultant" },
          { code: "risk_consultant", label: "Risk Consultant" },
        ],
      },
    ],
  },
];

const GROUP_MAP = new Map(QUESTION_TAXONOMY.map((g) => [g.code, g]));

/** Validates that a taxonomy path exists cleanly within QUESTION_TAXONOMY. */
export function validateTaxonomyPath(
  industryGroup: string,
  discipline?: string | null,
  role?: string | null,
): boolean {
  const group = GROUP_MAP.get(industryGroup);
  if (!group) return false;

  if (role && !discipline) {
    return false;
  }

  if (!discipline) {
    return true;
  }

  const disc = group.disciplines.find((d) => d.code === discipline);
  if (!disc) return false;

  if (!role) {
    return true;
  }

  return disc.roles.some((r) => r.code === role);
}

/** Resolves human-readable Vietnamese/display labels for a taxonomy path. */
export function getTaxonomyLabels(
  industryGroup?: string | null,
  discipline?: string | null,
  role?: string | null,
): {
  groupLabel: string | null;
  disciplineLabel: string | null;
  roleLabel: string | null;
} {
  if (!industryGroup) {
    return { groupLabel: null, disciplineLabel: null, roleLabel: null };
  }
  const group = GROUP_MAP.get(industryGroup);
  if (!group) {
    return { groupLabel: null, disciplineLabel: null, roleLabel: null };
  }
  const disc = discipline
    ? group.disciplines.find((d) => d.code === discipline)
    : undefined;
  const roleEntry =
    disc && role ? disc.roles.find((r) => r.code === role) : undefined;

  return {
    groupLabel: group.label,
    disciplineLabel: disc?.label ?? null,
    roleLabel: roleEntry?.label ?? null,
  };
}

/**
 * Filters the 3-level taxonomy tree accent-insensitively across group, discipline, and role labels.
 */
export function searchTaxonomy(query: string): TaxonomyIndustryGroup[] {
  const q = normalizeForSearch(query);
  if (!q) {
    return [...QUESTION_TAXONOMY];
  }

  const results: TaxonomyIndustryGroup[] = [];
  for (const group of QUESTION_TAXONOMY) {
    if (normalizeForSearch(group.label).includes(q)) {
      results.push(group);
      continue;
    }

    const matchedDisciplines: TaxonomyDiscipline[] = [];
    for (const disc of group.disciplines) {
      if (normalizeForSearch(disc.label).includes(q)) {
        matchedDisciplines.push(disc);
        continue;
      }

      const matchedRoles = disc.roles.filter((role) =>
        normalizeForSearch(role.label).includes(q),
      );
      if (matchedRoles.length > 0) {
        matchedDisciplines.push({ ...disc, roles: matchedRoles });
      }
    }

    if (matchedDisciplines.length > 0) {
      results.push({ ...group, disciplines: matchedDisciplines });
    }
  }

  return results;
}

/**
 * Maps a 3-level taxonomy path onto a broad internal IndustryType for
 * AI interview adapters and skill normalization rules.
 */
export function resolveBroadIndustryFromTaxonomy(
  industryGroup?: string | null,
  discipline?: string | null,
): IndustryType {
  if (!industryGroup) {
    return "OTHER";
  }
  if (industryGroup === "it") {
    return discipline === "product_management" ? "PRODUCT" : "SOFTWARE_ENGINEERING";
  }
  switch (industryGroup) {
    case "marketing":
      return "MARKETING";
    case "sales":
      return "SALES";
    case "finance":
      return "FINANCE";
    case "hr":
      return "HR";
    case "operations_cs":
    case "logistics":
    case "manufacturing":
      return "OPERATIONS";
    default:
      return "OTHER";
  }
}

/**
 * Fallback mapping from an AI-detected broad IndustryType to default taxonomy
 * columns when the user did not select a taxonomy path on scan creation.
 */
export function resolveDefaultTaxonomyFromIndustry(
  industry: IndustryType,
): { industryGroup: string | null; discipline: string | null; role: string | null } {
  switch (industry) {
    case "SOFTWARE_ENGINEERING":
      return { industryGroup: "it", discipline: null, role: null };
    case "PRODUCT":
      return { industryGroup: "it", discipline: "product_management", role: null };
    case "MARKETING":
      return { industryGroup: "marketing", discipline: null, role: null };
    case "SALES":
      return { industryGroup: "sales", discipline: null, role: null };
    case "FINANCE":
      return { industryGroup: "finance", discipline: null, role: null };
    case "HR":
      return { industryGroup: "hr", discipline: null, role: null };
    case "OPERATIONS":
      return { industryGroup: "operations_cs", discipline: null, role: null };
    default:
      return { industryGroup: null, discipline: null, role: null };
  }
}
