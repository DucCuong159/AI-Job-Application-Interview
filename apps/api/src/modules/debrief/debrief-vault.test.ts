import { describe, expect, it } from "vitest";
import { buildInterviewVault, type VaultApplicationRecord } from "./debrief-vault";
import type { VaultApplicationOptionDto } from "@career-os/shared";

const baseOptions: VaultApplicationOptionDto[] = [
  {
    id: "app_1",
    companyName: "Viettel IDC",
    jobTitle: "Frontend Engineer",
    industryGroup: "it",
    discipline: "software_engineering",
    role: "frontend_developer",
    language: "VI",
    matchScore: 77,
    debriefCount: 1,
    mockCount: 2,
  },
  {
    id: "app_2",
    companyName: "FinFlow APAC",
    jobTitle: "Senior Frontend Engineer",
    industryGroup: "it",
    discipline: "software_engineering",
    role: "frontend_developer",
    language: "EN",
    matchScore: 82,
    debriefCount: 1,
    mockCount: 1,
  },
];

function makeApplications(): VaultApplicationRecord[] {
  return [
    {
      id: "app_1",
      companyName: "Viettel IDC",
      jobTitle: "Frontend Engineer",
      language: "VI",
      cvTextSnapshot: "- Optimized tree rendering from 10s to <1s for 7,000 nodes.\n- Team player.",
      scannedCvText: "- Fallback metric 50%.",
      scanResult: {
        jdKeywords: ["React", "TypeScript", "WebSocket", "Docker"],
        missingKeywords: ["Docker", "Kubernetes"],
      },
      debriefs: [
        {
          roundType: "SPECIALIST_TECHNICAL",
          createdAt: new Date("2026-12-20T10:00:00.000Z"),
          items: [
            {
              id: "di_1",
              question: "Explain React reconciliation",
              candidateAnswer: "It compares DOM trees.",
              score: 45,
              critique: "Missed keys and Fiber scheduling.",
              redFlagsJson: ["Inaccurate virtual DOM description"],
              missingPointsJson: ["Key stability", "Fiber"],
              goldenAnswer: "React compares Fiber trees using element type and key.",
              createdAt: new Date("2026-12-20T10:00:00.000Z"),
            },
            {
              id: "di_2",
              question: "Tell me about yourself",
              candidateAnswer: "I am a FE dev.",
              score: 65,
              critique: "Too brief.",
              redFlagsJson: [],
              missingPointsJson: ["Impact metrics"],
              goldenAnswer: "I am a Frontend Engineer with 2 years at Samsung R&D...",
              createdAt: new Date("2026-12-20T10:05:00.000Z"),
            },
            {
              id: "di_strong",
              question: "What is TypeScript strict mode?",
              candidateAnswer: "Enables strictNullChecks and noImplicitAny.",
              score: 88,
              critique: "Clear and accurate.",
              redFlagsJson: [],
              missingPointsJson: [],
              goldenAnswer: "Strict mode activates a family of type-safety checks.",
              createdAt: new Date("2026-12-20T10:10:00.000Z"),
            },
          ],
        },
      ],
      interviewSessions: [
        {
          id: "sess_coach_aborted",
          roundType: "HR_SCREENING",
          updatedAt: new Date("2026-12-21T08:00:00.000Z"),
          messages: [
            {
              role: "INTERVIEWER",
              stageOrder: 1,
              content: "Why do you want to join Viettel IDC?",
              feedbackJson: null,
              sequenceNo: 1,
            },
            {
              role: "CANDIDATE",
              stageOrder: 1,
              content: "Because it is a big company.",
              feedbackJson: {
                scoreOutOf10: 6,
                strengths: ["Polite tone"],
                blindSpots: ["No link to cloud/DBaaS products"],
                optimalAnswer: "I want to apply my large-scale UI experience to Viettel Cloud.",
              },
              sequenceNo: 2,
            },
            {
              role: "INTERVIEWER",
              stageOrder: 2,
              content: "Broken feedback turn?",
              feedbackJson: null,
              sequenceNo: 3,
            },
            {
              role: "CANDIDATE",
              stageOrder: 2,
              content: "Whatever",
              feedbackJson: { bad: "shape" },
              sequenceNo: 4,
            },
          ],
          scorecard: {
            status: "COMPLETED",
            payload: {
              overallScore: 60,
              hireVerdict: "LEAN_HIRE",
              summary: "Should be skipped because Coach feedback exists",
              dimensions: [
                { key: "d1", label: "Fit", score: 60, summary: "Ok" },
                { key: "d2", label: "Comm", score: 60, summary: "Ok" },
                { key: "d3", label: "Tech", score: 60, summary: "Ok" },
              ],
              strengths: ["Clear"],
              gaps: ["Depth"],
              evidence: [
                {
                  questionExcerpt: "SHOULD_NOT_APPEAR",
                  candidateExcerpt: "Skipped",
                  assessment: "WEAK",
                  feedback: "Should be ignored",
                },
              ],
              actionPlan: [{ priority: "HIGH", topic: "Fit", action: "Study company" }],
            },
          },
        },
        {
          id: "sess_scorecard_only",
          roundType: "CEO_EXECUTIVE",
          updatedAt: new Date("2026-12-21T09:00:00.000Z"),
          messages: [
            {
              role: "INTERVIEWER",
              stageOrder: 1,
              content: "How do you measure ROI?",
              feedbackJson: null,
              sequenceNo: 1,
            },
            {
              role: "CANDIDATE",
              stageOrder: 1,
              content: "By speed.",
              feedbackJson: null,
              sequenceNo: 2,
            },
          ],
          scorecard: {
            status: "COMPLETED",
            payload: {
              overallScore: 72,
              hireVerdict: "HIRE",
              summary: "Solid",
              dimensions: [
                { key: "d1", label: "ROI", score: 70, summary: "Ok" },
                { key: "d2", label: "Lead", score: 75, summary: "Ok" },
                { key: "d3", label: "Risk", score: 70, summary: "Ok" },
              ],
              strengths: ["Structured"],
              gaps: ["Metrics"],
              evidence: [
                {
                  questionExcerpt: "How do you measure ROI?",
                  candidateExcerpt: "By speed.",
                  assessment: "ADEQUATE",
                  feedback: "Tie engineering speed to revenue or cost savings.",
                  suggestedAnswer: "Track conversion lift and infra cost per request.",
                },
                {
                  questionExcerpt: "Strong leadership story",
                  candidateExcerpt: "Mentored 4 juniors.",
                  assessment: "STRONG",
                  feedback: "Great ownership.",
                },
              ],
              actionPlan: [{ priority: "MEDIUM", topic: "ROI", action: "Quantify impact" }],
            },
          },
        },
      ],
    },
    {
      id: "app_2",
      companyName: "FinFlow APAC",
      jobTitle: "Senior Frontend Engineer",
      language: "EN",
      cvTextSnapshot: "",
      scannedCvText: "- Reduced bundle size by 42% in Next.js app.",
      scanResult: {
        jdKeywords: ["react", "Next.js", "Performance"],
        missingKeywords: ["docker", "Observability"],
      },
      debriefs: [
        {
          roundType: "HR_SCREENING",
          createdAt: new Date("2026-12-21T11:00:00.000Z"),
          items: [
            {
              id: "di_dup_lower",
              question: "  Tell me about yourself? ",
              candidateAnswer: "Better answer attempt but lower score.",
              score: 40,
              critique: "Unstructured pitch.",
              redFlagsJson: ["Rambling"],
              missingPointsJson: [],
              goldenAnswer: "Use Present-Past-Future in 90 seconds.",
              createdAt: new Date("2026-12-21T11:00:00.000Z"),
            },
          ],
        },
      ],
      interviewSessions: [
        {
          id: "sess_corrupt",
          roundType: "OFFER_NEGOTIATION",
          updatedAt: new Date("2026-12-21T12:00:00.000Z"),
          messages: [],
          scorecard: { status: "COMPLETED", payload: { corrupt: true } },
        },
      ],
    },
  ];
}

describe("buildInterviewVault", () => {
  it("merges Debrief, Coach Mode, and Scorecard items; drops scorecard evidence when Coach exists; skips corrupt payloads; deduplicates exact questions keeping lowest score", () => {
    const vault = buildInterviewVault({
      scope: "weak",
      selectedApplicationIds: ["app_1", "app_2"],
      availableApplications: baseOptions,
      applications: makeApplications(),
    });

    // Label language tie (1 VI, 1 EN) -> EN
    expect(vault.labelLanguage).toBe("EN");

    // No SHOULD_NOT_APPEAR, no strong items in weak scope
    expect(vault.items.map((i) => i.question)).not.toContain("SHOULD_NOT_APPEAR");
    expect(vault.items.map((i) => i.question)).not.toContain("What is TypeScript strict mode?");
    expect(vault.items.map((i) => i.question)).not.toContain("Strong leadership story");

    // Deduplicated "Tell me about yourself" kept the lower score (40 from app_2)
    const pitchItems = vault.items.filter((i) =>
      i.question.toLowerCase().includes("tell me about yourself"),
    );
    expect(pitchItems).toHaveLength(1);
    expect(pitchItems[0]?.id).toBe("di_dup_lower");
    expect(pitchItems[0]?.score).toBe(40);
    expect(pitchItems[0]?.assessment).toBe("CRITICAL");

    // Order: CRITICAL (40, 45) -> WEAK (60) -> ADEQUATE (null)
    expect(vault.items.map((i) => i.id)).toEqual([
      "di_dup_lower",
      "di_1",
      "sess_coach_aborted:2",
      "sess_scorecard_only:0",
    ]);

    // Coach Mode score scaled 6 -> 60
    const coachItem = vault.items.find((i) => i.source === "MOCK_COACH");
    expect(coachItem?.score).toBe(60);
    expect(coachItem?.assessment).toBe("WEAK");
    expect(coachItem?.stageOrder).toBe(1);

    // Keywords prioritized by application frequency & case-insensitively deduped
    expect(vault.jdKeywords[0]?.toLowerCase()).toBe("react");
    expect(vault.missingKeywords[0]?.toLowerCase()).toBe("docker");

    // CV highlights fall back to scannedCvText when cvTextSnapshot is empty
    expect(vault.cvMetricHighlights).toEqual([
      "Optimized tree rendering from 10s to <1s for 7,000 nodes.",
      "Reduced bundle size by 42% in Next.js app.",
    ]);

    expect(vault.stats).toEqual({
      totalItems: 4,
      debriefItems: 2,
      mockCoachItems: 1,
      mockScorecardItems: 1,
      criticalCount: 2,
      weakCount: 1,
    });
  });

  it("includes STRONG items when scope is all and resolves majority VI label language", () => {
    const apps = makeApplications().slice(0, 1);
    const vault = buildInterviewVault({
      scope: "all",
      selectedApplicationIds: ["app_1"],
      availableApplications: baseOptions,
      applications: apps,
    });

    expect(vault.labelLanguage).toBe("VI");
    expect(vault.items.some((i) => i.id === "di_strong")).toBe(true);
    expect(vault.items.some((i) => i.question === "Strong leadership story")).toBe(true);
    // Last items are STRONG sorted score ASC, null last
    expect(vault.items[vault.items.length - 1]?.question).toBe("Strong leadership story");
  });

  it("prefers ADEQUATE scorecard evidence (null score) over a duplicate STRONG debrief item (score >= 70)", () => {
    const now = new Date("2026-12-22T10:00:00.000Z");
    const app: VaultApplicationRecord = {
      id: "app_dup",
      companyName: "Acme",
      jobTitle: "Frontend Engineer",
      language: "EN",
      cvTextSnapshot: "",
      scannedCvText: "",
      scanResult: null,
      debriefs: [
        {
          roundType: "SPECIALIST_TECHNICAL",
          createdAt: now,
          items: [
            {
              id: "di_strong_dup",
              question: "How do you handle caching?",
              candidateAnswer: "Strong debrief answer.",
              score: 82,
              critique: "Great depth.",
              redFlagsJson: [],
              missingPointsJson: [],
              goldenAnswer: "Cache with invalidation.",
              createdAt: now,
            },
          ],
        },
      ],
      interviewSessions: [
        {
          id: "sess_adequate_dup",
          roundType: "SPECIALIST_TECHNICAL",
          updatedAt: now,
          messages: [],
          scorecard: {
            status: "COMPLETED",
            payload: {
              overallScore: 68,
              hireVerdict: "LEAN_HIRE",
              summary: "Needs sharper caching trade-offs.",
              dimensions: [
                { key: "d1", label: "Tech", score: 68, summary: "Ok" },
                { key: "d2", label: "Comm", score: 70, summary: "Ok" },
                { key: "d3", label: "Fit", score: 65, summary: "Ok" },
              ],
              strengths: ["Clear"],
              gaps: ["Caching"],
              evidence: [
                {
                  questionExcerpt: "How do you handle caching?",
                  candidateExcerpt: "I just cache everything.",
                  assessment: "ADEQUATE",
                  feedback: "Mention cache invalidation and TTL trade-offs.",
                  suggestedAnswer: "Use stale-while-revalidate with bounded TTL.",
                },
              ],
              actionPlan: [{ priority: "HIGH", topic: "Caching", action: "Review TTL" }],
            },
          },
        },
      ],
    };

    const vault = buildInterviewVault({
      scope: "weak",
      selectedApplicationIds: ["app_dup"],
      availableApplications: [],
      applications: [app],
    });

    expect(vault.items).toHaveLength(1);
    expect(vault.items[0]?.id).toBe("sess_adequate_dup:0");
    expect(vault.items[0]?.assessment).toBe("ADEQUATE");
    expect(vault.items[0]?.score).toBeNull();
  });

  it("removes missingKeywords from jdKeywords so the two lists do not overlap", () => {
    const app: VaultApplicationRecord = {
      id: "app_kw",
      companyName: "Acme",
      jobTitle: "Frontend Dev",
      language: "EN",
      cvTextSnapshot: "React TypeScript",
      scannedCvText: "React TypeScript",
      scanResult: {
        jdKeywords: ["React", "TypeScript", "Docker", "Kubernetes"],
        missingKeywords: ["docker", "Kubernetes"],
      },
      debriefs: [],
      interviewSessions: [],
    };

    const vault = buildInterviewVault({
      scope: "weak",
      selectedApplicationIds: ["app_kw"],
      availableApplications: [],
      applications: [app],
    });

    expect(vault.missingKeywords).toEqual(["docker", "Kubernetes"]);
    expect(vault.jdKeywords).toEqual(["React", "TypeScript"]);
  });

  it("maps MOCK_SCORECARD scoreOutOf10, strengths, and blindSpots into Vault items", () => {
    const now = new Date("2026-12-24T00:00:00.000Z");
    const app: VaultApplicationRecord = {
      id: "app_sc",
      companyName: "Acme",
      jobTitle: "Backend Dev",
      language: "EN",
      cvTextSnapshot: "Node.js",
      scannedCvText: "Node.js",
      scanResult: null,
      debriefs: [],
      interviewSessions: [
        {
          id: "sess_sc",
          roundType: "SPECIALIST_TECHNICAL",
          updatedAt: now,
          messages: [],
          scorecard: {
            status: "COMPLETED",
            payload: {
              overallScore: 60,
              hireVerdict: "LEAN_HIRE",
              summary: "Summary",
              dimensions: [
                { key: "d1", label: "Tech", score: 60, summary: "Ok" },
                { key: "d2", label: "Comm", score: 60, summary: "Ok" },
                { key: "d3", label: "Fit", score: 60, summary: "Ok" },
              ],
              strengths: ["Honest"],
              gaps: ["Depth"],
              evidence: [
                {
                  questionExcerpt: "Explain Redis eviction policies.",
                  candidateExcerpt: "[Candidate skipped this question]",
                  assessment: "WEAK",
                  scoreOutOf10: 0,
                  strengths: ["Skipped honestly"],
                  blindSpots: ["Missed LRU vs LFU trade-offs"],
                  feedback: "Skipped question; study the optimal answer below.",
                  suggestedAnswer: "Use allkeys-lru for cache workloads.",
                },
              ],
              actionPlan: [{ priority: "HIGH", topic: "Redis", action: "Review eviction" }],
            },
          },
        },
      ],
    };

    const vault = buildInterviewVault({
      scope: "weak",
      selectedApplicationIds: ["app_sc"],
      availableApplications: [],
      applications: [app],
    });

    expect(vault.items).toHaveLength(1);
    expect(vault.items[0]?.score).toBe(0);
    expect(vault.items[0]?.strengths).toEqual(["Skipped honestly"]);
    expect(vault.items[0]?.redFlags).toEqual(["Missed LRU vs LFU trade-offs"]);
    expect(vault.items[0]?.goldenAnswer).toBe("Use allkeys-lru for cache workloads.");
  });
});
