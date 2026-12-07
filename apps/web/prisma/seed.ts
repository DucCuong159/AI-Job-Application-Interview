import { existsSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { ApplicationStatus, Industry, JobLanguage, PrismaClient } from "@prisma/client";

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
  const demoPasswordHash = await bcrypt.hash("DemoPass123!", 12);

  const demoUser = await prisma.user.upsert({
    where: { email: "demo@careeros.dev" },
    update: { name: "Minh Tran (Demo Candidate)" },
    create: {
      email: "demo@careeros.dev",
      name: "Minh Tran (Demo Candidate)",
      passwordHash: demoPasswordHash
    }
  });

  const existingCv = await prisma.cvDocument.findFirst({
    where: { userId: demoUser.id, title: "Growth Marketing Lead CV v1" },
    select: { id: true }
  });

  const sampleCvText = [
    "MINH TRAN — GROWTH MARKETING MANAGER",
    "Ho Chi Minh City | minh.tran@example.com",
    "SUMMARY: 4+ years scaling B2B SaaS and consumer acquisition funnels across APAC.",
    "EXPERIENCE:",
    "- Managed paid acquisition and lifecycle CRM campaigns across Meta, Google Ads, and HubSpot.",
    "- Increased MQL-to-SQL conversion rate by 28% (from 14% to 18%) over 2 quarters by redesigning onboarding email drips and retargeting cohorts.",
    "- Cut Customer Acquisition Cost (CAC) by 22% across a $120K quarterly ad budget through weekly creative A/B testing and attribution modeling.",
    "- Collaborated with Product and Sales teams on GTM launches reaching 45,000+ active trial users.",
    "SKILLS: Performance Marketing, HubSpot, GA4, Cohort Analysis, SQL, CRO, Lifecycle CRM, A/B Testing"
  ].join("\n");

  const cv =
    existingCv ??
    (await prisma.cvDocument.create({
      data: {
        userId: demoUser.id,
        title: "Growth Marketing Lead CV v1",
        fileName: "minh-tran-growth-cv.txt",
        mimeType: "text/plain",
        fileSizeBytes: Buffer.byteLength(sampleCvText, "utf8"),
        contentText: sampleCvText
      }
    }));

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
        cvDocumentId: cv.id,
        companyName: "FinFlow APAC",
        jobTitle: "Senior Growth Marketing Manager",
        industry: Industry.MARKETING,
        language: JobLanguage.EN,
        status: ApplicationStatus.SCANNED,
        jdText:
          "We are seeking a Senior Growth Marketing Manager to own paid acquisition, PLG onboarding activation, LTV/CAC optimization, experimentation velocity, and cross-functional GTM with Sales and Product. Experience with HubSpot, GA4, Mixpanel, SQL cohort queries, and B2B SaaS attribution required.",
        scanResult: {
          create: {
            matchScore: 78,
            keyCompetencies: [
              "Paid Acquisition & CAC Optimization",
              "Lifecycle CRM & Funnel Conversion",
              "Cross-functional GTM Execution"
            ],
            missingKeywords: ["Mixpanel", "LTV/CAC", "PLG Activation", "Experimentation Velocity"],
            xyzSuggestions: [
              {
                original:
                  "Managed paid acquisition and lifecycle CRM campaigns across Meta, Google Ads, and HubSpot.",
                improved:
                  "Scaled multi-channel B2B paid acquisition and HubSpot lifecycle workflows across Meta and Google Ads, improving LTV/CAC ratio by 26% and driving 45,000+ PLG trial activations."
              }
            ],
            summary:
              "Strong alignment in paid acquisition, HubSpot CRM, and measurable CAC reduction. Adding PLG activation and Mixpanel experimentation metrics will sharpen senior-level positioning."
          }
        }
      }
    });
  }
}

main()
  .catch((error: unknown) => {
    console.error("Seed error:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
