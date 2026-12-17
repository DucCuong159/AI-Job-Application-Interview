import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CvParseError, parseCvInput } from './cv-parser';

const mockGetDocumentProxy = vi.fn();
const mockExtractText = vi.fn();

vi.mock('unpdf', () => ({
  getDocumentProxy: (...args: unknown[]) => mockGetDocumentProxy(...args),
  extractText: (...args: unknown[]) => mockExtractText(...args),
}));

const VALID_TEXT =
  'Senior Fullstack Engineer with 6 years of experience in TypeScript, React, Next.js, Node.js, PostgreSQL, and distributed systems.';

describe('parseCvInput', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('rawText input', () => {
    it('parses valid rawText and collapses whitespace', async () => {
      const result = await parseCvInput({ rawText: `   ${VALID_TEXT}   ` });
      expect(result.text).toBe(VALID_TEXT);
      expect(result.sourceType).toBe('text');
    });

    it('rejects rawText shorter than 100 characters with CV_TEXT_TOO_SHORT (422)', async () => {
      await expect(parseCvInput({ rawText: 'Too short' })).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'CV_TEXT_TOO_SHORT',
        statusCode: 422,
      });
    });

    it('rejects rawText longer than 100,000 characters with CV_TEXT_TOO_LONG (422)', async () => {
      const longText = 'a'.repeat(100_001);
      await expect(parseCvInput({ rawText: longText })).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'CV_TEXT_TOO_LONG',
        statusCode: 422,
      });
    });
  });

  describe('file size & PDF-only validation', () => {
    it('rejects files larger than 5MB (5MB + 1 byte) with FILE_TOO_LARGE (413)', async () => {
      const overLimit = Buffer.alloc(5 * 1024 * 1024 + 1, 0x41);
      await expect(
        parseCvInput({
          buffer: overLimit,
          fileName: 'resume.pdf',
          mimeType: 'application/pdf',
        })
      ).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'FILE_TOO_LARGE',
        statusCode: 413,
      });
    });

    it('accepts PDF with UTF-8 BOM or leading preamble within first 1024 bytes', async () => {
      mockGetDocumentProxy.mockResolvedValue({ numPages: 1 });
      mockExtractText.mockResolvedValue({ text: VALID_TEXT });

      const bomPrefixedPdf = Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from('\r\n  %PDF-1.7\n...content...'),
      ]);

      const result = await parseCvInput({
        buffer: bomPrefixedPdf,
        fileName: 'resume-bom.pdf',
        mimeType: 'application/pdf',
      });

      expect(result.text).toBe(VALID_TEXT);
      expect(result.sourceType).toBe('pdf');
    });

    it('rejects PDF when %PDF- header appears only after byte 1024', async () => {
      const lateMagicPdf = Buffer.concat([
        Buffer.alloc(1024, 0x20),
        Buffer.from('%PDF-1.7\n...content...'),
      ]);

      await expect(
        parseCvInput({
          buffer: lateMagicPdf,
          fileName: 'late-header.pdf',
          mimeType: 'application/pdf',
        })
      ).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'UNSUPPORTED_FILE_TYPE',
        statusCode: 415,
      });
    });

    it('rejects spoofed PDF MIME when magic bytes do not match %PDF-', async () => {
      const fakePdf = Buffer.from('MZ\x90\x00not a real pdf');
      await expect(
        parseCvInput({
          buffer: fakePdf,
          fileName: 'resume.pdf',
          mimeType: 'application/pdf',
        })
      ).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'UNSUPPORTED_FILE_TYPE',
        statusCode: 415,
      });
    });

    it('rejects DOCX, DOC, TXT, and executable file uploads with UNSUPPORTED_FILE_TYPE (415)', async () => {
      const validDocxBuffer = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
      await expect(
        parseCvInput({
          buffer: validDocxBuffer,
          fileName: 'resume.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        })
      ).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'UNSUPPORTED_FILE_TYPE',
        statusCode: 415,
      });

      await expect(
        parseCvInput({
          buffer: Buffer.from('doc content'),
          fileName: 'resume.doc',
          mimeType: 'application/msword',
        })
      ).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'UNSUPPORTED_FILE_TYPE',
        statusCode: 415,
      });

      await expect(
        parseCvInput({
          buffer: Buffer.from(VALID_TEXT, 'utf-8'),
          fileName: 'resume.txt',
          mimeType: 'text/plain',
        })
      ).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'UNSUPPORTED_FILE_TYPE',
        statusCode: 415,
      });

      await expect(
        parseCvInput({
          buffer: Buffer.from('hello world'),
          fileName: 'resume.exe',
          mimeType: 'application/octet-stream',
        })
      ).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'UNSUPPORTED_FILE_TYPE',
        statusCode: 415,
      });
    });
  });

  describe('PDF extraction', () => {
    const validPdfBuffer = Buffer.from('%PDF-1.7\n...content...');

    it('extracts valid PDF text via fallback when getPage is absent', async () => {
      mockGetDocumentProxy.mockResolvedValue({ numPages: 2 });
      mockExtractText.mockResolvedValue({ text: VALID_TEXT });

      const result = await parseCvInput({
        buffer: validPdfBuffer,
        fileName: 'resume.pdf',
        mimeType: 'application/pdf',
      });

      expect(result.text).toBe(VALID_TEXT);
      expect(result.sourceType).toBe('pdf');
      expect(mockExtractText).toHaveBeenCalledWith(
        expect.objectContaining({ numPages: 2 }),
        { mergePages: false }
      );
    });

    it('preserves line breaks, strips PDF icon boxes, and splits inline bullets across pages', async () => {
      mockGetDocumentProxy.mockResolvedValue({ numPages: 2 });
      mockExtractText.mockResolvedValue({
        text: [
          'Alex Nguyen \uE001 alex@example.com \uFFFD +84 912 345 678\r\nSUMMARY\r\nFrontend Engineer with 3 years of experience.',
          'WORK EXPERIENCE\n• Built ReactJS dashboards saving 30% latency. • Mentored 4 junior developers.',
        ],
      });

      const result = await parseCvInput({
        buffer: validPdfBuffer,
        fileName: 'structured.pdf',
        mimeType: 'application/pdf',
      });

      expect(result.text).toContain('\nSUMMARY\n');
      expect(result.text).toContain('alex@example.com');
      expect(result.text).not.toContain('\uE001');
      expect(result.text).not.toContain('\uFFFD');
      expect(result.text).toContain('\n- Built ReactJS dashboards saving 30% latency.');
      expect(result.text).toContain('\n- Mentored 4 junior developers.');
    });

    it('rejects PDF with more than 30 pages with PDF_TOO_MANY_PAGES (422)', async () => {
      mockGetDocumentProxy.mockResolvedValue({ numPages: 31 });

      await expect(
        parseCvInput({
          buffer: validPdfBuffer,
          fileName: 'resume.pdf',
          mimeType: 'application/pdf',
        })
      ).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'PDF_TOO_MANY_PAGES',
        statusCode: 422,
      });
    });

    it('rejects scanned/empty PDF (< 100 chars) with CV_TEXT_TOO_SHORT (422) mentioning scanned PDF', async () => {
      mockGetDocumentProxy.mockResolvedValue({ numPages: 1 });
      mockExtractText.mockResolvedValue({ text: '   ' });

      try {
        await parseCvInput({
          buffer: validPdfBuffer,
          fileName: 'scanned.pdf',
          mimeType: 'application/pdf',
        });
        expect.fail('Expected CvParseError');
      } catch (err) {
        expect(err).toBeInstanceOf(CvParseError);
        const parseErr = err as CvParseError;
        expect(parseErr.code).toBe('CV_TEXT_TOO_SHORT');
        expect(parseErr.statusCode).toBe(422);
        expect(parseErr.message.toLowerCase()).toContain('scanned pdf');
      }
    });

    it('strips NUL (0x00) bytes from PDF extracted text and rejects NUL-padded short PDFs', async () => {
      mockGetDocumentProxy.mockResolvedValue({ numPages: 1 });
      mockExtractText.mockResolvedValue({
        text: `${VALID_TEXT.slice(0, 40)}\u0000\u0000${VALID_TEXT.slice(40)}\u0000`,
      });

      const result = await parseCvInput({
        buffer: validPdfBuffer,
        fileName: 'nul-bytes.pdf',
        mimeType: 'application/pdf',
      });

      expect(result.text).toBe(VALID_TEXT);
      expect(result.text).not.toContain('\u0000');

      mockExtractText.mockResolvedValue({
        text: `Short CV${'\u0000'.repeat(120)}`,
      });

      await expect(
        parseCvInput({
          buffer: validPdfBuffer,
          fileName: 'nul-padded-short.pdf',
          mimeType: 'application/pdf',
        })
      ).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'CV_TEXT_TOO_SHORT',
        statusCode: 422,
      });
    });

    it('rejects corrupt PDF with FILE_UNREADABLE (422)', async () => {
      mockGetDocumentProxy.mockRejectedValue(new Error('Invalid PDF structure'));

      await expect(
        parseCvInput({
          buffer: validPdfBuffer,
          fileName: 'corrupt.pdf',
          mimeType: 'application/pdf',
        })
      ).rejects.toMatchObject({
        name: 'CvParseError',
        code: 'FILE_UNREADABLE',
        statusCode: 422,
      });
    });

    it('detects bold/italic from font descriptors, faux italic skew, and faux bold without over-bolding Medium or fragmenting runs', async () => {
      const cleanup = vi.fn();
      mockGetDocumentProxy.mockResolvedValue({
        numPages: 1,
        getPage: vi.fn(async () => ({
          getOperatorList: vi.fn(async () => undefined),
          commonObjs: {
            has: (name: string) =>
              ['g_bold', 'g_italic', 'g_desc_bold', 'g_medium'].includes(name),
            get: (name: string) => {
              if (name === 'g_bold') return { name: 'BAAAAA+Roboto-Bold' };
              if (name === 'g_italic') return { name: 'BAAAAA+Roboto-Italic' };
              if (name === 'g_desc_bold') return { name: 'SubsetF1', bold: true, italic: false };
              if (name === 'g_medium') return { name: 'BAAAAA+Roboto-Medium' };
              return { name: 'BAAAAA+Roboto-Regular' };
            },
          },
          getTextContent: vi.fn(async () => ({
            styles: {
              g_bold: { fontFamily: 'sans-serif' },
              g_italic: { fontFamily: 'sans-serif' },
              g_desc_bold: { fontFamily: 'sans-serif' },
              g_medium: { fontFamily: 'sans-serif' },
              g_regular: { fontFamily: 'sans-serif' },
            },
            items: [
              // Line 1: **Samsung R&D Viet Nam** | 05/2024 - 05/2026
              { str: 'Samsung R&D Viet Nam', fontName: 'g_bold', transform: [1, 0, 0, 1, 36, 700], width: 140 },
              { str: '05/2024 - 05/2026', fontName: 'g_regular', transform: [1, 0, 0, 1, 460, 700], width: 90 },
              // Line 2: contiguous bold + italic subtitle (punctuation not stripped/fragmented)
              { str: 'AI Governance Portal (MX Division)', fontName: 'g_desc_bold', transform: [1, 0, 0, 1, 36, 684], width: 190 },
              { str: ' - ', fontName: 'g_regular', transform: [1, 0, 0, 1, 226, 684], width: 10 },
              { str: 'Commercial AI governance portal', fontName: 'g_italic', transform: [1, 0, 0, 1, 236, 684], width: 140 },
              { str: ' ', fontName: 'g_regular', transform: [1, 0, 0, 1, 376, 684], width: 3 },
              { str: 'scaled from AI Asset Hub', fontName: 'g_italic', transform: [1, 0, 0, 1, 379, 684], width: 110 },
              // Line 3: faux italic via matrix skew + unstyled pipe bridged inside italic run
              { str: 'Frontend Leader', fontName: 'g_regular', transform: [1, 0, 0.2, 1, 36, 668], width: 85 },
              { str: ' | ', fontName: 'g_regular', transform: [1, 0, 0.2, 1, 121, 668], width: 10 },
              { str: '10/2025 - 05/2026 | Team size: 17', fontName: 'g_regular', transform: [1, 0, 0.2, 1, 131, 668], width: 160 },
              // Line 4: bullet with contiguous bold % and Roboto-Medium stays unbolded
              { str: '• Delivered with ', fontName: 'g_medium', transform: [1, 0, 0, 1, 36, 650], width: 70 },
              { str: '90%', fontName: 'g_bold', transform: [1, 0, 0, 1, 106, 650], width: 20 },
              { str: ' on-time rate', fontName: 'g_bold', transform: [1, 0, 0, 1, 129, 650], width: 65 },
              // Line 5: faux bold (double-struck within < 0.8pt)
              { str: 'Result:', fontName: 'g_regular', transform: [1, 0, 0, 1, 36, 632], width: 34 },
              { str: 'Result:', fontName: 'g_regular', transform: [1, 0, 0, 1, 36.3, 632], width: 34 },
              { str: ' cut release cycles.', fontName: 'g_regular', transform: [1, 0, 0, 1, 70, 632], width: 90 },
            ],
          })),
          cleanup,
        })),
      });

      const result = await parseCvInput({
        buffer: validPdfBuffer,
        fileName: 'rich-cv.pdf',
        mimeType: 'application/pdf',
      });

      expect(cleanup).toHaveBeenCalledTimes(1);
      expect(result.text).toContain('**Samsung R&D Viet Nam** | 05/2024 - 05/2026');
      expect(result.text).toContain(
        '**AI Governance Portal (MX Division)** - *Commercial AI governance portal scaled from AI Asset Hub*'
      );
      expect(result.text).toContain('*Frontend Leader | 10/2025 - 05/2026 | Team size: 17*');
      expect(result.text).toContain('- Delivered with **90% on-time rate**');
      expect(result.text).not.toContain('**Delivered**');
      expect(result.text).toContain('**Result:** cut release cycles.');
      expect(result.text).not.toContain('Result:Result:');
    });
  });
});
