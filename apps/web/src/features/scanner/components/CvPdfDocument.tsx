"use client";

import * as React from "react";
import {
  Document,
  Font,
  Link,
  Page,
  StyleSheet,
  Text,
  View,
  pdf
} from "@react-pdf/renderer";
import {
  paginateCvBlocks,
  parseCvMarkdownAst,
  resolveA4Layout,
  type CvBlock,
  type CvInlineRun,
  type CvTypographySettings,
  type ResolvedA4Layout
} from "../lib/cv-markdown-ast";

let fontsRegistered = false;

function registerFontVariants(family: string, filePrefix: string): void {
  Font.register({
    family,
    fonts: [
      { src: `/fonts/${filePrefix}-Regular.ttf`, fontWeight: 400, fontStyle: "normal" },
      { src: `/fonts/${filePrefix}-Bold.ttf`, fontWeight: 700, fontStyle: "normal" },
      { src: `/fonts/${filePrefix}-Italic.ttf`, fontWeight: 400, fontStyle: "italic" },
      { src: `/fonts/${filePrefix}-BoldItalic.ttf`, fontWeight: 700, fontStyle: "italic" }
    ]
  });
}

function ensurePdfFontsRegistered(): void {
  if (fontsRegistered) return;
  registerFontVariants("Roboto", "Roboto");
  registerFontVariants("Be Vietnam Pro", "BeVietnamPro");
  registerFontVariants("Tinos", "Tinos");
  Font.registerHyphenationCallback((word) => [word]);
  fontsRegistered = true;
}

function createPdfStyles(layout: ResolvedA4Layout) {
  return StyleSheet.create({
    page: {
      fontFamily: layout.fontFamily,
      backgroundColor: "#ffffff",
      color: "#0f172a",
      paddingTop: layout.PADDING_Y_PT,
      paddingBottom: layout.PADDING_Y_PT,
      paddingLeft: layout.PADDING_X_PT,
      paddingRight: layout.PADDING_X_PT
    },
    h1: {
      fontSize: layout.H1_FONT_SIZE_PT,
      lineHeight: layout.H1_LINE_HEIGHT_PT / layout.H1_FONT_SIZE_PT,
      fontWeight: 700,
      color: "#0f172a",
      textAlign: "center",
      marginBottom: 4
    },
    h2: {
      fontSize: layout.H2_FONT_SIZE_PT,
      lineHeight: layout.H2_LINE_HEIGHT_PT / layout.H2_FONT_SIZE_PT,
      fontWeight: 700,
      color: "#0f172a",
      letterSpacing: 0.4,
      borderBottomWidth: 1,
      borderBottomColor: "#cbd5e1",
      borderBottomStyle: "solid",
      paddingBottom: 2.5,
      marginTop: 10,
      marginBottom: 4.5
    },
    h3: {
      fontSize: layout.H3_FONT_SIZE_PT,
      lineHeight: layout.H3_LINE_HEIGHT_PT / layout.H3_FONT_SIZE_PT,
      fontWeight: 700,
      color: "#1e293b",
      marginTop: 5,
      marginBottom: 2
    },
    paragraph: {
      fontSize: layout.BODY_FONT_SIZE_PT,
      lineHeight: layout.BODY_LINE_HEIGHT_PT / layout.BODY_FONT_SIZE_PT,
      color: "#1e293b",
      marginBottom: 4
    },
    paragraphRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: 8,
      marginBottom: 4
    },
    paragraphFlex: {
      flex: 1,
      fontSize: layout.BODY_FONT_SIZE_PT,
      lineHeight: layout.BODY_LINE_HEIGHT_PT / layout.BODY_FONT_SIZE_PT,
      color: "#1e293b"
    },
    rightDate: {
      flexShrink: 0,
      fontSize: layout.BODY_FONT_SIZE_PT,
      lineHeight: layout.BODY_LINE_HEIGHT_PT / layout.BODY_FONT_SIZE_PT,
      color: "#1e293b"
    },
    contactLine: {
      fontSize: layout.CONTACT_FONT_SIZE_PT,
      lineHeight: layout.CONTACT_LINE_HEIGHT_PT / layout.CONTACT_FONT_SIZE_PT,
      color: "#334155",
      textAlign: "center",
      marginBottom: 3.5
    },
    jobTitleLine: {
      fontSize: layout.JOB_TITLE_FONT_SIZE_PT,
      lineHeight: layout.JOB_TITLE_LINE_HEIGHT_PT / layout.JOB_TITLE_FONT_SIZE_PT,
      fontWeight: 500,
      color: "#1e293b",
      textAlign: "center",
      marginBottom: 3.5
    },
    bulletRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      paddingLeft: 6,
      marginBottom: 2.5
    },
    bulletMarker: {
      width: 10,
      fontSize: layout.BODY_FONT_SIZE_PT,
      lineHeight: layout.BODY_LINE_HEIGHT_PT / layout.BODY_FONT_SIZE_PT,
      fontWeight: 700,
      color: "#1e293b"
    },
    bulletBody: {
      flex: 1,
      fontSize: layout.BODY_FONT_SIZE_PT,
      lineHeight: layout.BODY_LINE_HEIGHT_PT / layout.BODY_FONT_SIZE_PT,
      color: "#1e293b"
    },
    divider: {
      borderTopWidth: 0.75,
      borderTopColor: "#cbd5e1",
      borderTopStyle: "solid",
      marginTop: 5,
      marginBottom: 6
    },
    link: {
      color: "#1d4ed8",
      textDecoration: "underline"
    }
  });
}

type PdfStyles = ReturnType<typeof createPdfStyles>;

function renderPdfInlines(
  inlines: CvInlineRun[],
  keyPrefix: string,
  styles: PdfStyles
): React.ReactNode {
  return inlines.map((run, idx) => {
    const key = `${keyPrefix}-${idx}`;
    const textStyle = {
      fontWeight: run.bold ? (700 as const) : undefined,
      fontStyle: run.italic ? ("italic" as const) : undefined
    };

    if (run.type === "link") {
      return (
        <Link key={key} src={run.href} style={[styles.link, textStyle]}>
          {run.text}
        </Link>
      );
    }

    return (
      <Text key={key} style={textStyle}>
        {run.text}
      </Text>
    );
  });
}

function renderPdfBlock(block: CvBlock, idx: number, styles: PdfStyles): React.ReactNode {
  if (block.type === "pagebreak") return null;

  if (block.type === "divider") {
    return <View key={`pdf-b-${idx}`} style={styles.divider} />;
  }

  if (block.type === "heading") {
    const headingStyle =
      block.level === 1 ? styles.h1 : block.level === 2 ? styles.h2 : styles.h3;
    return (
      <Text key={`pdf-b-${idx}`} style={headingStyle}>
        {renderPdfInlines(block.inlines, `pdf-h-${idx}`, styles)}
      </Text>
    );
  }

  if (block.type === "bullet") {
    const depth = Math.min(block.depth ?? 0, 3);
    const marker = block.indexLabel ?? (depth > 0 ? "-" : "•");
    return (
      <View
        key={`pdf-b-${idx}`}
        style={depth > 0 ? [styles.bulletRow, { paddingLeft: 6 + depth * 12 }] : styles.bulletRow}
      >
        <Text style={styles.bulletMarker}>{marker}</Text>
        {block.rightText ? (
          <View
            style={{
              flex: 1,
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: 8
            }}
          >
            <Text style={styles.bulletBody}>
              {renderPdfInlines(block.inlines, `pdf-li-${idx}`, styles)}
            </Text>
            <Text style={styles.rightDate}>{block.rightText}</Text>
          </View>
        ) : (
          <Text style={styles.bulletBody}>
            {renderPdfInlines(block.inlines, `pdf-li-${idx}`, styles)}
          </Text>
        )}
      </View>
    );
  }

  if (block.rightText && !block.centered) {
    return (
      <View key={`pdf-b-${idx}`} style={styles.paragraphRow}>
        <Text style={styles.paragraphFlex}>
          {renderPdfInlines(block.inlines, `pdf-p-${idx}`, styles)}
        </Text>
        <Text style={styles.rightDate}>{block.rightText}</Text>
      </View>
    );
  }

  return (
    <Text
      key={`pdf-b-${idx}`}
      style={
        block.centered
          ? block.isJobTitle
            ? styles.jobTitleLine
            : styles.contactLine
          : styles.paragraph
      }
    >
      {renderPdfInlines(block.inlines, `pdf-p-${idx}`, styles)}
    </Text>
  );
}

interface CvPdfDocumentProps {
  pages: CvBlock[][];
  layout: ResolvedA4Layout;
}

function CvPdfDocument({ pages, layout }: CvPdfDocumentProps) {
  const styles = React.useMemo(() => createPdfStyles(layout), [layout]);
  return (
    <Document title="ATS Resume">
      {pages.map((pageBlocks, pageIdx) => (
        <Page key={`pdf-page-${pageIdx}`} size="A4" style={styles.page}>
          {pageBlocks.map((block, blockIdx) => renderPdfBlock(block, blockIdx, styles))}
        </Page>
      ))}
    </Document>
  );
}

/**
 * Generates a vector ATS PDF with Unicode Vietnamese fonts and clickable
 * `https:`, `mailto:`, and `tel:` links matching the A4 Preview 1:1, then triggers download.
 */
export async function downloadCvAsPdf(
  markdown: string,
  fileName: string,
  typography?: CvTypographySettings
): Promise<void> {
  ensurePdfFontsRegistered();
  const layout = resolveA4Layout(typography);
  const pages = paginateCvBlocks(parseCvMarkdownAst(markdown), typography);
  const safeName = fileName.trim().toLowerCase().endsWith(".pdf")
    ? fileName.trim()
    : `${fileName.trim() || "resume-cv"}.pdf`;

  const blob = await pdf(<CvPdfDocument pages={pages} layout={layout} />).toBlob();
  const objectUrl = URL.createObjectURL(blob);

  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = safeName;
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}
