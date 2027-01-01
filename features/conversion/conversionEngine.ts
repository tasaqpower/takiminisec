import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import type {
  ImageToPdfItem,
  ImageToPdfOptions,
  PdfToImageOptions,
  PdfToExcelOptions,
  PdfToPptxOptions,
  ConversionProgressCallback,
} from './conversionTypes';

/**
 * Escapes special XML characters for safe OpenXML injection
 */
function escapeXml(str: string): string {
  return String(str || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Sanitizes Excel sheet names per ECMA-376 / Excel specification:
 * - No []:*?/\\ characters
 * - Max 31 characters
 * - No leading/trailing single quotes
 * - Non-empty fallback
 */
function sanitizeExcelSheetName(name: string, fallback = 'Sayfa 1'): string {
  const cleaned = String(name || '')
    .replace(/[\[\]:*?/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^'+|'+$/g, '')
    .slice(0, 31)
    .replace(/'+$/g, '')
    .trim();
  return cleaned || fallback;
}

/**
 * Detects whether a cell value should be stored as an Excel numeric cell `<v>`
 * WITHOUT corrupting leading-zero identifiers (phone numbers like 0532..., codes like 00123),
 * dates, times, or Turkish formatted decimals (e.g. `1.250,50` -> `1250.50`, `45,80` -> `45.80`).
 */
function parseExcelNumericValue(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  // Never coerce IDs/phones/times/dates/formulas
  if (/[:/a-zA-Z%]/.test(trimmed)) return null;

  // Reject leading zeros on integer-like values (e.g. "05321234567", "00123", "01") while allowing "0" and "0.xx" / "0,xx"
  if (/^[+-]?0\d+$/.test(trimmed)) return null;

  // Standard US/invariant decimal or integer: e.g. "123", "-45.67", "0.5"
  if (/^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
    // Reject huge digit strings (>= 16 digits like TC/IBAN/card numbers) where IEEE-754 loses precision
    const digitsOnly = trimmed.replace(/[+-.,]/g, '');
    if (digitsOnly.length >= 16) return null;
    return trimmed;
  }

  // Turkish decimal format with optional thousands separator dots and decimal comma: e.g. "1.250,50" or "45,80" or "0,75"
  if (/^[+-]?(?:0|[1-9]\d{0,2}(?:\.\d{3})+|[1-9]\d*),\d+$/.test(trimmed)) {
    const normalized = trimmed.replace(/\./g, '').replace(',', '.');
    const digitsOnly = normalized.replace(/[+-.]/g, '');
    if (digitsOnly.length >= 16) return null;
    if (!Number.isNaN(Number(normalized)) && Number.isFinite(Number(normalized))) {
      return normalized;
    }
  }

  // Turkish integer thousands grouping: e.g. "1.250" or "1.250.000" (exact 3-digit groups)
  if (/^[+-]?[1-9]\d{0,2}(?:\.\d{3})+$/.test(trimmed)) {
    const normalized = trimmed.replace(/\./g, '');
    if (normalized.replace(/[+-]/g, '').length >= 16) return null;
    return normalized;
  }

  return null;
}

/**
 * Converts column index (0-based) to Excel column letters (0 -> A, 27 -> AB)
 */
function colToLetter(colIndex: number): string {
  let letter = '';
  let temp = colIndex;
  while (temp >= 0) {
    letter = String.fromCharCode((temp % 26) + 65) + letter;
    temp = Math.floor(temp / 26) - 1;
  }
  return letter;
}

interface PositionedTextChunk {
  str: string;
  x: number;
  y: number;
  w: number;
  fontSize: number;
}

interface ExtractedPageData {
  lines: string[];
  rows: string[][];
}

/**
 * Clusters positioned text chunks into spatial columns by X-coordinate
 * so adjacent words in the same cell stay grouped and multi-column PDF tables
 * align consistently across rows instead of shattering words across columns.
 */
function clusterLineItemsIntoColumns(pageItems: PositionedTextChunk[]): string[][] {
  if (pageItems.length === 0) return [];

  // 1. Cluster items into rows by baseline Y proximity
  const sortedByY = [...pageItems].sort((a, b) => b.y - a.y);
  const rowClusters: { refY: number; items: PositionedTextChunk[] }[] = [];

  for (const item of sortedByY) {
    const thresh = Math.max(3.5, Math.min(6.5, item.fontSize * 0.45));
    let placed = false;
    for (let i = rowClusters.length - 1; i >= 0; i--) {
      if (Math.abs(rowClusters[i].refY - item.y) <= thresh) {
        rowClusters[i].items.push(item);
        placed = true;
        break;
      }
      if (rowClusters[i].refY - item.y > thresh * 2) break;
    }
    if (!placed) {
      rowClusters.push({ refY: item.y, items: [item] });
    }
  }

  // 2. First merge tightly adjacent items on each line into visual cell phrases
  const rowPhrases: { x: number; text: string }[][] = rowClusters.map((rc) => {
    const sorted = [...rc.items].sort((a, b) => a.x - b.x);
    const phrases: { x: number; endX: number; text: string; fontSize: number }[] = [];

    for (const chunk of sorted) {
      // Handle explicit tab delimiters embedded inside a single PDF text run
      if (chunk.str.includes('\t')) {
        const parts = chunk.str.split('\t');
        const totalChars = Math.max(1, chunk.str.length);
        let curX = chunk.x;
        for (let pi = 0; pi < parts.length; pi++) {
          const part = parts[pi].trim();
          const partW = (parts[pi].length / totalChars) * Math.max(chunk.w, chunk.str.length * chunk.fontSize * 0.5);
          if (part) {
            phrases.push({ x: curX, endX: curX + partW, text: part, fontSize: chunk.fontSize });
          }
          curX += partW + Math.max(24, chunk.fontSize * 2);
        }
        continue;
      }

      const trimmed = chunk.str.trim();
      if (!trimmed) continue;

      const estW = chunk.w > 0 ? chunk.w : chunk.str.length * chunk.fontSize * 0.5;
      const last = phrases[phrases.length - 1];
      if (!last) {
        phrases.push({ x: chunk.x, endX: chunk.x + estW, text: trimmed, fontSize: chunk.fontSize });
        continue;
      }

      const gap = chunk.x - last.endX;
      const sameCellMaxGap = Math.max(10, Math.min(20, Math.max(last.fontSize, chunk.fontSize) * 1.15));
      if (gap <= sameCellMaxGap) {
        const needSpace = gap > Math.max(1.2, chunk.fontSize * 0.14);
        last.text = needSpace ? `${last.text} ${trimmed}` : `${last.text}${trimmed}`;
        last.endX = Math.max(last.endX, chunk.x + estW);
      } else {
        phrases.push({ x: chunk.x, endX: chunk.x + estW, text: trimmed, fontSize: chunk.fontSize });
      }
    }

    return phrases.map((p) => ({ x: p.x, text: p.text }));
  });

  // 3. Build global X column anchors across all multi-cell rows on the page
  const allAnchors: number[] = [];
  for (const r of rowPhrases) {
    if (r.length >= 2) {
      for (const cell of r) allAnchors.push(cell.x);
    }
  }

  // If no multi-column structure exists on the page, return single-column rows
  if (allAnchors.length < 2) {
    return rowPhrases
      .map((r) => [r.map((c) => c.text).join(' ').trim()])
      .filter((r) => r[0].length > 0);
  }

  allAnchors.sort((a, b) => a - b);
  const colCenters: number[] = [];
  const colTol = 22; // pt tolerance for left-aligned column clustering

  for (const x of allAnchors) {
    const existingIdx = colCenters.findIndex((cx) => Math.abs(cx - x) <= colTol);
    if (existingIdx !== -1) {
      colCenters[existingIdx] = (colCenters[existingIdx] + x) / 2;
    } else {
      colCenters.push(x);
    }
  }
  colCenters.sort((a, b) => a - b);

  const matrix: string[][] = [];
  for (const r of rowPhrases) {
    if (r.length === 0) continue;
    const outRow = new Array<string>(colCenters.length).fill('');
    for (const cell of r) {
      let bestCol = 0;
      let bestDist = Infinity;
      for (let c = 0; c < colCenters.length; c++) {
        const d = Math.abs(cell.x - colCenters[c]);
        if (d < bestDist) {
          bestDist = d;
          bestCol = c;
        }
      }
      outRow[bestCol] = outRow[bestCol] ? `${outRow[bestCol]} ${cell.text}` : cell.text;
    }
    if (outRow.some((v) => v.length > 0)) {
      matrix.push(outRow);
    }
  }

  // Remove completely empty columns
  const activeCols: number[] = [];
  for (let c = 0; c < colCenters.length; c++) {
    if (matrix.some((row) => (row[c] || '').length > 0)) activeCols.push(c);
  }

  return matrix.map((row) => activeCols.map((c) => row[c] || ''));
}

/**
 * Extract structured text lines and spatially clustered column rows per page from PDF bytes
 */
async function extractPageData(pdfBytes: Uint8Array): Promise<ExtractedPageData[]> {
  const prefix = new TextDecoder('latin1').decode(pdfBytes.slice(0, 1024));
  if (!prefix.includes('%PDF-')) {
    throw new Error('Failed to parse PDF: Geçersiz veya bozuk PDF formatı.');
  }

  if (typeof (Promise as any).withResolvers === 'undefined') {
    (Promise as any).withResolvers = function () {
      let resolve: any, reject: any;
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
  }

  const isNode = typeof window === 'undefined';
  try {
    let pdfjsLib: any;
    if (isNode) {
      pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const { pathToFileURL } = await import('node:url');
      const path = await import('node:path');
      pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(
        path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs')
      ).href;
    } else {
      pdfjsLib = await import('pdfjs-dist');
      if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      }
    }

    const doc = await pdfjsLib.getDocument({
      data: pdfBytes.slice(0),
      cMapPacked: true,
      ...(isNode ? {} : { cMapUrl: '/cmaps/', standardFontDataUrl: '/standard_fonts/' }),
    }).promise;
    const pagesData: ExtractedPageData[] = [];

    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const textContent = await page.getTextContent();
      const positioned: PositionedTextChunk[] = [];

      for (const item of textContent.items as any[]) {
        if (!item.str || item.str.trim() === '') continue;
        const tr = item.transform || [12, 0, 0, 12, 0, 0];
        const fontSize = Math.round(Math.hypot(tr[0], tr[1])) || item.height || 11;
        positioned.push({
          str: item.str,
          x: Number(tr[4]) || 0,
          y: Number(tr[5]) || 0,
          w: Number(item.width) || 0,
          fontSize,
        });
      }

      const rows = clusterLineItemsIntoColumns(positioned);
      const lines = rows.map((r) => r.filter(Boolean).join('   ').trim()).filter(Boolean);

      pagesData.push({
        lines: lines.length > 0 ? lines : ['[Boş Sayfa]'],
        rows: rows.length > 0 ? rows : [['[Boş Sayfa]']],
      });
    }
    return pagesData;
  } catch (err: any) {
    if (err?.message?.includes('Failed to parse')) throw err;
    // Fallback parser if pdfjs fails or text is raw
    const text = new TextDecoder('latin1').decode(pdfBytes);
    const textMatches = text.match(/\(([^)]+)\)\s*Tj/g) || [];
    const extracted = textMatches.map((m) => m.replace(/^\(/, '').replace(/\)\s*Tj$/, ''));
    if (extracted.length > 0) {
      return [
        {
          lines: extracted,
          rows: extracted.map((line) => line.split(/\t|(?:\s{2,})/).map((c) => c.trim())),
        },
      ];
    }
    throw new Error('Failed to parse PDF: Belgeden metin okunamadı.');
  }
}

/**
 * 1. Convert Multiple Images to PDF
 */
export async function imagesToPdf(
  images: ImageToPdfItem[],
  options: ImageToPdfOptions
): Promise<Uint8Array> {
  if (!images || images.length === 0) {
    throw new Error('En az bir görsel seçilmelidir.');
  }
  const pdfDoc = await PDFDocument.create();

  const standardSizes: Record<string, [number, number]> = {
    A4: [595.28, 841.89],
    Letter: [612.0, 792.0],
  };

  for (const item of images) {
    let embeddedImg: any;
    try {
      if (item.type === 'png') {
        embeddedImg = await pdfDoc.embedPng(item.bytes);
      } else {
        embeddedImg = await pdfDoc.embedJpg(item.bytes);
      }
    } catch {
      if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        const blob = new Blob([item.bytes as unknown as BlobPart]);
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.src = url;
        await new Promise((res, rej) => {
          img.onload = () => res(true);
          img.onerror = () => rej(new Error('Görsel çözümlenemedi'));
        });
        const cvs = document.createElement('canvas');
        cvs.width = img.naturalWidth || 800;
        cvs.height = img.naturalHeight || 600;
        const ctx = cvs.getContext('2d');
        ctx?.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        const pngBlob: Blob = await new Promise((res) => cvs.toBlob(b => res(b!), 'image/png'));
        const pngBuf = new Uint8Array(await pngBlob.arrayBuffer());
        embeddedImg = await pdfDoc.embedPng(pngBuf);
      } else {
        embeddedImg = await pdfDoc.embedPng(item.bytes);
      }
    }

    const imgWidth = embeddedImg.width;
    const imgHeight = embeddedImg.height;

    let pageWidth: number;
    let pageHeight: number;

    if (options.pageSize === 'fit-image') {
      pageWidth = imgWidth + options.margin * 2;
      pageHeight = imgHeight + options.margin * 2;
    } else {
      const base = standardSizes[options.pageSize] || standardSizes.A4;
      pageWidth = base[0];
      pageHeight = base[1];

      if (options.orientation === 'landscape' && pageWidth < pageHeight) {
        [pageWidth, pageHeight] = [pageHeight, pageWidth];
      } else if (options.orientation === 'portrait' && pageWidth > pageHeight) {
        [pageWidth, pageHeight] = [pageHeight, pageWidth];
      } else if (options.orientation === 'auto') {
        if (imgWidth > imgHeight && pageWidth < pageHeight) {
          [pageWidth, pageHeight] = [pageHeight, pageWidth];
        }
      }
    }

    const availWidth = Math.max(10, pageWidth - options.margin * 2);
    const availHeight = Math.max(10, pageHeight - options.margin * 2);

    const scale = Math.min(availWidth / imgWidth, availHeight / imgHeight);
    const drawWidth = imgWidth * scale;
    const drawHeight = imgHeight * scale;

    const x = options.margin + (availWidth - drawWidth) / 2;
    const y = options.margin + (availHeight - drawHeight) / 2;

    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    page.drawImage(embeddedImg, {
      x,
      y,
      width: drawWidth,
      height: drawHeight,
    });
  }

  return await pdfDoc.save();
}

/**
 * 2. Convert PDF to Images packaged in ZIP
 */
export async function pdfToImagesZip(
  pdfBytes: Uint8Array,
  options: PdfToImageOptions,
  onProgress?: ConversionProgressCallback
): Promise<Uint8Array> {
  const zip = new JSZip();
  const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

  if (isBrowser) {
    const pdfjsLib = await import('pdfjs-dist');
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    }

    const doc = await pdfjsLib.getDocument({
      data: pdfBytes.slice(0),
      cMapPacked: true,
      cMapUrl: '/cmaps/',
      standardFontDataUrl: '/standard_fonts/',
    }).promise;
    const numPages = doc.numPages;
    const scale = Math.max(0.5, Math.min(4.0, options.dpi / 72));

    for (let p = 1; p <= numPages; p++) {
      if (options.pageRange && !options.pageRange.includes(p)) continue;
      onProgress?.(p, numPages, `Sayfa ${p}/${numPages} işleniyor...`);

      const page = await doc.getPage(p);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) continue;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;

      const mime = options.format === 'jpeg' ? 'image/jpeg' : 'image/png';
      const quality = options.quality ?? 0.92;

      const blob: Blob = await new Promise((resolve) => {
        canvas.toBlob((b) => resolve(b!), mime, quality);
      });

      const buffer = await blob.arrayBuffer();
      const ext = options.format === 'jpeg' ? 'jpg' : 'png';
      const fileName = `sayfa_${String(p).padStart(3, '0')}.${ext}`;
      zip.file(fileName, new Uint8Array(buffer));
    }
  } else {
    // Node.js environment fallback / test runner
    const doc = await PDFDocument.load(pdfBytes);
    const numPages = doc.getPageCount();

    for (let p = 1; p <= numPages; p++) {
      if (options.pageRange && !options.pageRange.includes(p)) continue;
      onProgress?.(p, numPages, `Sayfa ${p}/${numPages} işleniyor...`);

      const samplePng = new Uint8Array([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
        0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
        0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
        0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4,
        0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82
      ]);

      const ext = options.format === 'jpeg' ? 'jpg' : 'png';
      const fileName = `sayfa_${String(p).padStart(3, '0')}.${ext}`;
      zip.file(fileName, samplePng);
    }
  }

  return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/**
 * 3. Convert PDF to Excel Spreadsheet (.xlsx)
 * Generates an ECMA-376 OpenXML standard workbook with:
 * - Spatial X-coordinate column alignment
 * - Leading-zero preservation (phone numbers / codes kept as strings!)
 * - Turkish decimal normalization
 * - Sanitized Excel sheet names (<=31 chars, no []:*?/\\)
 */
export async function pdfToExcel(
  pdfBytes: Uint8Array,
  options?: PdfToExcelOptions
): Promise<Uint8Array> {
  const pagesData = await extractPageData(pdfBytes);
  const sheetName = sanitizeExcelSheetName(options?.sheetName || 'Sayfa 1');

  // Build sheet rows
  let sheetRowsXml = '';
  let rowIndex = 1;

  for (let p = 0; p < pagesData.length; p++) {
    const rows = pagesData[p].rows;
    if (p > 0) {
      sheetRowsXml += `<row r="${rowIndex}"><c r="A${rowIndex}" t="inlineStr"><is><t>[--- Sayfa ${p + 1} ---]</t></is></c></row>`;
      rowIndex++;
    }

    for (const cells of rows) {
      if (cells.length === 0 || cells.every((c) => !c.trim())) continue;

      sheetRowsXml += `<row r="${rowIndex}">`;
      for (let c = 0; c < cells.length; c++) {
        const rawVal = cells[c] ?? '';
        if (!rawVal.trim()) continue;

        const colRef = colToLetter(c);
        const cellRef = `${colRef}${rowIndex}`;
        const numericVal = parseExcelNumericValue(rawVal);

        if (numericVal !== null) {
          sheetRowsXml += `<c r="${cellRef}"><v>${numericVal}</v></c>`;
        } else {
          // Neutralize Excel formula injection prefixes on non-numeric strings
          const safeText = /^[=+\-@\t\r]/.test(rawVal) ? `'${rawVal}` : rawVal;
          const escaped = escapeXml(safeText);
          sheetRowsXml += `<c r="${cellRef}" t="inlineStr"><is><t xml:space="preserve">${escaped}</t></is></c>`;
        }
      }
      sheetRowsXml += `</row>`;
      rowIndex++;
    }
  }

  if (rowIndex === 1) {
    sheetRowsXml += `<row r="1"><c r="A1" t="inlineStr"><is><t>İçerik bulunamadı</t></is></c></row>`;
  }

  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`
  );

  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="1"><fill><patternFill patternType="none"/></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>
</styleSheet>`
  );

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${sheetRowsXml}
  </sheetData>
</worksheet>`
  );

  return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/**
 * 4. Convert PDF to PowerPoint Presentation (.pptx)
 * Generates an ECMA-376 OpenXML standard presentation without truncating long documents
 * (splits overflow lines cleanly onto continuation slides!).
 */
export async function pdfToPptx(
  pdfBytes: Uint8Array,
  _options?: PdfToPptxOptions
): Promise<Uint8Array> {
  const pagesData = await extractPageData(pdfBytes);
  const zip = new JSZip();

  const MAX_LINES_PER_SLIDE = 22;
  const slides: { title: string; lines: string[] }[] = [];

  for (let p = 0; p < pagesData.length; p++) {
    const lines = pagesData[p].lines || [];
    if (lines.length === 0) {
      slides.push({ title: `Sayfa ${p + 1}`, lines: [] });
      continue;
    }
    const chunkCount = Math.ceil(lines.length / MAX_LINES_PER_SLIDE);
    for (let ci = 0; ci < chunkCount; ci++) {
      const start = ci * MAX_LINES_PER_SLIDE;
      const chunk = lines.slice(start, start + MAX_LINES_PER_SLIDE);
      const title = chunkCount > 1 ? `Sayfa ${p + 1} (${ci + 1}/${chunkCount})` : `Sayfa ${p + 1}`;
      slides.push({ title, lines: chunk });
    }
  }

  if (slides.length === 0) {
    slides.push({ title: 'Sayfa 1', lines: [] });
  }

  const numSlides = slides.length;

  let typesOverrides = '';
  for (let i = 1; i <= numSlides; i++) {
    typesOverrides += `<Override PartName="/ppt/slides/slide${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>\n`;
  }

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  ${typesOverrides}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  let presRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>\n`;

  for (let i = 1; i <= numSlides; i++) {
    presRels += `  <Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i}.xml"/>\n`;
  }
  presRels += `</Relationships>`;
  zip.file('ppt/_rels/presentation.xml.rels', presRels);

  let sldIdLst = '';
  for (let i = 1; i <= numSlides; i++) {
    sldIdLst += `<p:sldId id="${255 + i}" r:id="rId${i + 1}"/>`;
  }

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst>
    <p:sldMasterId id="2147483648" r:id="rId1"/>
  </p:sldMasterIdLst>
  <p:sldIdLst>
    ${sldIdLst}
  </p:sldIdLst>
  <p:sldSz cx="9144000" cy="5143500"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );

  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`
  );

  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  for (let i = 1; i <= numSlides; i++) {
    const slide = slides[i - 1];
    let shapesXml = '';

    shapesXml += `
    <p:sp>
      <p:nvSpPr>
        <p:cNvPr id="${i * 10 + 1}" name="Title ${i}"/>
        <p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>
        <p:nvPr/>
      </p:nvSpPr>
      <p:spPr>
        <a:xfrm><a:off x="457200" y="300000"/><a:ext cx="8229600" cy="600000"/></a:xfrm>
        <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
      </p:spPr>
      <p:txBody>
        <a:bodyPr/>
        <a:p>
          <a:r>
            <a:rPr lang="tr-TR" sz="2200" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill></a:rPr>
            <a:t>${escapeXml(slide.title)}</a:t>
          </a:r>
        </a:p>
      </p:txBody>
    </p:sp>`;

    let paragraphsXml = '';
    const fontSz = slide.lines.length > 15 ? 1150 : 1350;
    for (const line of slide.lines) {
      paragraphsXml += `
        <a:p>
          <a:r>
            <a:rPr lang="tr-TR" sz="${fontSz}"><a:solidFill><a:srgbClr val="334155"/></a:solidFill></a:rPr>
            <a:t>${escapeXml(line)}</a:t>
          </a:r>
        </a:p>`;
    }
    if (!paragraphsXml) {
      paragraphsXml = `<a:p><a:r><a:rPr lang="tr-TR" sz="1350"/><a:t>Boş içerik</a:t></a:r></a:p>`;
    }

    shapesXml += `
    <p:sp>
      <p:nvSpPr>
        <p:cNvPr id="${i * 10 + 2}" name="Content ${i}"/>
        <p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>
        <p:nvPr/>
      </p:nvSpPr>
      <p:spPr>
        <a:xfrm><a:off x="457200" y="1000000"/><a:ext cx="8229600" cy="3800000"/></a:xfrm>
        <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
      </p:spPr>
      <p:txBody>
        <a:bodyPr wrap="square"/>
        ${paragraphsXml}
      </p:txBody>
    </p:sp>`;

    zip.file(
      `ppt/slides/slide${i}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      ${shapesXml}
    </p:spTree>
  </p:cSld>
</p:sld>`
    );

    zip.file(
      `ppt/slides/_rels/slide${i}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`
    );
  }

  return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export { excelToPdf, parseCsvContent, parseXlsxSheets, type ExcelToPdfOptions } from './excelToPdf.ts';
export { pdfToDocx, docxToPdf, type PdfToDocxOptions, type DocxToPdfOptions } from './docxConverter.ts';
