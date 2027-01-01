import {
  PDFDocument,
  PDFPage,
  PDFName,
  PDFArray,
  PDFDict,
  PDFString,
  PDFHexString,
  PDFNumber,
  rgb,
} from 'pdf-lib';
import {
  embedUnicodeFontSet,
  pdfUnicodeString,
  safePdfDrawText,
} from '../../lib/pdf-unicode-font.ts';
import type {
  PdfBookmarkItem,
  PdfLinkItem,
  TocHeadingCandidate,
  LinkType,
} from './navigationTypes';

/**
 * Safely appends an annotation reference to a page's `/Annots` array,
 * properly resolving indirect `PDFRef` arrays instead of overwriting them.
 */
function appendPageAnnotation(pdfDoc: PDFDocument, page: PDFPage, annotRef: any): void {
  const existingAnnots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (existingAnnots) {
    existingAnnots.push(annotRef);
  } else {
    page.node.set(PDFName.of('Annots'), pdfDoc.context.obj([annotRef]));
  }
}

/**
 * Converts a rectangle `[vx1, vy1, vx2, vy2]` in visual bottom-left page coordinates
 * (relative to the visible CropBox & page `/Rotate`) into raw PDF user-space `/Rect` coordinates.
 */
function visualRectToPdfRect(
  page: PDFPage,
  rect: [number, number, number, number]
): [number, number, number, number] {
  const mediaBox = page.getMediaBox();
  const cropBox = page.getCropBox();
  const boxX = Number.isFinite(cropBox.x) ? cropBox.x : mediaBox.x;
  const boxY = Number.isFinite(cropBox.y) ? cropBox.y : mediaBox.y;
  const boxW = cropBox.width > 0 ? cropBox.width : mediaBox.width;
  const boxH = cropBox.height > 0 ? cropBox.height : mediaBox.height;

  const rawAngle = page.getRotation().angle || 0;
  const pageRot = (((Math.round(rawAngle / 90) * 90) % 360) + 360) % 360;

  const vxMin = Math.min(rect[0], rect[2]);
  const vxMax = Math.max(rect[0], rect[2]);
  const vyMin = Math.min(rect[1], rect[3]);
  const vyMax = Math.max(rect[1], rect[3]);

  const toPdf = (vx: number, vy: number): [number, number] => {
    if (pageRot === 90) {
      return [boxX + boxW - vy, boxY + vx];
    }
    if (pageRot === 180) {
      return [boxX + boxW - vx, boxY + boxH - vy];
    }
    if (pageRot === 270) {
      return [boxX + vy, boxY + boxH - vx];
    }
    return [boxX + vx, boxY + vy];
  };

  const [x1, y1] = toPdf(vxMin, vyMin);
  const [x2, y2] = toPdf(vxMax, vyMax);

  return [
    Math.min(x1, x2),
    Math.min(y1, y2),
    Math.max(x1, x2),
    Math.max(y1, y2),
  ];
}

/**
 * Validate and sanitize link targets
 */
export function validateLink(
  target: string,
  type: LinkType
): { isValid: boolean; isDangerous: boolean; sanitized: string } {
  const trimmed = target.trim();
  const lower = trimmed.toLowerCase();

  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:')
  ) {
    return { isValid: false, isDangerous: true, sanitized: '' };
  }

  if (type === 'external') {
    let sanitized = trimmed;
    if (!/^https?:\/\//i.test(sanitized)) {
      sanitized = `https://${sanitized}`;
    }
    return { isValid: true, isDangerous: false, sanitized };
  }

  if (type === 'email') {
    let sanitized = trimmed;
    if (!sanitized.toLowerCase().startsWith('mailto:')) {
      sanitized = `mailto:${sanitized}`;
    }
    return { isValid: true, isDangerous: false, sanitized };
  }

  if (type === 'internal') {
    const pageNum = parseInt(trimmed, 10);
    const isValid = !isNaN(pageNum) && pageNum > 0;
    return { isValid, isDangerous: false, sanitized: String(pageNum) };
  }

  return { isValid: true, isDangerous: false, sanitized: trimmed };
}

/**
 * Reads real hierarchical PDF Outlines/Bookmarks from a loaded PDF byte array.
 */
export async function readBookmarksFromPdf(pdfBytes: Uint8Array): Promise<PdfBookmarkItem[]> {
  try {
    const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const outlines = pdfDoc.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict);
    if (!outlines) return [];

    const pages = pdfDoc.getPages();
    const resolveDestPageIndex = (itemDict: PDFDict): number => {
      const dest = itemDict.get(PDFName.of('Dest'));
      const resolveDestObj = (obj: any): number => {
        const looked = pdfDoc.context.lookup(obj);
        if (looked instanceof PDFArray && looked.size() > 0) {
          const pRef = looked.get(0);
          const idx = pages.findIndex((p) => p.ref === pRef);
          if (idx >= 0) return idx;
        }
        return 0;
      };
      if (dest) return resolveDestObj(dest);
      const action = itemDict.lookupMaybe(PDFName.of('A'), PDFDict);
      if (action) {
        const d = action.get(PDFName.of('D'));
        if (d) return resolveDestObj(d);
      }
      return 0;
    };

    const decodeTitle = (raw: any): string => {
      if (!raw) return 'Başlık';
      if (raw instanceof PDFHexString || raw instanceof PDFString) {
        try {
          return raw.decodeText();
        } catch {
          return raw.asString?.() || 'Başlık';
        }
      }
      return String(raw).replace(/^\(|\)$/g, '');
    };

    let counter = 0;
    const walk = (firstRef: any, depth = 0): PdfBookmarkItem[] => {
      if (!firstRef || depth > 8) return [];
      const items: PdfBookmarkItem[] = [];
      const seen = new Set<any>();
      let curRef = firstRef;
      while (curRef && !seen.has(curRef)) {
        seen.add(curRef);
        const dict = pdfDoc.context.lookupMaybe(curRef, PDFDict);
        if (!dict) break;
        const title = decodeTitle(pdfDoc.context.lookup(dict.get(PDFName.of('Title'))));
        const pageIndex = resolveDestPageIndex(dict);
        const childFirst = dict.get(PDFName.of('First'));
        const children = childFirst ? walk(childFirst, depth + 1) : undefined;
        items.push({
          id: `bm_${++counter}`,
          title,
          pageIndex,
          children: children && children.length > 0 ? children : undefined,
        });
        curRef = dict.get(PDFName.of('Next'));
      }
      return items;
    };

    return walk(outlines.get(PDFName.of('First')));
  } catch {
    return [];
  }
}

/**
 * Automatically detects likely headings from PDF text runs (largest font sizes per page)
 * for instant Table of Contents generation.
 */
export async function extractHeadingCandidates(pdfBytes: Uint8Array): Promise<TocHeadingCandidate[]> {
  let loadingTask: any = null;
  try {
    const isNode =
      typeof window === 'undefined' ||
      (typeof process !== 'undefined' && Boolean(process?.versions?.node));
    let pdfjs: any;
    if (isNode) {
      pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const { pathToFileURL } = await import(/* @vite-ignore */ 'node:url');
      const path = await import(/* @vite-ignore */ 'node:path');
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
        path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs')
      ).href;
    } else {
      pdfjs = await import('pdfjs-dist');
      if (!pdfjs.GlobalWorkerOptions.workerSrc) {
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
      }
    }
    loadingTask = pdfjs.getDocument({ data: pdfBytes.slice(0) });
    const doc = await loadingTask.promise;

    const allLines: { pageIndex: number; text: string; size: number }[] = [];
    const maxPages = Math.min(doc.numPages, 40);
    for (let p = 1; p <= maxPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const lineMap = new Map<number, { text: string; size: number }>();
      for (const item of tc.items as any[]) {
        if (!item.str || !item.str.trim() || !item.transform) continue;
        const size = Math.round(Math.hypot(item.transform[0], item.transform[1]) * 10) / 10;
        const yBucket = Math.round(item.transform[5] / 4) * 4;
        const prev = lineMap.get(yBucket);
        if (prev) {
          prev.text = `${prev.text} ${item.str.trim()}`.trim();
          prev.size = Math.max(prev.size, size);
        } else {
          lineMap.set(yBucket, { text: item.str.trim(), size });
        }
      }
      const ys = Array.from(lineMap.keys()).sort((a, b) => b - a);
      for (const y of ys) {
        const entry = lineMap.get(y)!;
        if (entry.text.length >= 2 && entry.text.length <= 100) {
          allLines.push({ pageIndex: p - 1, text: entry.text, size: entry.size });
        }
      }
    }

    if (!allLines.length) return [];
    const sortedSizes = allLines.map((l) => l.size).sort((a, b) => a - b);
    const bodySize = sortedSizes[Math.floor(sortedSizes.length * 0.5)] || 11;

    const candidates: TocHeadingCandidate[] = [];
    for (const line of allLines) {
      if (line.size >= bodySize * 1.18 || /^\d+\.\s+[A-ZÇĞİÖŞÜ]/.test(line.text)) {
        const level: 1 | 2 | 3 =
          line.size >= bodySize * 1.55 ? 1 : line.size >= bodySize * 1.25 ? 2 : 3;
        candidates.push({
          id: `toc_${candidates.length + 1}`,
          title: line.text,
          pageIndex: line.pageIndex,
          level,
          fontSize: Math.round(line.size),
          selected: true,
        });
        if (candidates.length >= 30) break;
      }
    }
    return candidates;
  } catch {
    return [];
  } finally {
    if (loadingTask) {
      try {
        await loadingTask.destroy();
      } catch {}
    }
  }
}

/**
 * Write bookmarks into PDF Catalog /Outlines hierarchy using UTF-16BE Unicode encoding
 * so Turkish characters display flawlessly in Adobe Acrobat and all PDF viewers.
 */
export async function writeBookmarksToPdf(
  pdfBytes: Uint8Array,
  bookmarks: PdfBookmarkItem[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const pageCount = pdfDoc.getPageCount();

  if (!bookmarks.length) {
    pdfDoc.catalog.delete(PDFName.of('Outlines'));
    return await pdfDoc.save();
  }

  const outlinesDict = pdfDoc.context.obj({
    Type: 'Outlines',
  });
  const outlinesRef = pdfDoc.context.register(outlinesDict);

  const buildOutlineItems = (
    items: PdfBookmarkItem[],
    parentRef: any
  ): { firstRef: any; lastRef: any; count: number } => {
    let firstRef: any = null;
    let prevRef: any = null;
    let prevDict: any = null;
    let totalCount = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const targetPageIdx = Math.max(0, Math.min(pageCount - 1, item.pageIndex));
      const pageRef = pdfDoc.getPage(targetPageIdx).ref;

      const itemDict = pdfDoc.context.obj({
        Title: pdfUnicodeString(item.title),
        Parent: parentRef,
        Dest: [pageRef, PDFName.of('Fit')],
      });
      const itemRef = pdfDoc.context.register(itemDict);

      if (!firstRef) firstRef = itemRef;

      if (prevDict && prevRef) {
        prevDict.set(PDFName.of('Next'), itemRef);
        itemDict.set(PDFName.of('Prev'), prevRef);
      }

      prevRef = itemRef;
      prevDict = itemDict;
      totalCount++;

      if (item.children && item.children.length > 0) {
        const childRes = buildOutlineItems(item.children, itemRef);
        if (childRes.firstRef) {
          itemDict.set(PDFName.of('First'), childRes.firstRef);
          itemDict.set(PDFName.of('Last'), childRes.lastRef);
          itemDict.set(PDFName.of('Count'), PDFNumber.of(childRes.count));
          totalCount += childRes.count;
        }
      }
    }

    return { firstRef, lastRef: prevRef, count: totalCount };
  };

  const topRes = buildOutlineItems(bookmarks, outlinesRef);
  if (topRes.firstRef) {
    outlinesDict.set(PDFName.of('First'), topRes.firstRef);
    outlinesDict.set(PDFName.of('Last'), topRes.lastRef);
    outlinesDict.set(PDFName.of('Count'), PDFNumber.of(topRes.count));
    pdfDoc.catalog.set(PDFName.of('Outlines'), outlinesRef);
  }

  return await pdfDoc.save();
}

/**
 * Generate and insert a dedicated, clickable Table of Contents (TOC) page
 * with full Turkish/Unicode TrueType font support.
 */
export async function generateTocPage(
  pdfBytes: Uint8Array,
  headings: TocHeadingCandidate[],
  title: string = 'İÇİNDEKİLER'
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const fonts = await embedUnicodeFontSet(pdfDoc, false);
  const fontBold = fonts.bold;
  const fontRegular = fonts.regular;

  const tocPage = pdfDoc.insertPage(0, [595.28, 841.89]);
  const { width, height } = tocPage.getSize();

  tocPage.drawText(safePdfDrawText(title, fonts.isUnicode), {
    x: 50,
    y: height - 70,
    size: 20,
    font: fontBold,
    color: rgb(0.1, 0.1, 0.2),
  });

  tocPage.drawLine({
    start: { x: 50, y: height - 85 },
    end: { x: width - 50, y: height - 85 },
    thickness: 1.5,
    color: rgb(0.3, 0.3, 0.8),
  });

  let curY = height - 120;
  const filteredHeadings = headings.filter((h) => h.selected);

  for (let idx = 0; idx < filteredHeadings.length; idx++) {
    if (curY < 60) break;
    const h = filteredHeadings[idx];

    const targetPageIndex = h.pageIndex + 1;
    const targetPageNum = targetPageIndex + 1;

    const indent = (h.level - 1) * 18;
    const itemFont = h.level === 1 ? fontBold : fontRegular;
    const itemFontSize = h.level === 1 ? 12 : 10;

    const safeTitle = safePdfDrawText(h.title, fonts.isUnicode);
    const textX = 50 + indent;
    const pageNumText = String(targetPageNum);
    const numWidth = itemFont.widthOfTextAtSize(pageNumText, itemFontSize);
    const numX = width - 50 - numWidth;

    tocPage.drawText(safeTitle, {
      x: textX,
      y: curY,
      size: itemFontSize,
      font: itemFont,
      color: rgb(0.15, 0.15, 0.2),
    });

    tocPage.drawText(pageNumText, {
      x: numX,
      y: curY,
      size: itemFontSize,
      font: itemFont,
      color: rgb(0.2, 0.2, 0.3),
    });

    const titleWidth = itemFont.widthOfTextAtSize(safeTitle, itemFontSize);
    const dotsStartX = textX + titleWidth + 6;
    const dotsEndX = numX - 6;
    if (dotsEndX > dotsStartX + 10) {
      const dotSpan = '. '.repeat(Math.floor((dotsEndX - dotsStartX) / 6));
      tocPage.drawText(dotSpan, {
        x: dotsStartX,
        y: curY,
        size: itemFontSize,
        font: fontRegular,
        color: rgb(0.6, 0.6, 0.7),
      });
    }

    if (targetPageIndex < pdfDoc.getPageCount()) {
      const targetRef = pdfDoc.getPage(targetPageIndex).ref;
      const linkDict = pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [textX, curY - 2, width - 50, curY + itemFontSize + 2],
        Border: [0, 0, 0],
        Dest: [targetRef, PDFName.of('Fit')],
      });
      const linkRef = pdfDoc.context.register(linkDict);
      appendPageAnnotation(pdfDoc, tocPage, linkRef);
    }

    curY -= h.level === 1 ? 24 : 18;
  }

  return await pdfDoc.save();
}

/**
 * Add Link Annotations (external HTTPS, mailto, internal page GoTo)
 * with CropBox + page-rotation coordinate mapping and safe indirect `/Annots` resolution.
 */
export async function addLinksToPdf(
  pdfBytes: Uint8Array,
  links: PdfLinkItem[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const pageCount = pdfDoc.getPageCount();

  for (const link of links) {
    if (link.pageIndex < 0 || link.pageIndex >= pageCount) continue;

    const validation = validateLink(link.target, link.type);
    if (!validation.isValid || validation.isDangerous) {
      console.warn('Güvensiz veya geçersiz bağlantı reddedildi:', link.target);
      continue;
    }

    const page = pdfDoc.getPage(link.pageIndex);
    const pdfRect = visualRectToPdfRect(page, link.rect);

    let actionDict: any;
    if (link.type === 'external' || link.type === 'email') {
      actionDict = pdfDoc.context.obj({
        S: 'URI',
        URI: PDFString.of(validation.sanitized),
      });
    } else if (link.type === 'internal') {
      const targetPageNum = parseInt(validation.sanitized, 10);
      const targetIdx = Math.max(0, Math.min(pageCount - 1, targetPageNum - 1));
      const targetRef = pdfDoc.getPage(targetIdx).ref;
      actionDict = pdfDoc.context.obj({
        S: 'GoTo',
        D: [targetRef, PDFName.of('Fit')],
      });
    }

    if (actionDict) {
      const linkDict = pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: pdfRect,
        Border: [0, 0, 1],
        C: [0.1, 0.4, 0.9],
        A: actionDict,
      });
      const linkRef = pdfDoc.context.register(linkDict);
      appendPageAnnotation(pdfDoc, page, linkRef);
    }
  }

  return await pdfDoc.save();
}
