import { PDFDocument, degrees } from 'pdf-lib';
import type {
  PageCropOptions,
  PageCropMargins,
  PageResizeOptions,
  PageStandardSize,
  PageSizingScope,
} from './pageSizingTypes';

export const STANDARD_SIZES: Record<Exclude<PageStandardSize, 'Custom'>, [number, number]> = {
  A3: [841.89, 1190.55],
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  Letter: [612.0, 792.0],
  Legal: [612.0, 1008.0],
};

function normalizeQuarterRotation(angle?: number): 0 | 90 | 180 | 270 {
  const norm = (((Math.round((angle || 0) / 90) * 90) % 360) + 360) % 360;
  if (norm === 90 || norm === 180 || norm === 270) return norm;
  return 0;
}

function shouldApplyToPage(pageIndex: number, scope: PageSizingScope, selectedPages?: number[]): boolean {
  const pNum = pageIndex + 1;
  if (scope === 'all') return true;
  if (scope === 'even') return pNum % 2 === 0;
  if (scope === 'odd') return pNum % 2 === 1;
  if (scope === 'single' || scope === 'selected') {
    return selectedPages ? selectedPages.includes(pNum) : pageIndex === 0;
  }
  return true;
}

/**
 * Crop PDF pages by setting standard `/CropBox` dictionary boundaries relative to existing
 * MediaBox/CropBox, accurately mapping visual `{ top, bottom, left, right }` margins across
 * rotated pages (`0°`, `90°`, `180°`, `270°`) while preserving page rotation.
 */
export async function cropPdfPages(
  pdfBytes: Uint8Array,
  options: PageCropOptions
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const pageCount = pdfDoc.getPageCount();
  const top = Math.max(0, options.margins.top || 0);
  const bottom = Math.max(0, options.margins.bottom || 0);
  const left = Math.max(0, options.margins.left || 0);
  const right = Math.max(0, options.margins.right || 0);

  for (let i = 0; i < pageCount; i++) {
    if (!shouldApplyToPage(i, options.scope, options.selectedPages)) continue;

    const page = pdfDoc.getPage(i);
    const mediaBox = page.getMediaBox();
    const existing = page.getCropBox();
    const baseX = Number.isFinite(existing.x) ? existing.x : mediaBox.x;
    const baseY = Number.isFinite(existing.y) ? existing.y : mediaBox.y;
    const baseW = existing.width > 0 ? existing.width : mediaBox.width;
    const baseH = existing.height > 0 ? existing.height : mediaBox.height;

    const rot = normalizeQuarterRotation(page.getRotation().angle);
    let pdfLeft = left;
    let pdfRight = right;
    let pdfTop = top;
    let pdfBottom = bottom;

    if (rot === 90) {
      pdfLeft = top;
      pdfRight = bottom;
      pdfTop = right;
      pdfBottom = left;
    } else if (rot === 180) {
      pdfLeft = right;
      pdfRight = left;
      pdfTop = bottom;
      pdfBottom = top;
    } else if (rot === 270) {
      pdfLeft = bottom;
      pdfRight = top;
      pdfTop = left;
      pdfBottom = right;
    }

    const maxCropX = Math.max(0, baseW - 24);
    const maxCropY = Math.max(0, baseH - 24);
    const clampedLeft = Math.min(pdfLeft, maxCropX);
    const clampedRight = Math.min(pdfRight, Math.max(0, maxCropX - clampedLeft));
    const clampedBottom = Math.min(pdfBottom, maxCropY);
    const clampedTop = Math.min(pdfTop, Math.max(0, maxCropY - clampedBottom));

    const newX = baseX + clampedLeft;
    const newY = baseY + clampedBottom;
    const newW = Math.max(24, baseW - clampedLeft - clampedRight);
    const newH = Math.max(24, baseH - clampedTop - clampedBottom);

    page.setCropBox(newX, newY, newW, newH);
  }

  return await pdfDoc.save();
}

/**
 * Genuine pixel-based white-margin detector: renders the target page with PDF.js onto an
 * offscreen canvas and scans exact non-white content bounds (converting back to PDF points).
 * Falls back cleanly to conservative 18pt margins only in headless environments without canvas.
 */
export async function detectWhiteMargins(
  pdfBytes: Uint8Array,
  pageIndex: number = 0
): Promise<PageCropMargins> {
  const fallback: PageCropMargins = { top: 18, bottom: 18, left: 18, right: 18 };
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return fallback;
  }

  let loadingTask: any = null;
  try {
    const pdfjsLib = await import('pdfjs-dist');
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    }
    loadingTask = pdfjsLib.getDocument({ data: pdfBytes.slice(0) });
    const doc = await loadingTask.promise;
    const targetPage = Math.max(1, Math.min(doc.numPages, pageIndex + 1));
    const page = await doc.getPage(targetPage);
    const baseVp = page.getViewport({ scale: 1 });
    const renderScale = Math.min(1.0, 600 / Math.max(1, baseVp.width));
    const vp = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return fallback;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, canvas, viewport: vp }).promise;

    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;

    const WHITE_THRESHOLD = 246;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        if (
          data[idx] < WHITE_THRESHOLD ||
          data[idx + 1] < WHITE_THRESHOLD ||
          data[idx + 2] < WHITE_THRESHOLD
        ) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      return fallback;
    }

    // Leave a comfortable 10pt breathing pad around detected ink
    const padPt = 10;
    const ptPerPxX = baseVp.width / width;
    const ptPerPxY = baseVp.height / height;

    return {
      left: Math.max(0, Math.round(minX * ptPerPxX - padPt)),
      right: Math.max(0, Math.round((width - 1 - maxX) * ptPerPxX - padPt)),
      top: Math.max(0, Math.round(minY * ptPerPxY - padPt)),
      bottom: Math.max(0, Math.round((height - 1 - maxY) * ptPerPxY - padPt)),
    };
  } catch {
    return fallback;
  } finally {
    if (loadingTask) {
      try {
        await loadingTask.destroy();
      } catch {}
    }
  }
}

/**
 * Resize PDF pages to target dimensions (A3, A4, A5, Letter, Legal, Custom)
 * preserving vectors, CropBox, metadata, AND each page's inherent `/Rotate` orientation
 * without distorting content or losing landscape/portrait orientation.
 */
export async function resizePdfPages(
  pdfBytes: Uint8Array,
  options: PageResizeOptions
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();
  const pageCount = srcDoc.getPageCount();

  // Preserve core document metadata
  try {
    if (srcDoc.getTitle()) outDoc.setTitle(srcDoc.getTitle()!);
    if (srcDoc.getAuthor()) outDoc.setAuthor(srcDoc.getAuthor()!);
    if (srcDoc.getSubject()) outDoc.setSubject(srcDoc.getSubject()!);
  } catch {}

  let [targetW, targetH] =
    options.standardSize === 'Custom'
      ? [options.customWidth || 595.28, options.customHeight || 841.89]
      : STANDARD_SIZES[options.standardSize] || [595.28, 841.89];

  if (options.orientation === 'landscape' && targetW < targetH) {
    [targetW, targetH] = [targetH, targetW];
  } else if (options.orientation === 'portrait' && targetW > targetH) {
    [targetW, targetH] = [targetH, targetW];
  }

  const margin = Math.max(0, options.margin || 0);

  for (let i = 0; i < pageCount; i++) {
    const shouldResize = shouldApplyToPage(i, options.scope, options.selectedPages);

    if (!shouldResize) {
      const [copied] = await outDoc.copyPages(srcDoc, [i]);
      outDoc.addPage(copied);
      continue;
    }

    const srcPage = srcDoc.getPage(i);
    const srcRot = normalizeQuarterRotation(srcPage.getRotation().angle);
    const isQuarterTurn = srcRot === 90 || srcRot === 270;

    // Respect source CropBox if present so previously cropped margins don't reappear
    const mediaBox = srcPage.getMediaBox();
    const cropBox = srcPage.getCropBox();
    const boxX = Number.isFinite(cropBox.x) ? cropBox.x : mediaBox.x;
    const boxY = Number.isFinite(cropBox.y) ? cropBox.y : mediaBox.y;
    const origW = cropBox.width > 0 ? cropBox.width : mediaBox.width;
    const origH = cropBox.height > 0 ? cropBox.height : mediaBox.height;

    // Preserve `/Rotate` while matching raw MediaBox to requested visual `[targetW, targetH]`:
    const rawTargetW = isQuarterTurn ? targetH : targetW;
    const rawTargetH = isQuarterTurn ? targetW : targetH;
    const availW = Math.max(10, rawTargetW - margin * 2);
    const availH = Math.max(10, rawTargetH - margin * 2);

    // Guard against blank pages without /Contents (pdf-lib's embedPage throws on empty pages)
    const hasContents = Boolean(srcPage.node.Contents());
    if (!hasContents) {
      const blankOut = outDoc.addPage([rawTargetW, rawTargetH]);
      if (srcRot !== 0) blankOut.setRotation(degrees(srcRot));
      continue;
    }

    const embeddedPage = await outDoc.embedPage(srcPage, {
      left: boxX,
      bottom: boxY,
      right: boxX + origW,
      top: boxY + origH,
    });

    const outPage = outDoc.addPage([rawTargetW, rawTargetH]);
    if (srcRot !== 0) {
      outPage.setRotation(degrees(srcRot));
    }

    let scale = 1;
    if (options.scalingMode === 'fit-proportional') {
      scale = Math.min(availW / origW, availH / origH);
    } else if (options.scalingMode === 'center') {
      scale = 1;
    } else if (options.scalingMode === 'extend-page' || options.scalingMode === 'add-margins') {
      scale = Math.min(1, Math.min(availW / origW, availH / origH));
    }

    const drawW = origW * scale;
    const drawH = origH * scale;
    const drawX = margin + (availW - drawW) / 2;
    const drawY = margin + (availH - drawH) / 2;

    outPage.drawPage(embeddedPage, {
      x: drawX,
      y: drawY,
      xScale: scale,
      yScale: scale,
    });
  }

  return await outDoc.save();
}
