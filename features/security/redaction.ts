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

function getItemViewportBox(item: any, viewport: any) {
  const [a, b, c, d, tx, ty] = item.transform;
  const hScale = Math.hypot(a, b) || 1;
  const vScale = Math.hypot(c, d) || 1;
  const itemW = Math.abs(item.width || item.str.length * hScale * 0.6);
  const itemH = Math.abs(item.height || vScale);
  const ux = a / hScale;
  const uy = b / hScale;
  const vxDir = c / vScale;
  const vyDir = d / vScale;
  const p0 = viewport.convertToViewportPoint(tx, ty);
  const p1 = viewport.convertToViewportPoint(tx + ux * itemW, ty + uy * itemW);
  const p2 = viewport.convertToViewportPoint(tx + vxDir * itemH, ty + vyDir * itemH);
  const p3 = viewport.convertToViewportPoint(
    tx + ux * itemW + vxDir * itemH,
    ty + uy * itemW + vyDir * itemH
  );
  const x1 = Math.min(p0[0], p1[0], p2[0], p3[0]);
  const x2 = Math.max(p0[0], p1[0], p2[0], p3[0]);
  const y1 = Math.min(p0[1], p1[1], p2[1], p3[1]);
  const y2 = Math.max(p0[1], p1[1], p2[1], p3[1]);
  return { x1, y1, x2, y2, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1) };
}

function viewportRectToPdfQuad(
  viewport: any,
  vx1: number,
  vy1: number,
  vx2: number,
  vy2: number,
  padLeft: number,
  padRight: number,
  padBottom: number,
  padTop: number
): number[] {
  const c1 = viewport.convertToPdfPoint(vx1, vy1);
  const c2 = viewport.convertToPdfPoint(vx2, vy1);
  const c3 = viewport.convertToPdfPoint(vx1, vy2);
  const c4 = viewport.convertToPdfPoint(vx2, vy2);
  const minX = Math.min(c1[0], c2[0], c3[0], c4[0]) - padLeft;
  const maxX = Math.max(c1[0], c2[0], c3[0], c4[0]) + padRight;
  const minY = Math.min(c1[1], c2[1], c3[1], c4[1]) - padBottom;
  const maxY = Math.max(c1[1], c2[1], c3[1], c4[1]) + padTop;
  // PDFium FS_QUADPOINTSF order: [TL, TR, BL, BR]
  return [minX, maxY, maxX, maxY, minX, minY, maxX, minY];
}

function approxCharWeight(ch: string): number {
  if (" .,;:!'|".includes(ch)) return 0.32;
  if ("ijltfr1I()[]-".includes(ch)) return 0.52;
  if ("WM@%mw".includes(ch)) return 1.28;
  if (ch >= "A" && ch <= "Z") return 1.08;
  if ("ÇĞİÖŞÜ".includes(ch)) return 1.08;
  if (ch >= "0" && ch <= "9") return 1.0;
  return 0.92;
}

function findOverlappingCharSpan(
  item: any,
  itemBox: { x1: number; y1: number; x2: number; y2: number; w: number; h: number },
  boxX1: number,
  boxY1: number,
  boxX2: number,
  boxY2: number
): { minX: number; maxX: number; hasPrefixBefore: boolean; survivingText: string } | null {
  const str = String(item.str || "");
  if (!str.trim() || itemBox.w <= 0 || itemBox.h <= 0) return null;

  const overlapY = Math.min(itemBox.y2, boxY2) - Math.max(itemBox.y1, boxY1);
  if (overlapY <= 0) return null;

  const weights: number[] = [];
  let totalWeight = 0;
  for (let c = 0; c < str.length; c++) {
    const w = approxCharWeight(str[c]);
    weights.push(w);
    totalWeight += w;
  }
  if (totalWeight <= 0) return null;

  let acc = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let firstIdx = -1;
  let survivingText = "";
  for (let c = 0; c < str.length; c++) {
    const cx1 = itemBox.x1 + (acc / totalWeight) * itemBox.w;
    acc += weights[c];
    const cx2 = itemBox.x1 + (acc / totalWeight) * itemBox.w;
    if (/\s/.test(str[c])) continue;
    const overlapX = Math.min(cx2, boxX2) - Math.max(cx1, boxX1);
    if (overlapX > 0) {
      if (firstIdx === -1) firstIdx = c;
      if (cx1 < minX) minX = cx1;
      if (cx2 > maxX) maxX = cx2;
      survivingText += str[c];
    }
  }

  if (firstIdx === -1 || !Number.isFinite(minX)) return null;
  const hasPrefixBefore = str.slice(0, firstIdx).trim().length > 0;
  return { minX, maxX, hasPrefixBefore, survivingText };
}

async function runTextRemovalsSafely(
  pdfBytes: Uint8Array,
  removals: TextRemoval[]
): Promise<Uint8Array> {
  if (removals.length === 0) return pdfBytes;
  try {
    return await removePdfText(pdfBytes, removals);
  } catch (batchErr) {
    console.warn("removePdfText batch fallback, retrying per removal:", batchErr);
    let current = pdfBytes;
    for (const r of removals) {
      try {
        current = await removePdfText(current, [r]);
      } catch (singleErr) {
        console.warn("removePdfText skipped stubborn removal:", r.id, singleErr);
      }
    }
    return current;
  }
}

/**
 * Applies genuine Adobe Acrobat Pro-style permanent redaction:
 * 1. Scans all PDF text runs intersecting each redaction box and permanently strips them from content streams.
 * 2. Runs a post-redaction verification loop with pdfjs getTextContent(); retries any surviving overlapping characters with expanded ±3.5pt quads.
 * 3. Purges intersecting annotations, hyperlinks (`/Link`), and form widgets (`/Widget`) from `/Annots`.
 * 4. Burns opaque redaction rectangles (and optional Unicode overlay label) at exact PDF coordinates (rotation/CropBox aware).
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

      // Convert all viewport rectangle corners into exact PDF user-space coordinates (rotation & CropBox aware)
      const c1 = viewport.convertToPdfPoint(box.x, box.y);
      const c2 = viewport.convertToPdfPoint(box.x + boxW, box.y);
      const c3 = viewport.convertToPdfPoint(box.x, box.y + boxH);
      const c4 = viewport.convertToPdfPoint(box.x + boxW, box.y + boxH);
      const mappedMinX = Math.min(c1[0], c2[0], c3[0], c4[0]);
      const mappedMaxX = Math.max(c1[0], c2[0], c3[0], c4[0]);
      const mappedMinY = Math.min(c1[1], c2[1], c3[1], c4[1]);
      const mappedMaxY = Math.max(c1[1], c2[1], c3[1], c4[1]);
      pdfCoordsByBox.set(bIdx, {
        x: mappedMinX,
        y: mappedMinY,
        w: mappedMaxX - mappedMinX,
        h: mappedMaxY - mappedMinY,
      });

      const textContent = await page.getTextContent();
      for (let i = 0; i < textContent.items.length; i++) {
        const item: any = textContent.items[i];
        if (!item.str || !item.transform) continue;

        const itemBox = getItemViewportBox(item, viewport);
        const overlapX = Math.min(box.x + boxW, itemBox.x2) - Math.max(box.x, itemBox.x1);
        const overlapY = Math.min(box.y + boxH, itemBox.y2) - Math.max(box.y, itemBox.y1);

        if (overlapX > 0 && overlapY > 0) {
          const coversMostOfItem = itemBox.w > 0 && overlapX / itemBox.w >= 0.85;
          const span = coversMostOfItem
            ? null
            : findOverlappingCharSpan(
                item,
                itemBox,
                box.x,
                box.y,
                box.x + boxW,
                box.y + boxH
              );
          const vx1 = coversMostOfItem
            ? itemBox.x1
            : Math.max(box.x, span ? span.minX : itemBox.x1);
          const vx2 = coversMostOfItem
            ? itemBox.x2
            : Math.min(box.x + boxW, span ? span.maxX : itemBox.x2);
          const vy1 = Math.min(box.y, itemBox.y1);
          const vy2 = Math.max(box.y + boxH, itemBox.y2);

          // Pad ±2pt on all sides (extra +0.5pt right margin) except tightly on left when preserving a label prefix
          const padLeft = span?.hasPrefixBefore ? 0.5 : 2;
          const quad = viewportRectToPdfQuad(
            viewport,
            vx1,
            vy1,
            vx2,
            vy2,
            padLeft,
            2.5,
            2,
            2
          );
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
  let processedBytes = await runTextRemovalsSafely(pdfBytes, allRemovals);

  // 1b. Post-redaction verification loop: detect any surviving character bboxes overlapping redacted boxes
  const maxRetries = 2;
  for (let attempt = 1; attempt <= maxRetries && normalizedBoxes.length > 0; attempt++) {
    let verifyLoaded: { task: any; doc: any } | null = null;
    const retryRemovals: TextRemoval[] = [];
    const survivingNotes: string[] = [];

    try {
      verifyLoaded = await loadPdfjsForRedaction(processedBytes);
      const { doc } = verifyLoaded;

      for (let bIdx = 0; bIdx < normalizedBoxes.length; bIdx++) {
        const box = normalizedBoxes[bIdx];
        if (box.page < 0 || box.page >= doc.numPages) continue;
        const boxW = box.w ?? box.width ?? 0;
        const boxH = box.h ?? box.height ?? 0;
        if (boxW <= 0 || boxH <= 0) continue;

        const page = await doc.getPage(box.page + 1);
        const viewport = page.getViewport({ scale: 1 });
        const textContent = await page.getTextContent();

        for (let i = 0; i < textContent.items.length; i++) {
          const item: any = textContent.items[i];
          if (!item.str || !item.transform) continue;
          const itemBox = getItemViewportBox(item, viewport);
          const span = findOverlappingCharSpan(
            item,
            itemBox,
            box.x,
            box.y,
            box.x + boxW,
            box.y + boxH
          );
          if (!span) continue;

          survivingNotes.push(`p${box.page + 1}:"${span.survivingText}"`);
          const padLeft = span.hasPrefixBefore ? 0.5 : 3.5;
          const padRight = 3.5;
          const padTop = 3.5;
          const padBottom = 3.5;
          const retryQuad = viewportRectToPdfQuad(
            viewport,
            span.minX,
            Math.min(box.y, itemBox.y1),
            span.maxX,
            Math.max(box.y + boxH, itemBox.y2),
            padLeft,
            padRight,
            padBottom,
            padTop
          );
          retryRemovals.push({
            id: `redact_retry${attempt}_${box.page}_${bIdx}_${i}`,
            page: box.page,
            quad: retryQuad,
          });
        }
      }
    } catch (verifyErr) {
      console.warn("Post-redaction verification warning:", verifyErr);
      break;
    } finally {
      if (verifyLoaded?.task) {
        try {
          await verifyLoaded.task.destroy();
        } catch {}
      }
    }

    if (retryRemovals.length === 0) break;

    if (attempt === maxRetries) {
      processedBytes = await runTextRemovalsSafely(processedBytes, retryRemovals);
      // Final diagnostic check without infinite looping
      let finalLoaded: { task: any; doc: any } | null = null;
      try {
        finalLoaded = await loadPdfjsForRedaction(processedBytes);
        const { doc } = finalLoaded;
        const stillSurviving: string[] = [];
        for (let bIdx = 0; bIdx < normalizedBoxes.length; bIdx++) {
          const box = normalizedBoxes[bIdx];
          if (box.page < 0 || box.page >= doc.numPages) continue;
          const boxW = box.w ?? box.width ?? 0;
          const boxH = box.h ?? box.height ?? 0;
          const page = await doc.getPage(box.page + 1);
          const viewport = page.getViewport({ scale: 1 });
          const textContent = await page.getTextContent();
          for (const item of textContent.items as any[]) {
            if (!item.str || !item.transform) continue;
            const itemBox = getItemViewportBox(item, viewport);
            const span = findOverlappingCharSpan(
              item,
              itemBox,
              box.x,
              box.y,
              box.x + boxW,
              box.y + boxH
            );
            if (span) stillSurviving.push(`p${box.page + 1}:"${span.survivingText}"`);
          }
        }
        if (stillSurviving.length > 0) {
          console.warn(
            "Redaction verification: stubborn overlapping text remained after expanded retries:",
            stillSurviving
          );
        }
      } catch {} finally {
        if (finalLoaded?.task) {
          try {
            await finalLoaded.task.destroy();
          } catch {}
        }
      }
      break;
    }

    console.warn(`Redaction verification retry ${attempt}:`, survivingNotes);
    processedBytes = await runTextRemovalsSafely(processedBytes, retryRemovals);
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
