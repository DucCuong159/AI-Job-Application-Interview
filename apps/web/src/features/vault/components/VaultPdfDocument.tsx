"use client";

import * as React from "react";
import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
  pdf,
} from "@react-pdf/renderer";
import {
  VAULT_LABELS,
  type InterviewLanguage,
  type VaultApplicationOptionDto,
  type VaultQuestionItemDto,
} from "@career-os/shared";
import { ensurePdfFontsRegistered } from "@/lib/pdf-fonts";
import { VAULT_ROUND_LABELS, VAULT_SOURCE_LABELS } from "../lib/vault-filters";

export interface VaultPdfPayload {
  labelLanguage: InterviewLanguage;
  selectedApplications: readonly VaultApplicationOptionDto[];
  includeSummary: boolean;
  jdKeywords: readonly string[];
  missingKeywords: readonly string[];
  cvMetricHighlights: readonly string[];
  items: readonly VaultQuestionItemDto[];
  exportedDate: string;
}

const styles = StyleSheet.create({
  page: {
    fontFamily: "Be Vietnam Pro",
    fontSize: 9,
    color: "#0f172a",
    backgroundColor: "#ffffff",
    paddingTop: 34,
    paddingBottom: 42,
    paddingLeft: 34,
    paddingRight: 34,
  },
  title: {
    fontSize: 16,
    fontWeight: 700,
    color: "#0f172a",
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 8.5,
    color: "#475569",
    marginBottom: 10,
  },
  metaRow: {
    borderBottomWidth: 1,
    borderBottomColor: "#cbd5e1",
    paddingBottom: 8,
    marginBottom: 12,
  },
  metaText: {
    fontSize: 8,
    color: "#334155",
  },
  summaryBox: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 4,
    padding: 9,
    marginBottom: 12,
  },
  sectionHeading: {
    fontSize: 9.5,
    fontWeight: 700,
    color: "#0f172a",
    marginBottom: 4,
  },
  labelBold: {
    fontSize: 8,
    fontWeight: 700,
    color: "#334155",
    marginTop: 4,
    marginBottom: 2,
  },
  missingLabel: {
    fontSize: 8,
    fontWeight: 700,
    color: "#be123c",
    marginTop: 2,
    marginBottom: 2,
  },
  kwText: {
    fontSize: 8,
    color: "#1e293b",
    lineHeight: 1.4,
  },
  bulletLine: {
    fontSize: 8,
    color: "#1e293b",
    marginBottom: 2,
  },
  itemBlock: {
    borderTopWidth: 0.75,
    borderTopColor: "#cbd5e1",
    paddingTop: 8,
    marginBottom: 12,
  },
  itemHeader: {
    marginBottom: 4,
  },
  itemMeta: {
    fontSize: 7.5,
    color: "#475569",
    fontWeight: 700,
    marginBottom: 2,
  },
  questionText: {
    fontSize: 9.5,
    fontWeight: 700,
    color: "#0f172a",
    lineHeight: 1.38,
  },
  redFlagBox: {
    backgroundColor: "#fff1f2",
    padding: 5,
    borderRadius: 3,
    marginTop: 3,
    marginBottom: 3,
  },
  redFlagTitle: {
    fontSize: 7.5,
    fontWeight: 700,
    color: "#9f1239",
    marginBottom: 1,
  },
  redFlagText: {
    fontSize: 8,
    color: "#881337",
  },
  answerBox: {
    backgroundColor: "#f8fafc",
    paddingLeft: 6,
    paddingTop: 4,
    paddingBottom: 4,
    paddingRight: 6,
    borderRadius: 3,
    marginTop: 2,
    marginBottom: 4,
  },
  answerTitle: {
    fontSize: 7.5,
    fontWeight: 700,
    color: "#334155",
    marginBottom: 1,
  },
  answerText: {
    fontSize: 8,
    color: "#1e293b",
    lineHeight: 1.4,
  },
  critiqueText: {
    fontSize: 8,
    color: "#334155",
    marginTop: 2,
    marginBottom: 3,
  },
  goldenBox: {
    backgroundColor: "#f0fdf4",
    padding: 6,
    borderRadius: 3,
    marginTop: 3,
  },
  goldenTitle: {
    fontSize: 7.5,
    fontWeight: 700,
    color: "#166534",
    marginBottom: 2,
  },
  goldenText: {
    fontSize: 8.5,
    color: "#0f172a",
    lineHeight: 1.45,
  },
  footerLine: {
    position: "absolute",
    bottom: 18,
    left: 34,
    right: 34,
    borderTopWidth: 0.5,
    borderTopColor: "#cbd5e1",
    paddingTop: 5,
  },
  footerText: {
    fontSize: 7.5,
    color: "#64748b",
  },
  footerPageNumber: {
    position: "absolute",
    bottom: 18,
    right: 34,
    fontSize: 7.5,
    color: "#64748b",
    textAlign: "right",
  },
});

function VaultPdfDocument({ payload }: { payload: VaultPdfPayload }) {
  const labels = VAULT_LABELS[payload.labelLanguage];
  const appSummary = payload.selectedApplications
    .map((app) => `${app.jobTitle} (${app.companyName})`)
    .join("  •  ");

  return (
    <Document title={labels.title}>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{labels.title}</Text>
        <Text style={styles.subtitle}>{labels.subtitle}</Text>

        <View style={styles.metaRow}>
          {appSummary ? (
            <Text style={styles.metaText}>
              {labels.selectedAppsLabel}: {appSummary}
            </Text>
          ) : null}
          <Text style={styles.metaText}>
            {labels.exportedAtLabel}: {payload.exportedDate}  •  {payload.items.length} {labels.questionsTitle}
          </Text>
        </View>

        {payload.includeSummary &&
        (payload.missingKeywords.length > 0 ||
          payload.jdKeywords.length > 0 ||
          payload.cvMetricHighlights.length > 0) ? (
          <View style={styles.summaryBox}>
            {payload.missingKeywords.length > 0 ? (
              <View>
                <Text style={styles.missingLabel}>{labels.missingKeywordsTitle}</Text>
                <Text style={styles.kwText}>{payload.missingKeywords.join("  •  ")}</Text>
              </View>
            ) : null}
            {payload.jdKeywords.length > 0 ? (
              <View>
                <Text style={styles.labelBold}>{labels.jdKeywordsTitle}</Text>
                <Text style={styles.kwText}>{payload.jdKeywords.join("  •  ")}</Text>
              </View>
            ) : null}
            {payload.cvMetricHighlights.length > 0 ? (
              <View>
                <Text style={styles.labelBold}>{labels.cvMetricsTitle}</Text>
                {payload.cvMetricHighlights.map((line, idx) => (
                  <Text key={`metric-${idx}`} style={styles.bulletLine}>
                    • {line}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        <Text style={styles.sectionHeading}>{labels.questionsTitle}</Text>

        {payload.items.map((item, idx) => (
          <View key={item.id} style={styles.itemBlock}>
            {/* Keep question header together; allow long goldenAnswer to break across pages */}
            <View style={styles.itemHeader} wrap={false}>
              <Text style={styles.itemMeta}>
                #{idx + 1}  [{item.assessment}
                {item.score !== null ? ` · ${item.score}/100` : ""}]  {VAULT_SOURCE_LABELS[item.source]}  •  {VAULT_ROUND_LABELS[item.roundType]}  •  {item.companyName}
              </Text>
              <Text style={styles.questionText}>{item.question}</Text>
            </View>

            {item.candidateAnswer.trim().length > 0 ? (
              <View style={styles.answerBox}>
                <Text style={styles.answerTitle}>{labels.candidateAnswerLabel}</Text>
                <Text style={styles.answerText}>{item.candidateAnswer}</Text>
              </View>
            ) : null}

            {item.redFlags.length > 0 ? (
              <View style={styles.redFlagBox}>
                <Text style={styles.redFlagTitle}>{labels.redFlagsLabel}</Text>
                {item.redFlags.map((flag, rfIdx) => (
                  <Text key={`${item.id}-rf-${rfIdx}`} style={styles.redFlagText}>
                    • {flag}
                  </Text>
                ))}
              </View>
            ) : null}

            {item.critique && item.critique.trim() !== item.redFlags.join(" ").trim() ? (
              <Text style={styles.critiqueText}>
                {labels.critiqueLabel}: {item.critique}
              </Text>
            ) : null}

            {item.missingPoints.length > 0 ? (
              <Text style={styles.critiqueText}>
                {labels.missingPointsLabel}: {item.missingPoints.join("; ")}
              </Text>
            ) : null}

            {item.goldenAnswer ? (
              <View style={styles.goldenBox}>
                <Text style={styles.goldenTitle}>{labels.goldenAnswerLabel}</Text>
                <Text style={styles.goldenText}>{item.goldenAnswer}</Text>
              </View>
            ) : null}
          </View>
        ))}

        <View style={styles.footerLine} fixed>
          <Text style={styles.footerText}>
            {labels.title} — {payload.exportedDate}
          </Text>
        </View>
        <Text
          style={styles.footerPageNumber}
          fixed
          render={({ pageNumber, totalPages }) =>
            `${labels.pageLabel} ${pageNumber} / ${totalPages}`
          }
        />
      </Page>
    </Document>
  );
}

/**
 * Dynamically loaded entry point so `@react-pdf/renderer` is split out of the main `/vault` bundle.
 */
export async function downloadVaultAsPdf(payload: VaultPdfPayload): Promise<void> {
  ensurePdfFontsRegistered();
  const blob = await pdf(<VaultPdfDocument payload={payload} />).toBlob();
  const objectUrl = URL.createObjectURL(blob);
  const fileName = `Interview-Prep-Vault-${payload.exportedDate}.pdf`;

  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}
