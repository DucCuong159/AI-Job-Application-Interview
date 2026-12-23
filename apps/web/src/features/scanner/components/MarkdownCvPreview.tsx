"use client";

import * as React from "react";
import {
  A4_LAYOUT,
  paginateCvBlocks,
  parseCvMarkdownAst,
  resolveA4Layout,
  type CvBlock,
  type CvInlineRun,
  type CvTypographySettings,
  type ResolvedA4Layout,
} from "../lib/cv-markdown-ast";

interface MarkdownCvPreviewProps {
  markdown: string;
  typography?: CvTypographySettings;
}

const SHEET_NATURAL_WIDTH_PX = (A4_LAYOUT.WIDTH_PT * 96) / 72; // ~793.7px
const SHEET_NATURAL_HEIGHT_PX = (A4_LAYOUT.HEIGHT_PT * 96) / 72; // ~1122.5px

function renderInlineRuns(
  inlines: CvInlineRun[],
  keyPrefix: string,
): React.ReactNode {
  return inlines.map((run, idx) => {
    const key = `${keyPrefix}-${idx}`;
    const style: React.CSSProperties = {
      fontWeight: run.bold ? 700 : undefined,
      fontStyle: run.italic ? "italic" : undefined,
      fontFamily:
        run.type === "text" && run.code
          ? "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
          : undefined,
      backgroundColor: run.type === "text" && run.code ? "#f1f5f9" : undefined,
      padding: run.type === "text" && run.code ? "0 2pt" : undefined,
      borderRadius: run.type === "text" && run.code ? "2pt" : undefined,
    };

    if (run.type === "link") {
      const isExternal =
        run.href.startsWith("http://") || run.href.startsWith("https://");
      return (
        <a
          key={key}
          href={run.href}
          target={isExternal ? "_blank" : undefined}
          rel={isExternal ? "noopener noreferrer" : undefined}
          style={{
            ...style,
            color: "#1d4ed8",
            textDecoration: "underline",
            textUnderlineOffset: "1.5pt",
          }}
        >
          {run.text}
        </a>
      );
    }

    return (
      <span key={key} style={style}>
        {run.text}
      </span>
    );
  });
}

function renderBlock(
  block: CvBlock,
  index: number,
  layout: ResolvedA4Layout,
): React.ReactNode {
  if (block.type === "pagebreak") {
    return null;
  }

  if (block.type === "divider") {
    return (
      <hr
        key={`b-${index}`}
        style={{
          border: 0,
          borderTop: "0.75pt solid #cbd5e1",
          marginTop: "5pt",
          marginBottom: "6pt",
        }}
      />
    );
  }

  if (block.type === "heading") {
    if (block.level === 1) {
      return (
        <h1
          key={`b-${index}`}
          style={{
            fontSize: `${layout.H1_FONT_SIZE_PT}pt`,
            lineHeight: `${layout.H1_LINE_HEIGHT_PT}pt`,
            fontWeight: 700,
            color: "#0f172a",
            textAlign: "center",
            marginBottom: "4pt",
          }}
        >
          {renderInlineRuns(block.inlines, `h1-${index}`)}
        </h1>
      );
    }

    if (block.level === 2) {
      return (
        <h2
          key={`b-${index}`}
          style={{
            fontSize: `${layout.H2_FONT_SIZE_PT}pt`,
            lineHeight: `${layout.H2_LINE_HEIGHT_PT}pt`,
            fontWeight: 700,
            color: "#0f172a",
            letterSpacing: "0.4pt",
            borderBottom: "1pt solid #cbd5e1",
            paddingBottom: "2.5pt",
            marginTop: "10pt",
            marginBottom: "4.5pt",
          }}
        >
          {renderInlineRuns(block.inlines, `h2-${index}`)}
        </h2>
      );
    }

    return (
      <h3
        key={`b-${index}`}
        style={{
          fontSize: `${layout.H3_FONT_SIZE_PT}pt`,
          lineHeight: `${layout.H3_LINE_HEIGHT_PT}pt`,
          fontWeight: 700,
          color: "#1e293b",
          marginTop: "5pt",
          marginBottom: "2pt",
        }}
      >
        {renderInlineRuns(block.inlines, `h3-${index}`)}
      </h3>
    );
  }

  if (block.type === "bullet") {
    const depth = Math.min(block.depth ?? 0, 3);
    const marker = block.indexLabel ?? (depth > 0 ? "-" : "•");
    return (
      <div
        key={`b-${index}`}
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: "6pt",
          paddingLeft: `${6 + depth * 12}pt`,
          marginBottom: "2.5pt",
          fontSize: `${layout.BODY_FONT_SIZE_PT}pt`,
          lineHeight: `${layout.BODY_LINE_HEIGHT_PT}pt`,
          color: "#1e293b",
        }}
      >
        <span style={{ width: "8pt", flexShrink: 0, fontWeight: 700 }}>
          {marker}
        </span>
        {block.rightText ? (
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              gap: "8pt",
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              {renderInlineRuns(block.inlines, `li-${index}`)}
            </div>
            <span style={{ flexShrink: 0, whiteSpace: "nowrap" }}>
              {block.rightText}
            </span>
          </div>
        ) : (
          <div style={{ flex: 1, minWidth: 0 }}>
            {renderInlineRuns(block.inlines, `li-${index}`)}
          </div>
        )}
      </div>
    );
  }

  if (block.rightText && !block.centered) {
    return (
      <div
        key={`b-${index}`}
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: "8pt",
          fontSize: `${layout.BODY_FONT_SIZE_PT}pt`,
          lineHeight: `${layout.BODY_LINE_HEIGHT_PT}pt`,
          color: "#1e293b",
          marginBottom: "4pt",
        }}
      >
        <p style={{ flex: 1, minWidth: 0, margin: 0 }}>
          {renderInlineRuns(block.inlines, `p-${index}`)}
        </p>
        <span style={{ flexShrink: 0, whiteSpace: "nowrap" }}>
          {block.rightText}
        </span>
      </div>
    );
  }

  return (
    <p
      key={`b-${index}`}
      style={{
        fontSize: block.centered
          ? block.isJobTitle
            ? `${layout.JOB_TITLE_FONT_SIZE_PT}pt`
            : `${layout.CONTACT_FONT_SIZE_PT}pt`
          : `${layout.BODY_FONT_SIZE_PT}pt`,
        lineHeight: block.centered
          ? block.isJobTitle
            ? `${layout.JOB_TITLE_LINE_HEIGHT_PT}pt`
            : `${layout.CONTACT_LINE_HEIGHT_PT}pt`
          : `${layout.BODY_LINE_HEIGHT_PT}pt`,
        fontWeight: block.centered && block.isJobTitle ? 500 : undefined,
        textAlign: block.centered ? "center" : "left",
        color: block.centered && !block.isJobTitle ? "#334155" : "#1e293b",
        marginBottom: block.centered ? "3.5pt" : "4pt",
      }}
    >
      {renderInlineRuns(block.inlines, `p-${index}`)}
    </p>
  );
}

/**
 * Multi-page ATS A4 sheet preview sharing exact font metrics & `paginateCvBlocks()` pagination
 * 1:1 with the PDF exporter.
 */
export function MarkdownCvPreview({
  markdown,
  typography,
}: MarkdownCvPreviewProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = React.useState(0.42);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") {
      return;
    }

    function updateScale() {
      if (!el) return;
      const availableWidth = Math.max(200, el.clientWidth - 24);
      const nextScale = Math.min(1, availableWidth / SHEET_NATURAL_WIDTH_PX);
      setScale(nextScale);
    }

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const layout = React.useMemo(
    () => resolveA4Layout(typography),
    [typography],
  );

  const pages = React.useMemo(
    () => paginateCvBlocks(parseCvMarkdownAst(markdown), typography),
    [markdown, typography],
  );

  return (
    <div
      ref={containerRef}
      data-testid="markdown-cv-preview"
      className="max-h-[760px] w-full max-w-full overflow-x-hidden overflow-y-auto rounded-lg border border-slate-200 bg-slate-100 p-3"
    >
      <div className="flex flex-col items-center gap-5">
        {pages.map((pageBlocks, pageIdx) => (
          <div
            key={`page-${pageIdx}`}
            data-testid={`cv-preview-page-${pageIdx + 1}`}
            className="flex flex-col items-center"
          >
            <div
              style={{
                width: `${SHEET_NATURAL_WIDTH_PX * scale}px`,
                height: `${SHEET_NATURAL_HEIGHT_PX * scale}px`,
              }}
              className="overflow-hidden rounded-sm border border-slate-300 bg-white shadow-sm"
            >
              <article
                style={{
                  width: `${layout.WIDTH_PT}pt`,
                  height: `${layout.HEIGHT_PT}pt`,
                  padding: `${layout.PADDING_Y_PT}pt ${layout.PADDING_X_PT}pt`,
                  fontFamily: layout.cssFontFamily,
                  transform: `scale(${scale})`,
                  transformOrigin: "top left",
                  boxSizing: "border-box",
                  overflowWrap: "break-word",
                }}
                className="bg-white text-slate-900"
              >
                {pageBlocks.map((block, blockIdx) =>
                  renderBlock(block, blockIdx, layout),
                )}
              </article>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
