import { describe, expect, it } from "vitest";
import {
  DEFAULT_CV_TYPOGRAPHY,
  buildDefaultPdfFileName,
  paginateCvBlocks,
  parseCvMarkdownAst,
  resolveA4Layout,
  sanitizeCvHref
} from "./cv-markdown-ast";

describe("cv-markdown-ast", () => {
  it("sanitizes href protocols, allowing https, http, mailto, tel and blocking XSS protocols", () => {
    expect(sanitizeCvHref("https://github.com/DucCuong159")).toBe("https://github.com/DucCuong159");
    expect(sanitizeCvHref("http://example.com")).toBe("http://example.com");
    expect(sanitizeCvHref("mailto:cuong@gmail.com")).toBe("mailto:cuong@gmail.com");
    expect(sanitizeCvHref("tel:+84898233259")).toBe("tel:+84898233259");
    expect(sanitizeCvHref("javascript:alert(1)")).toBeNull();
    expect(sanitizeCvHref("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeCvHref("vbscript:msgbox(1)")).toBeNull();
  });

  it("parses headings, inline formatting, links, dividers, lists, and pagebreak markers", () => {
    const md = [
      "# Phạm Đức Cương",
      "[+84 898 233 259](tel:+84898233259) | [cuong@gmail.com](mailto:cuong@gmail.com) | [Unsafe](javascript:alert(1))",
      "",
      "## WORK EXPERIENCE",
      "**Samsung R&D** — *Frontend Engineer*",
      "- Built `React` portal cutting latency by **35%**",
      "---",
      "\\pagebreak",
      "## EDUCATION",
      "<!-- pagebreak -->",
      "### HUST"
    ].join("\n");

    const blocks = parseCvMarkdownAst(md);

    expect(blocks[0]).toMatchObject({ type: "heading", level: 1 });
    expect(blocks[1]).toMatchObject({ type: "paragraph", centered: true });
    if (blocks[1]?.type === "paragraph") {
      const links = blocks[1].inlines.filter((item) => item.type === "link");
      expect(links).toHaveLength(2);
      expect(links[0]).toMatchObject({ href: "tel:+84898233259", text: "+84 898 233 259" });
      expect(links[1]).toMatchObject({ href: "mailto:cuong@gmail.com", text: "cuong@gmail.com" });
      expect(
        blocks[1].inlines.some((item) => item.text.includes("Unsafe") && item.type === "text")
      ).toBe(true);
    }

    expect(blocks.some((b) => b.type === "heading" && b.level === 2)).toBe(true);
    expect(blocks.some((b) => b.type === "bullet")).toBe(true);
    expect(blocks.some((b) => b.type === "divider")).toBe(true);
    expect(blocks.filter((b) => b.type === "pagebreak")).toHaveLength(2);
    expect(blocks.some((b) => b.type === "heading" && b.level === 3)).toBe(true);
  });

  it("preserves nested level-2 list items inside parent bullets", () => {
    const md = [
      "## PERSONAL PROJECTS",
      "**Realtime Chat App** — Fullstack Developer",
      "- **Responsibilities:**",
      "  - Engineered multi-tab real-time messaging with Virtual Scrolling.",
      "  - Built 1-on-1 Audio/Video calling via WebRTC with Socket.IO.",
      "- **Technologies:** ReactJS, TypeScript"
    ].join("\n");

    const blocks = parseCvMarkdownAst(md);
    const bullets = blocks.filter((b) => b.type === "bullet");

    expect(bullets).toHaveLength(4);
    expect(bullets[0]).toMatchObject({ type: "bullet", depth: 0 });
    expect(bullets[1]).toMatchObject({ type: "bullet", depth: 1 });
    expect(bullets[1]?.inlines.map((r) => r.text).join("")).toContain(
      "Engineered multi-tab real-time messaging"
    );
    expect(bullets[2]).toMatchObject({ type: "bullet", depth: 1 });
    expect(bullets[2]?.inlines.map((r) => r.text).join("")).toContain("WebRTC");
    expect(bullets[3]).toMatchObject({ type: "bullet", depth: 0 });
  });

  it("paginates onto multiple A4 pages on explicit \\pagebreak and natural A4 height overflow without orphan headings", () => {
    const explicit = parseCvMarkdownAst(
      "# Minh Tran\n\n## EXPERIENCE\n- Did A\n\n\\pagebreak\n\n## EDUCATION\n- B.S. CS"
    );
    const explicitPages = paginateCvBlocks(explicit);
    expect(explicitPages).toHaveLength(2);
    expect(explicitPages[0]?.some((b) => b.type === "heading" && b.level === 1)).toBe(true);
    expect(
      explicitPages[1]?.some(
        (b) => b.type === "heading" && b.inlines.some((i) => i.text === "EDUCATION")
      )
    ).toBe(true);

    // Long resume should naturally overflow to >= 2 pages without orphan headings/project headers
    const manyBullets = Array.from(
      { length: 58 },
      (_, idx) =>
        `- Delivered scalable architecture milestone ${idx + 1} reducing p95 latency by 35% across 100,000 enterprise records.`
    ).join("\n");
    const longAst = parseCvMarkdownAst(
      `# Minh Tran\n\n## EXPERIENCE\n**Samsung R&D**\n- Initial milestone\n${manyBullets}`
    );
    const autoPages = paginateCvBlocks(longAst);
    expect(autoPages.length).toBeGreaterThanOrEqual(2);
    for (const page of autoPages) {
      const last = page[page.length - 1];
      expect(last?.type === "heading" && (last.level === 2 || last.level === 3)).toBe(false);
    }

    // Verify a bold project header near the bottom moves together with its bullets to Page 2
    const fillerBullets = Array.from(
      { length: 45 },
      (_, idx) => `- Bullet item ${idx + 1} delivering measurable performance improvement across enterprise applications.`
    ).join("\n");
    const headerOrphanMd = [
      "# Minh Tran",
      "",
      "## EXPERIENCE",
      fillerBullets,
      "**AI Asset Hub (Samsung Research)** — Enterprise Portal",
      "Frontend Engineer | 05/2024 - 09/2025",
      "- Built modular UI and virtual scrolling for 7,000 nodes."
    ].join("\n");
    const orphanPages = paginateCvBlocks(parseCvMarkdownAst(headerOrphanMd));
    expect(orphanPages.length).toBeGreaterThanOrEqual(2);
    const page1Last = orphanPages[0]?.[orphanPages[0].length - 1];
    const page1LastText = page1Last && "inlines" in page1Last ? page1Last.inlines.map((r) => r.text).join("") : "";
    expect(page1LastText).not.toContain("AI Asset Hub");
  });

  it("builds accent-free ASCII default .pdf filename from H1 candidate name + role + company", () => {
    expect(
      buildDefaultPdfFileName({
        markdown: "# Phạm Đức Cương\n\n## SUMMARY\nFrontend developer.",
        userName: "Minh Tran",
        jobTitle: "Senior Frontend Engineer",
        companyName: "TechViệt Corp"
      })
    ).toBe("Pham-Duc-Cuong-Senior-Frontend-Engineer-TechViet-Corp.pdf");

    expect(
      buildDefaultPdfFileName({
        markdown: "## SUMMARY\nNo H1 name here.",
        userName: "Trần Thị Minh",
        jobTitle: "Growth Lead",
        companyName: "FinFlow"
      })
    ).toBe("Tran-Thi-Minh-Growth-Lead-FinFlow.pdf");
  });

  it("resolves typography layout defaults and clamps out-of-range font size and line spacing", () => {
    const defaults = resolveA4Layout();
    expect(defaults.fontFamily).toBe(DEFAULT_CV_TYPOGRAPHY.fontFamily);
    expect(defaults.BODY_FONT_SIZE_PT).toBe(9.5);
    expect(defaults.lineHeightRatio).toBe(1.4);

    const tooSmall = resolveA4Layout({
      fontFamily: "Be Vietnam Pro",
      bodyFontSizePt: 5,
      lineHeightRatio: 0.5
    });
    expect(tooSmall.fontFamily).toBe("Be Vietnam Pro");
    expect(tooSmall.BODY_FONT_SIZE_PT).toBe(8.5);
    expect(tooSmall.lineHeightRatio).toBe(1.1);
    expect(tooSmall.cssFontFamily).toContain("CvBeVietnamPro");

    const tooLarge = resolveA4Layout({
      fontFamily: "Tinos",
      bodyFontSizePt: 16,
      lineHeightRatio: 3
    });
    expect(tooLarge.fontFamily).toBe("Tinos");
    expect(tooLarge.BODY_FONT_SIZE_PT).toBe(11.5);
    expect(tooLarge.lineHeightRatio).toBe(1.8);
    expect(tooLarge.cssFontFamily).toContain("CvTinos");
  });

  it("recalculates A4 pagination dynamically when font size and line spacing change", () => {
    const bullets = Array.from(
      { length: 40 },
      (_, idx) =>
        `- Engineered module ${idx + 1} improving throughput by 32% and lowering error rates across production services.`
    ).join("\n");
    const blocks = parseCvMarkdownAst(`# Phạm Đức Cương\n\n## EXPERIENCE\n${bullets}`);

    const compactPages = paginateCvBlocks(blocks, {
      fontFamily: "Roboto",
      bodyFontSizePt: 8.5,
      lineHeightRatio: 1.1
    });
    const spaciousPages = paginateCvBlocks(blocks, {
      fontFamily: "Roboto",
      bodyFontSizePt: 11.5,
      lineHeightRatio: 1.8
    });

    expect(compactPages.length).toBeLessThan(spaciousPages.length);
  });
});
