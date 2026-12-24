import { existsSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { ApplicationStatus, JobLanguage, PrismaClient } from "@prisma/client";
import { seedQuestions } from "./seed-questions";

const rootEnvPath = path.resolve(import.meta.dirname, "../../../.env");
const appEnvPath = path.resolve(import.meta.dirname, "../.env");

if (existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}
if (existsSync(appEnvPath)) {
  process.loadEnvFile(appEnvPath);
}

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const demoPasswordHash = await bcrypt.hash("123123123123", 12);

  const demoUser = await prisma.user.upsert({
    where: { email: "demo@careeros.dev" },
    update: { name: "Cuong Pham", passwordHash: demoPasswordHash },
    create: {
      email: "demo@careeros.dev",
      name: "Cuong Pham",
      passwordHash: demoPasswordHash
    }
  });

  const sampleCvMarkdown = [
    "# Minh Tran",
    "[+84 901 234 567](tel:+84901234567) | [minh.tran@example.com](mailto:minh.tran@example.com) | [linkedin.com/in/minh-tran](https://linkedin.com/in/minh-tran) | Ho Chi Minh City",
    "",
    "Growth Marketing Manager | Paid Acquisition • Lifecycle CRM • Product-Led Growth",
    "",
    "## SUMMARY",
    "4+ years scaling B2B SaaS and consumer acquisition funnels across APAC with measurable CAC efficiency and full-funnel experiment velocity.",
    "",
    "## SKILLS",
    "**Growth & Acquisition:** Performance Marketing, Paid Acquisition, Lifecycle CRM, CRO, A/B Testing",
    "**Analytics & Tools:** HubSpot, GA4, SQL",
    "",
    "## WORK EXPERIENCE",
    "**APAC SaaS Ventures** — Growth Marketing Manager | Jan 2023 - Present",
    "- Managed paid acquisition and lifecycle CRM campaigns across Meta, Google Ads, and HubSpot.",
    "- Increased MQL-to-SQL conversion rate by 28% (from 14% to 18%) over 2 quarters by redesigning onboarding email drips and retargeting cohorts.",
    "- Cut Customer Acquisition Cost (CAC) by 22% across a $120K quarterly ad budget through weekly creative A/B testing and attribution modeling.",
    "- Collaborated with Product and Sales teams on GTM launches reaching 45,000+ active trial users.",
    "",
    "## EDUCATION",
    "**Ho Chi Minh City University of Economics** — B.A. in Marketing | 2017 - 2021"
  ].join("\n");

  const existingApp = await prisma.jobApplication.findFirst({
    where: {
      userId: demoUser.id,
      companyName: "FinFlow APAC",
      jobTitle: "Senior Growth Marketing Manager"
    },
    select: { id: true }
  });

  if (!existingApp) {
    await prisma.jobApplication.create({
      data: {
        userId: demoUser.id,
        companyName: "FinFlow APAC",
        jobTitle: "Senior Growth Marketing Manager",
        industryGroup: "marketing",
        discipline: "digital_growth",
        role: "growth_marketer",
        language: JobLanguage.EN,
        status: ApplicationStatus.SCANNED,
        jdText:
          "We are seeking a Senior Growth Marketing Manager to own paid acquisition, PLG onboarding activation, LTV/CAC optimization, experimentation velocity, and cross-functional GTM with Sales and Product. Experience with HubSpot, GA4, Mixpanel, SQL cohort queries, and B2B SaaS attribution required.",
        scannedCvText: sampleCvMarkdown,
        cvTextSnapshot: sampleCvMarkdown,
        scanResult: {
          create: {
            matchScore: 78,
            keyCompetencies: [
              "Paid Acquisition",
              "HubSpot",
              "GA4",
              "SQL"
            ],
            missingKeywords: ["Mixpanel", "LTV/CAC", "PLG Activation", "Experimentation Velocity"],
            jdKeywords: [
              "Paid Acquisition",
              "HubSpot",
              "GA4",
              "Mixpanel",
              "LTV/CAC",
              "PLG Activation",
              "Experimentation Velocity",
              "SQL"
            ],
            provider: "mock",
            xyzSuggestions: [
              {
                sectionContext: "APAC SaaS Ventures — Growth Marketing Manager",
                original:
                  "Managed paid acquisition and lifecycle CRM campaigns across Meta, Google Ads, and HubSpot.",
                rewritten:
                  "Scaled multi-channel B2B paid acquisition and HubSpot lifecycle workflows across Meta and Google Ads, improving LTV/CAC ratio by [metric]% and driving 45,000+ trial activations.",
                reason:
                  "Follows the Google XYZ formula (Accomplished X as measured by Y by doing Z) and replaces missing numbers with [metric]."
              }
            ],
            summary:
              "Strong alignment in paid acquisition, HubSpot CRM, and measurable CAC reduction. Adding PLG activation and Mixpanel experimentation metrics will sharpen senior-level positioning."
          }
        }
      }
    });
  }

  await seedQuestions(prisma);
}

main()
  .catch((error: unknown) => {
    console.error("Seed error:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
