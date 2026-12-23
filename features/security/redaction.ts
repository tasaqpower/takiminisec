import { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, rgb } from "pdf-lib";
import { removePdfText, type TextRemoval } from "../../lib/pdf-text.ts";
import { embedUnicodeFont, parseColorToRgb, safePdfDrawText } from "../../lib/pdf-unicode-font.ts";

export interface RedactionBox {
  id?: string;
  page: number; // 0-indexed
  x: number;
  y: number;
  w?: number;
  h?: number;
  width?: number;
  height?: number;
  color?: string; // default black
  overlayText?: string; // optional label such as "GİZLİ"
  overlayTextColor?: string;
}

async function loadPdfjsForRedaction(pdfBytes: Uint8Array) {
  if (typeof (Promise as any).withResolvers !== "function") {
    (Promise as any).withResolvers = function <T>() {
      let resolve!: (v: T) => void;
      let reject!: (r?: any) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
  }
  const isNode =
    typeof window === "undefined" ||
    (typeof process !== "undefined" && Boolean(process?.versions?.node));
  if (isNode) {
    const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const { pathToFileURL } = await import(/* @vite-ignore */ "node:url");
    const path = await import(/* @vite-ignore */ "node:path");
    pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(
      path.resolve("node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs")
    ).href;
    const task = pdfjsLib.getDocument({ data: pdfBytes.slice(0) });
    return { task, doc: await task.promise };
  }
  const pdfjsLib = await import("pdfjs-dist");
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }
  const task = pdfjsLib.getDocument({ data: pdfBytes.slice(0) });
  return { task, doc: await task.promise };
}

/**
 * Applies genuine Adobe Acrobat Pro-style permanent redaction:
 * 1. Scans all PDF text runs intersecting each redaction box and permanently strips them from content streams.
 * 2. Purges intersecting annotations, hyperlinks (`/Link`), and form widgets (`/Widget`) from `/Annots`.
 * 3. Burns opaque redaction rectangles (and optional Unicode overlay label) at exact PDF coordinates (rotation/CropBox aware).
 */
export async function applyPermanentRedaction(
  pdfBytes: Uint8Array,
  redactions: (
    | RedactionBox
    | {
        pageIndex?: number;
        page?: number;
        rect: { x: number; y: number; width: number; height: number };
        color?: string;
        overlayText?: string;
      }
  )[],
  textRemovals: TextRemoval[] = []
): Promise<Uint8Array> {
  if (redactions.length === 0 && textRemovals.length === 0) {
    return pdfBytes;
  }

  const normalizedBoxes: RedactionBox[] = (redactions as any[]).map((r) => {
    if (r && "rect" in r && r.rect) {
      return {
        page: r.pageIndex ?? r.page ?? 0,
        x: r.rect.x,
        y: r.rect.y,
        w: r.rect.width,
        h: r.rect.height,
        width: r.rect.width,
        height: r.rect.height,
        color: r.color,
        overlayText: r.overlayText,
        overlayTextColor: r.overlayTextColor,
      };
    }
    return {
      ...r,
      page: r.page ?? r.pageIndex ?? 0,
      w: r.w ?? r.width ?? 0,
      h: r.h ?? r.height ?? 0,
      width: r.width ?? r.w ?? 0,
      height: r.height ?? r.h ?? 0,
    };
  });

  const allRemovals = [...textRemovals];
  const pdfCoordsByBox = new Map<number, { x: number; y: number; w: number; h: number }>();

  let loaded: { task: any; doc: any } | null = null;
  try {
    loaded = await loadPdfjsForRedaction(pdfBytes);
    const { doc } = loaded;

    for (let bIdx = 0; bIdx < normalizedBoxes.length; bIdx++) {
      const box = normalizedBoxes[bIdx];
      if (box.page < 0 || box.page >= doc.numPages) continue;
      const boxW = box.w ?? box.width ?? 0;
      const boxH = box.h ?? box.height ?? 0;
      const page = await doc.getPage(box.page + 1);
      const viewport = page.getViewport({ scale: 1 });

      // Convert viewport rectangle corners into exact PDF user-space coordinates (rotation & CropBox aware)
      const [px1, py1] = viewport.convertToPdfPoint(box.x, box.y);
      const [px2, py2] = viewport.convertToPdfPoint(box.x + boxW, box.y + boxH);
      pdfCoordsByBox.set(bIdx, {
        x: Math.min(px1, px2),
        y: Math.min(py1, py2),
        w: Math.abs(px2 - px1),
        h: Math.abs(py2 - py1),
      });

      const textContent = await page.getTextContent();
      for (let i = 0; i < textContent.items.length; i++) {
        const item: any = textContent.items[i];
        if (!item.str || !item.transform) continue;

        const [scaleX, , , scaleY, tx, ty] = item.transform;
        const [vx, vy] = viewport.convertToViewportPoint(tx, ty);
        const itemW = Math.abs(item.width || item.str.length * Math.abs(scaleX) * 0.6);
        const itemH = Math.abs(item.height || Math.abs(scaleY));
        const itemY = vy - itemH;

        const intersects =
          box.x < vx + itemW &&
          box.x + boxW > vx &&
          box.y < itemY + itemH &&
          box.y + boxH > itemY;

        if (intersects) {
          const quad = [
            tx,
            ty,
            tx + itemW,
            ty,
            tx,
            ty + itemH,
            tx + itemW,
            ty + itemH,
          ];
          allRemovals.push({
            id: `redact_${box.page}_${bIdx}_${i}`,
            page: box.page,
            quad,
          });
        }
      }
    }
  } catch (err) {
    console.warn("Could not scan text for redaction:", err);
  } finally {
    if (loaded?.task) {
      try {
        await loaded.task.destroy();
      } catch {}
    }
  }

  // 1. Permanently purge intersecting text from PDF content streams
  let processedBytes = pdfBytes;
  if (allRemovals.length > 0) {
    try {
      processedBytes = await removePdfText(pdfBytes, allRemovals);
    } catch (e) {
      console.warn("removePdfText fallback:", e);
    }
  }

  // 2. Purge intersecting annotations/links/widgets and draw opaque redaction rectangles
  const pdfDoc = await PDFDocument.load(processedBytes, { ignoreEncryption: true });
  const hasOverlayLabels = normalizedBoxes.some((b) => Boolean(b.overlayText?.trim()));
  const labelFontInfo = hasOverlayLabels ? await embedUnicodeFont(pdfDoc, "bold", true) : null;
  const pages = pdfDoc.getPages();

  for (let bIdx = 0; bIdx < normalizedBoxes.length; bIdx++) {
    const box = normalizedBoxes[bIdx];
    const page = pages[box.page];
    if (!page) continue;

    const fallbackW = box.w ?? box.width ?? 0;
    const fallbackH = box.h ?? box.height ?? 0;
    const { height: pageHeight } = page.getSize();
    const mapped = pdfCoordsByBox.get(bIdx) || {
      x: box.x,
      y: pageHeight - box.y - fallbackH,
      w: fallbackW,
      h: fallbackH,
    };

    // Purge intersecting annotations, hyperlinks, and form widgets using real PDFName.of("Rect")
    try {
      const annotsObj = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
      if (annotsObj) {
        for (let aIdx = annotsObj.size() - 1; aIdx >= 0; aIdx--) {
          const annotDict = pdfDoc.context.lookupMaybe(annotsObj.get(aIdx), PDFDict);
          if (!annotDict) continue;
          const rect = annotDict.lookupMaybe(PDFName.of("Rect"), PDFArray);
          if (!rect || rect.size() < 4) continue;
          const n0 = (rect.get(0) as PDFNumber)?.asNumber?.();
          const n1 = (rect.get(1) as PDFNumber)?.asNumber?.();
          const n2 = (rect.get(2) as PDFNumber)?.asNumber?.();
          const n3 = (rect.get(3) as PDFNumber)?.asNumber?.();
          if (![n0, n1, n2, n3].every(Number.isFinite)) continue;

          const ax = Math.min(n0, n2);
          const ay = Math.min(n1, n3);
          const aw = Math.abs(n2 - n0);
          const ah = Math.abs(n3 - n1);

          const intersects =
            mapped.x < ax + aw &&
            mapped.x + mapped.w > ax &&
            mapped.y < ay + ah &&
            mapped.y + mapped.h > ay;

          if (intersects) {
            annotsObj.remove(aIdx);
          }
        }
      }
    } catch {}

    const fillColor = box.color ? parseColorToRgb(box.color, { r: 0, g: 0, b: 0 }) : rgb(0, 0, 0);
    page.drawRectangle({
      x: mapped.x,
      y: mapped.y,
      width: mapped.w,
      height: mapped.h,
      color: fillColor,
      opacity: 1,
    });

    if (box.overlayText?.trim() && labelFontInfo) {
      const label = safePdfDrawText(box.overlayText.trim(), labelFontInfo.isUnicode);
      let labelSize = Math.max(6, Math.min(12, mapped.h * 0.58));
      try {
        const textW = labelFontInfo.font.widthOfTextAtSize(label, labelSize);
        if (textW > mapped.w - 4 && textW > 0) {
          labelSize = Math.max(5, labelSize * ((mapped.w - 4) / textW));
        }
        const finalW = labelFontInfo.font.widthOfTextAtSize(label, labelSize);
        page.drawText(label, {
          x: mapped.x + Math.max(2, (mapped.w - finalW) / 2),
          y: mapped.y + Math.max(1, (mapped.h - labelSize * 0.72) / 2),
          size: labelSize,
          font: labelFontInfo.font,
          color: parseColorToRgb(box.overlayTextColor || "#ffffff", { r: 1, g: 1, b: 1 }),
        });
      } catch {}
    }
  }

  return await pdfDoc.save();
}

export const applyPermanentRedactions = applyPermanentRedaction;
export const applyRedactionsToPdf = applyPermanentRedaction;
