import { Document, Paragraph, TextRun, Packer, HeadingLevel, Table, TableRow, TableCell, WidthType } from "docx";
import mammoth from "mammoth";
import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import { embedUnicodeFontSet, safePdfDrawText } from "../../lib/pdf-unicode-font.ts";

export interface PdfToDocxOptions {
  title?: string;
  creator?: string;
  detectTables?: boolean;
}

export interface DocxToPdfOptions {
  title?: string;
  author?: string;
  fontSize?: number;
  lineHeight?: number;
  margins?: number;
}

export function toSafePdfText(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'G')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 'S')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\xFF]/g, ' ')
    .trim();
}

function isLegacyOleCompoundBinary(bytes: Uint8Array): boolean {
  // OLE2 Compound File Binary signature: D0 CF 11 E0 A1 B1 1A E1 (.doc, .xls, .ppt)
  return (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  );
}

function isZipArchive(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
}

/**
 * Decodes HTML/XML named and numeric character entities (`&#123;`, `&#x1F;`, `&amp;`, etc.)
 */
function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'");
}

interface InlineRun {
  text: string;
  bold: boolean;
  italic: boolean;
}

/**
 * Parses HTML inline markup into independent bold/italic runs using an explicit tag stack
 * so inline `<strong>` / `<em>` NEVER bleeds style across the entire paragraph.
 */
function parseInlineRuns(innerHtml: string, baseBold = false, baseItalic = false): InlineRun[] {
  const runs: InlineRun[] = [];
  let boldDepth = baseBold ? 1 : 0;
  let italicDepth = baseItalic ? 1 : 0;

  const tokenRegex = /(<\/?(?:strong|b|em|i|br)\b[^>]*>|<[^>]+>)/gi;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  const pushText = (rawChunk: string) => {
    const decoded = decodeHtmlEntities(rawChunk);
    if (!decoded) return;
    const prev = runs[runs.length - 1];
    const isB = boldDepth > 0;
    const isI = italicDepth > 0;
    if (prev && prev.bold === isB && prev.italic === isI) {
      prev.text += decoded;
    } else {
      runs.push({ text: decoded, bold: isB, italic: isI });
    }
  };

  while ((m = tokenRegex.exec(innerHtml)) !== null) {
    if (m.index > lastIndex) {
      pushText(innerHtml.slice(lastIndex, m.index));
    }
    const token = m[0];
    const lower = token.toLowerCase();

    if (/^<br\b/.test(lower)) {
      pushText('\n');
    } else if (/^<(?:strong|b)(?:\s|>|\/)/.test(lower)) {
      boldDepth++;
    } else if (/^<\/(?:strong|b)>/.test(lower)) {
      boldDepth = Math.max(baseBold ? 1 : 0, boldDepth - 1);
    } else if (/^<(?:em|i)(?:\s|>|\/)/.test(lower)) {
      italicDepth++;
    } else if (/^<\/(?:em|i)>/.test(lower)) {
      italicDepth = Math.max(baseItalic ? 1 : 0, italicDepth - 1);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < innerHtml.length) {
    pushText(innerHtml.slice(lastIndex));
  }

  return runs;
}

// Polyfill Promise.withResolvers for Node / older engines if needed
if (typeof (Promise as any).withResolvers === "undefined") {
  (Promise as any).withResolvers = function () {
    let resolve: any, reject: any;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

/**
 * Loads pdfjs-dist safely in both Browser and Node.js
 */
async function getPdfjs() {
  const isNode = typeof window === "undefined" || (typeof process !== "undefined" && Boolean(process?.versions?.node));
  if (isNode) {
    const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const { pathToFileURL } = await import("node:url");
    const path = await import("node:path");
    pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(
      path.resolve("node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs")
    ).href;
    return pdfjsLib;
  } else {
    const pdfjsLib = await import("pdfjs-dist");
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    }
    return pdfjsLib;
  }
}

interface ExtractedTextItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: number;
  fontName: string;
  isBold: boolean;
  isItalic: boolean;
}

interface TextLine {
  y: number;
  items: ExtractedTextItem[];
  fullText: string;
  maxFontSize: number;
  isAllBold: boolean;
}

/**
 * Clusters table line items by spatial X-coordinate anchors so columns align accurately
 * instead of shifting cells when a middle column is empty or split across runs.
 */
function buildAlignedTableCells(tableLines: TextLine[]): { anchors: number[]; rows: { items: ExtractedTextItem[]; text: string }[][] } {
  // First merge closely adjacent items inside each row into cell phrases
  const rowPhrases = tableLines.map((tl) => {
    const sorted = [...tl.items].sort((a, b) => a.x - b.x);
    const phrases: { x: number; endX: number; items: ExtractedTextItem[]; text: string }[] = [];
    for (const item of sorted) {
      const last = phrases[phrases.length - 1];
      if (!last) {
        phrases.push({ x: item.x, endX: item.x + item.w, items: [item], text: item.str });
        continue;
      }
      const gap = item.x - last.endX;
      const maxSameCellGap = Math.max(10, Math.min(20, item.fontSize * 1.15));
      if (gap <= maxSameCellGap) {
        const needSpace = gap > Math.max(1.2, item.fontSize * 0.14);
        last.text = needSpace ? `${last.text} ${item.str}` : `${last.text}${item.str}`;
        last.items.push(item);
        last.endX = Math.max(last.endX, item.x + item.w);
      } else {
        phrases.push({ x: item.x, endX: item.x + item.w, items: [item], text: item.str });
      }
    }
    return phrases;
  });

  // Collect left-edge X anchors from all rows
  const allX = rowPhrases.flatMap((rp) => rp.map((p) => p.x)).sort((a, b) => a - b);
  const anchors: number[] = [];
  const tol = 22;
  for (const x of allX) {
    const idx = anchors.findIndex((a) => Math.abs(a - x) <= tol);
    if (idx !== -1) {
      anchors[idx] = (anchors[idx] + x) / 2;
    } else {
      anchors.push(x);
    }
  }
  anchors.sort((a, b) => a - b);

  const rows = rowPhrases.map((rp) => {
    const cols: { items: ExtractedTextItem[]; text: string }[] = anchors.map(() => ({ items: [], text: '' }));
    for (const phrase of rp) {
      let best = 0;
      let bestDist = Infinity;
      for (let c = 0; c < anchors.length; c++) {
        const d = Math.abs(phrase.x - anchors[c]);
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      cols[best].text = cols[best].text ? `${cols[best].text} ${phrase.text}` : phrase.text;
      cols[best].items.push(...phrase.items);
    }
    return cols;
  });

  return { anchors, rows };
}

/**
 * 1. Convert PDF bytes to an editable Microsoft Word (.docx) file
 */
export async function pdfToDocx(
  pdfBytes: Uint8Array,
  options?: PdfToDocxOptions
): Promise<Uint8Array> {
  const prefix = new TextDecoder("latin1").decode(pdfBytes.slice(0, 1024));
  if (!prefix.includes("%PDF-")) {
    throw new Error("Geçersiz PDF dosyası: Dosya %PDF- başlığı içermiyor.");
  }

  const isNode = typeof window === "undefined" || (typeof process !== "undefined" && Boolean(process?.versions?.node));
  const pdfjs = await getPdfjs();
  const loadingTask = pdfjs.getDocument({
    data: pdfBytes.slice(0),
    cMapPacked: true,
    ...(isNode ? {} : { cMapUrl: "/cmaps/", standardFontDataUrl: "/standard_fonts/" })
  });
  const doc = await loadingTask.promise;
  const numPages = doc.numPages;

  const docxElements: (Paragraph | Table)[] = [];

  for (let p = 1; p <= numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items = content.items as any[];

    if (!items || items.length === 0) {
      docxElements.push(
        new Paragraph({
          pageBreakBefore: p > 1,
          children: [new TextRun({ text: `[Sayfa ${p} - Boş Sayfa]`, italics: true, color: "888888" })],
          spacing: { after: 160 }
        })
      );
      continue;
    }

    // Parse items
    const parsedItems: ExtractedTextItem[] = [];
    for (const item of items) {
      if (!item.str || item.str.trim() === "") continue;
      const transform = item.transform || [12, 0, 0, 12, 0, 0];
      const fontSize = Math.round(Math.hypot(transform[0], transform[1])) || Math.round(item.height) || 11;
      const fontName = (item.fontName || "").toLowerCase();
      const isBold = /bold|black|heavy|semibold|\bbd\b/i.test(fontName);
      const isItalic = /italic|oblique/i.test(fontName);

      parsedItems.push({
        str: item.str,
        x: Math.round(transform[4] * 10) / 10,
        y: Math.round(transform[5] * 10) / 10,
        w: item.width || item.str.length * fontSize * 0.55,
        h: item.height || fontSize,
        fontSize,
        fontName,
        isBold,
        isItalic
      });
    }

    // Group items into lines by Y (clustering threshold: 4.5 points)
    const linesMap = new Map<number, ExtractedTextItem[]>();
    for (const item of parsedItems) {
      let matchedY: number | null = null;
      for (const existingY of linesMap.keys()) {
        if (Math.abs(existingY - item.y) <= 4.5) {
          matchedY = existingY;
          break;
        }
      }
      if (matchedY !== null) {
        linesMap.get(matchedY)!.push(item);
      } else {
        linesMap.set(item.y, [item]);
      }
    }

    // Sort lines from top of page down to bottom (descending Y)
    const sortedYs = Array.from(linesMap.keys()).sort((a, b) => b - a);
    const lines: TextLine[] = [];

    for (const y of sortedYs) {
      const lineItems = linesMap.get(y)!.sort((a, b) => a.x - b.x);
      const fullText = lineItems.map(i => i.str).join(" ");
      const maxFontSize = Math.max(...lineItems.map(i => i.fontSize));
      const isAllBold = lineItems.every(i => i.isBold);
      lines.push({ y, items: lineItems, fullText, maxFontSize, isAllBold });
    }

    // Process lines into paragraphs and tables
    let lineIdx = 0;
    let isFirstLineOfPage = true;

    while (lineIdx < lines.length) {
      const line = lines[lineIdx];

      const isTableCandidate = line.items.length >= 2 && line.items.some((item, idx) => {
        if (idx === 0) return false;
        const prev = line.items[idx - 1];
        return (item.x - (prev.x + prev.w)) > 30;
      });

      if (isTableCandidate && options?.detectTables !== false) {
        const tableLines: TextLine[] = [];
        while (lineIdx < lines.length) {
          const cand = lines[lineIdx];
          if (cand.items.length >= 2 || (tableLines.length > 0 && cand.items.length === 1 && tableLines[tableLines.length - 1].items.length >= 2)) {
            tableLines.push(cand);
            lineIdx++;
          } else {
            break;
          }
        }

        if (tableLines.length >= 2) {
          const { anchors, rows: alignedRows } = buildAlignedTableCells(tableLines);
          const rows: TableRow[] = [];

          for (let r = 0; r < alignedRows.length; r++) {
            const cols = alignedRows[r];
            const isHeader = r === 0;
            const cells: TableCell[] = [];

            for (let c = 0; c < anchors.length; c++) {
              const cell = cols[c];
              const runs = cell.items.length > 0
                ? cell.items.map((it, idx) => new TextRun({
                    text: idx < cell.items.length - 1 ? `${it.str} ` : it.str,
                    bold: isHeader || it.isBold,
                    italics: it.isItalic,
                    size: (it.fontSize || 10) * 2
                  }))
                : [new TextRun({ text: "", size: 20 })];

              cells.push(
                new TableCell({
                  children: [
                    new Paragraph({
                      children: runs,
                      spacing: { before: 60, after: 60 }
                    })
                  ],
                  shading: isHeader ? { fill: "F1F5F9" } : undefined
                })
              );
            }
            rows.push(new TableRow({ children: cells }));
          }

          docxElements.push(
            new Table({
              rows,
              width: { size: 100, type: WidthType.PERCENTAGE }
            })
          );
          docxElements.push(new Paragraph({ spacing: { after: 120 } }));
          isFirstLineOfPage = false;
          continue;
        } else {
          lineIdx -= tableLines.length;
        }
      }

      // Check for Headings
      let headingLevel: (typeof HeadingLevel)[keyof typeof HeadingLevel] | undefined = undefined;
      if (line.maxFontSize >= 20) {
        headingLevel = HeadingLevel.HEADING_1;
      } else if (line.maxFontSize >= 15) {
        headingLevel = HeadingLevel.HEADING_2;
      } else if (line.maxFontSize >= 13 && line.isAllBold) {
        headingLevel = HeadingLevel.HEADING_3;
      }

      const trimmed = line.fullText.trim();
      const isBullet = /^[•–\-\*\u2022\u25cf]\s*/.test(trimmed);

      const runs: TextRun[] = [];
      for (let ii = 0; ii < line.items.length; ii++) {
        const item = line.items[ii];
        let text = item.str;
        if (isBullet && ii === 0) {
          text = text.replace(/^[•–\-\*\u2022\u25cf]\s*/, "");
        }
        if (!text) continue;

        runs.push(
          new TextRun({
            text: ii < line.items.length - 1 ? text + " " : text,
            size: item.fontSize * 2,
            bold: item.isBold || headingLevel !== undefined,
            italics: item.isItalic,
            font: "Calibri"
          })
        );
      }

      if (runs.length > 0) {
        docxElements.push(
          new Paragraph({
            heading: headingLevel,
            bullet: isBullet ? { level: 0 } : undefined,
            pageBreakBefore: isFirstLineOfPage && p > 1,
            children: runs,
            spacing: {
              before: headingLevel ? 180 : 0,
              after: headingLevel ? 120 : 100
            }
          })
        );
      }

      isFirstLineOfPage = false;
      lineIdx++;
    }
  }

  if (docxElements.length === 0) {
    docxElements.push(new Paragraph({ children: [new TextRun("Boş belge")] }));
  }

  const wordDoc = new Document({
    creator: options?.creator || "Forma Belge Atölyesi",
    title: options?.title || "Dönüştürülmüş Belge",
    styles: {
      default: {
        document: {
          run: {
            font: "Calibri",
            size: 22
          }
        }
      }
    },
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1440,
              bottom: 1440,
              left: 1440,
              right: 1440
            }
          }
        },
        children: docxElements
      }
    ]
  });

  if (typeof window !== "undefined") {
    const blob = await Packer.toBlob(wordDoc);
    return new Uint8Array(await blob.arrayBuffer());
  }
  const buffer = await Packer.toBuffer(wordDoc);
  return new Uint8Array(buffer);
}

/**
 * 2. Convert Word (.docx) bytes into a vector A4 PDF file with full Turkish Unicode font support
 *    and per-run inline bold/italic rendering (no style bleed!).
 */
export async function docxToPdf(
  docxBytes: Uint8Array,
  options?: DocxToPdfOptions
): Promise<Uint8Array> {
  if (isLegacyOleCompoundBinary(docxBytes)) {
    throw new Error(
      "Eski ikili Word (.doc) formatı doğrudan desteklenmiyor. Lütfen dosyayı Microsoft Word veya LibreOffice ile .docx olarak kaydedip yeniden deneyin."
    );
  }
  if (!isZipArchive(docxBytes)) {
    throw new Error(
      "Geçersiz Word (.docx) dosyası. Lütfen geçerli bir OpenXML .docx belgesi seçin."
    );
  }

  const isNode = typeof window === "undefined" || (typeof process !== "undefined" && Boolean(process?.versions?.node));

  // Extract HTML from docx using mammoth
  let mammothHtml = "";
  if (isNode) {
    const res = await mammoth.convertToHtml({ buffer: Buffer.from(docxBytes) });
    mammothHtml = res.value;
  } else {
    const arrayBuffer = docxBytes.buffer.slice(
      docxBytes.byteOffset,
      docxBytes.byteOffset + docxBytes.byteLength
    );
    const res = await mammoth.convertToHtml({ arrayBuffer: arrayBuffer as any });
    mammothHtml = res.value;
  }

  if (!mammothHtml || mammothHtml.trim() === "") {
    mammothHtml = "<p>Boş Belge</p>";
  }

  const pdfDoc = await PDFDocument.create();
  const fonts = await embedUnicodeFontSet(pdfDoc, true);
  const fontRegular = fonts.regular;
  const fontBold = fonts.bold;
  const fontItalic = fonts.italic;
  const encode = (s: string) => safePdfDrawText(s, fonts.isUnicode);

  const pickFont = (bold: boolean, italic: boolean): PDFFont => {
    if (bold) return fontBold;
    if (italic) return fontItalic;
    return fontRegular;
  };

  const PAGE_WIDTH = 595.28;
  const PAGE_HEIGHT = 841.89;
  const MARGIN_LEFT = options?.margins ?? 50;
  const MARGIN_RIGHT = options?.margins ?? 50;
  const MARGIN_TOP = options?.margins ?? 54;
  const MARGIN_BOTTOM = options?.margins ?? 54;
  const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT;

  let currentPage = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let currentY = PAGE_HEIGHT - MARGIN_TOP;

  function checkPageBreak(neededHeight: number) {
    if (currentY - neededHeight < MARGIN_BOTTOM) {
      currentPage = pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      currentY = PAGE_HEIGHT - MARGIN_TOP;
    }
  }

  const blockRegex = /<(h[1-6]|p|li|tr)[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(mammothHtml)) !== null) {
    const tag = match[1].toLowerCase();
    const innerHtml = match[2];

    let fontSize = options?.fontSize ?? 11;
    let isHeading = false;
    const isBullet = tag === "li";
    const isTableRow = tag === "tr";
    let textColor = rgb(0.12, 0.15, 0.2);

    if (tag === "h1") {
      fontSize = 20;
      isHeading = true;
      textColor = rgb(0.06, 0.09, 0.16);
    } else if (tag === "h2") {
      fontSize = 15;
      isHeading = true;
      textColor = rgb(0.1, 0.13, 0.2);
    } else if (tag === "h3") {
      fontSize = 13;
      isHeading = true;
    }

    if (isTableRow) {
      const cellRegex = /<(td|th)[^>]*>([\s\S]*?)<\/\1>/gi;
      const cellInfos: { text: string; isHeader: boolean }[] = [];
      let cMatch: RegExpExecArray | null;
      while ((cMatch = cellRegex.exec(innerHtml)) !== null) {
        const isTh = cMatch[1].toLowerCase() === "th";
        const cleanCell = decodeHtmlEntities(cMatch[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
        cellInfos.push({ text: cleanCell, isHeader: isTh });
      }

      if (cellInfos.length > 0) {
        const colWidth = CONTENT_WIDTH / cellInfos.length;
        const cellFontSize = 9;
        const cellLineHeight = cellFontSize * 1.3;
        const padX = 5;
        const padY = 5;
        const availCellW = Math.max(20, colWidth - padX * 2);

        const wrappedCells = cellInfos.map((info) => {
          const f = info.isHeader ? fontBold : fontRegular;
          const words = encode(info.text).split(/\s+/).filter(Boolean);
          const lines: string[] = [];
          let cur = "";
          for (const w of words) {
            const candidate = cur ? `${cur} ${w}` : w;
            if (f.widthOfTextAtSize(candidate, cellFontSize) > availCellW && cur) {
              lines.push(cur);
              cur = w;
            } else {
              cur = candidate;
            }
          }
          if (cur) lines.push(cur);
          return { lines: lines.length ? lines : [""], isHeader: info.isHeader };
        });

        const maxLines = Math.max(...wrappedCells.map((wc) => wc.lines.length), 1);
        const rowHeight = Math.max(22, maxLines * cellLineHeight + padY * 2);
        checkPageBreak(rowHeight + 6);

        for (let i = 0; i < wrappedCells.length; i++) {
          const cellX = MARGIN_LEFT + i * colWidth;
          const wc = wrappedCells[i];
          currentPage.drawRectangle({
            x: cellX,
            y: currentY - rowHeight,
            width: colWidth,
            height: rowHeight,
            borderColor: rgb(0.8, 0.85, 0.9),
            borderWidth: 0.5,
            color: wc.isHeader ? rgb(0.93, 0.95, 0.98) : rgb(0.98, 0.99, 1.0)
          });

          const f = wc.isHeader ? fontBold : fontRegular;
          for (let li = 0; li < wc.lines.length; li++) {
            currentPage.drawText(encode(wc.lines[li]), {
              x: cellX + padX,
              y: currentY - padY - cellFontSize - li * cellLineHeight,
              size: cellFontSize,
              font: f,
              color: rgb(0.18, 0.22, 0.28)
            });
          }
        }
        currentY -= rowHeight;
      }
      continue;
    }

    // Parse mixed inline bold/italic runs cleanly without paragraph-wide style bleed
    const runs = parseInlineRuns(innerHtml, isHeading, false);
    const hasContent = runs.some((r) => r.text.trim().length > 0);

    if (!hasContent) {
      currentY -= 8;
      continue;
    }

    // Tokenize into styled segments preserving whitespace and explicit newlines
    interface StyledToken {
      text: string;
      bold: boolean;
      italic: boolean;
      isNewline?: boolean;
      isSpace?: boolean;
    }

    const tokens: StyledToken[] = [];
    if (isBullet) {
      tokens.push({ text: "•  ", bold: false, italic: false });
    }

    for (const run of runs) {
      const safeRun = encode(run.text);
      const parts = safeRun.split(/(\n|\s+)/);
      for (const part of parts) {
        if (!part) continue;
        if (part === "\n") {
          tokens.push({ text: "\n", bold: run.bold, italic: run.italic, isNewline: true });
        } else if (/^\s+$/.test(part)) {
          tokens.push({ text: " ", bold: run.bold, italic: run.italic, isSpace: true });
        } else {
          tokens.push({ text: part, bold: run.bold, italic: run.italic });
        }
      }
    }

    // Wrap styled tokens onto lines
    const wrappedLines: StyledToken[][] = [];
    let curLine: StyledToken[] = [];
    let curLineWidth = 0;

    for (const tok of tokens) {
      if (tok.isNewline) {
        wrappedLines.push(curLine);
        curLine = [];
        curLineWidth = 0;
        if (isBullet) {
          const indentW = fontRegular.widthOfTextAtSize("   ", fontSize);
          curLine.push({ text: "   ", bold: false, italic: false, isSpace: true });
          curLineWidth = indentW;
        }
        continue;
      }

      if (tok.isSpace && curLine.length === 0) continue;

      const f = pickFont(tok.bold, tok.italic);
      const tokW = f.widthOfTextAtSize(tok.text, fontSize);

      if (!tok.isSpace && curLineWidth + tokW > CONTENT_WIDTH && curLine.length > 0) {
        // Trim trailing spaces
        while (curLine.length > 0 && curLine[curLine.length - 1].isSpace) curLine.pop();
        wrappedLines.push(curLine);
        curLine = [];
        curLineWidth = 0;
        if (isBullet) {
          const indentW = fontRegular.widthOfTextAtSize("   ", fontSize);
          curLine.push({ text: "   ", bold: false, italic: false, isSpace: true });
          curLineWidth = indentW;
        }
      }

      curLine.push(tok);
      curLineWidth += tokW;
    }

    while (curLine.length > 0 && curLine[curLine.length - 1].isSpace) curLine.pop();
    if (curLine.length > 0) wrappedLines.push(curLine);

    const lineHeight = fontSize * (options?.lineHeight ?? 1.35);
    if (isHeading) currentY -= 6;

    for (const lineTokens of wrappedLines) {
      checkPageBreak(lineHeight + 4);
      let cursorX = MARGIN_LEFT;

      // Coalesce consecutive tokens sharing the same font style for crisp PDF rendering
      let idx = 0;
      while (idx < lineTokens.length) {
        const t = lineTokens[idx];
        let combined = t.text;
        let nextIdx = idx + 1;
        while (
          nextIdx < lineTokens.length &&
          lineTokens[nextIdx].bold === t.bold &&
          lineTokens[nextIdx].italic === t.italic
        ) {
          combined += lineTokens[nextIdx].text;
          nextIdx++;
        }

        const f = pickFont(t.bold, t.italic);
        currentPage.drawText(encode(combined), {
          x: cursorX,
          y: currentY - fontSize,
          size: fontSize,
          font: f,
          color: textColor
        });
        cursorX += f.widthOfTextAtSize(encode(combined), fontSize);
        idx = nextIdx;
      }

      currentY -= lineHeight;
    }

    currentY -= isHeading ? 10 : 6;
  }

  // Draw footer page numbers
  const totalPages = pdfDoc.getPageCount();
  for (let i = 0; i < totalPages; i++) {
    const p = pdfDoc.getPage(i);
    const pageStr = `Sayfa ${i + 1} / ${totalPages}`;
    const strWidth = fontRegular.widthOfTextAtSize(pageStr, 8.5);
    p.drawText(pageStr, {
      x: (PAGE_WIDTH - strWidth) / 2,
      y: 24,
      size: 8.5,
      font: fontRegular,
      color: rgb(0.5, 0.55, 0.6)
    });
  }

  return await pdfDoc.save();
}
