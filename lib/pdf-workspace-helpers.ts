import type { Mark } from "./documents";
import type { EditableText } from "./pdf-text";

export interface SnapGuide {
  axis: "x" | "y";
  pos: number;
  start: number;
  end: number;
  kind: "center" | "align";
}

export interface SnapResult {
  x: number;
  y: number;
  guides: SnapGuide[];
}

/**
 * Sample the actual local background color around a text bounding box directly from
 * the rendered PDF canvas, taking the median of perimeter pixels (and filtering out
 * dark ink/border outliers) so inline editing and OCR patches blend invisibly onto
 * colored table cells, headers, certificates, and tinted paper.
 */
export function sampleCanvasBackgroundColor(
  canvasEl: HTMLCanvasElement | null,
  box: { x: number; y: number; w: number; h: number },
  dimensions: { width: number; height: number; baseWidth: number; baseHeight: number },
  rotation = 0,
  fallback = "#ffffff"
): string {
  if (!canvasEl || !canvasEl.width || !canvasEl.height) return fallback;
  const baseW = dimensions.baseWidth || dimensions.width || 1;
  const baseH = dimensions.baseHeight || dimensions.height || 1;
  const viewW = dimensions.width || baseW;
  const viewH = dimensions.height || baseH;

  try {
    const ctx = canvasEl.getContext("2d", { willReadFrequently: true });
    if (!ctx) return fallback;

    const rot = ((rotation % 360) + 360) % 360;
    const toViewPoint = (bx: number, by: number) => {
      if (rot === 90) return { vx: baseH - by, vy: bx };
      if (rot === 180) return { vx: baseW - bx, vy: baseH - by };
      if (rot === 270) return { vx: by, vy: baseW - bx };
      return { vx: bx, vy: by };
    };

    const corners = [
      toViewPoint(box.x, box.y),
      toViewPoint(box.x + box.w, box.y),
      toViewPoint(box.x + box.w, box.y + box.h),
      toViewPoint(box.x, box.y + box.h)
    ];

    const scaleX = canvasEl.width / viewW;
    const scaleY = canvasEl.height / viewH;

    const minPx = Math.max(0, Math.floor(Math.min(...corners.map(c => c.vx)) * scaleX));
    const maxPx = Math.min(canvasEl.width - 1, Math.ceil(Math.max(...corners.map(c => c.vx)) * scaleX));
    const minPy = Math.max(0, Math.floor(Math.min(...corners.map(c => c.vy)) * scaleY));
    const maxPy = Math.min(canvasEl.height - 1, Math.ceil(Math.max(...corners.map(c => c.vy)) * scaleY));

    const pad = Math.max(2, Math.round(2.5 * Math.min(scaleX, scaleY)));
    const rx0 = Math.max(0, minPx - pad);
    const ry0 = Math.max(0, minPy - pad);
    const rx1 = Math.min(canvasEl.width - 1, maxPx + pad);
    const ry1 = Math.min(canvasEl.height - 1, maxPy + pad);
    const rw = rx1 - rx0 + 1;
    const rh = ry1 - ry0 + 1;
    if (rw < 2 || rh < 2 || rw > 4096 || rh > 4096) return fallback;

    const img = ctx.getImageData(rx0, ry0, rw, rh).data;
    const pixels: Array<{ r: number; g: number; b: number; lum: number }> = [];

    const pushPixel = (lx: number, ly: number) => {
      if (lx < 0 || ly < 0 || lx >= rw || ly >= rh) return;
      const idx = (ly * rw + lx) * 4;
      const a = img[idx + 3];
      if (a < 200) return;
      const r = img[idx];
      const g = img[idx + 1];
      const b = img[idx + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      pixels.push({ r, g, b, lum });
    };

    const stepX = Math.max(1, Math.floor(rw / 24));
    const stepY = Math.max(1, Math.floor(rh / 12));

    // Sample top & bottom perimeter edges (just outside the glyphs)
    for (let x = 0; x < rw; x += stepX) {
      pushPixel(x, 0);
      pushPixel(x, 1);
      pushPixel(x, rh - 1);
      pushPixel(x, rh - 2);
    }
    // Sample left & right perimeter edges
    for (let y = 0; y < rh; y += stepY) {
      pushPixel(0, y);
      pushPixel(rw - 1, y);
    }

    if (pixels.length < 4) return fallback;

    // Sort by luminance and pick the upper-middle quantile (70th percentile)
    // to reject dark glyph ascenders/descenders or thin dark table borders while
    // accurately preserving tinted/colored/dark-banner backgrounds.
    pixels.sort((a, b) => a.lum - b.lum);
    // Count how many pixels cluster near the dominant brightness
    const qLow = pixels[Math.floor(pixels.length * 0.25)].lum;
    const qHigh = pixels[Math.floor(pixels.length * 0.75)].lum;
    // If most perimeter pixels are uniform (e.g. dark banner or solid tint), use pure median;
    // if high contrast (dark text/lines bleeding into light paper), bias toward the brighter cluster.
    const pickIdx = (qHigh - qLow > 45)
      ? Math.floor(pixels.length * 0.72)
      : Math.floor(pixels.length * 0.5);
    const chosen = pixels[Math.min(pixels.length - 1, pickIdx)];

    const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    return `#${toHex(chosen.r)}${toHex(chosen.g)}${toHex(chosen.b)}`;
  } catch {
    return fallback;
  }
}

/**
 * Compute Figma/Acrobat-style magnetic alignment snap guides while dragging an item.
 */
export function computeSnapPosition(params: {
  targetX: number;
  targetY: number;
  targetW: number;
  targetH: number;
  pageWidth: number;
  pageHeight: number;
  otherMarks: Mark[];
  otherTexts: EditableText[];
  ignoreMarkId?: string;
  ignoreSourceId?: string;
  threshold?: number;
  disabled?: boolean;
}): SnapResult {
  const {
    targetX,
    targetY,
    targetW,
    targetH,
    pageWidth,
    pageHeight,
    otherMarks,
    otherTexts,
    ignoreMarkId,
    ignoreSourceId,
    threshold = 4.5,
    disabled = false
  } = params;

  const clampedX = Math.max(0, Math.min(Math.max(0, pageWidth - 8), targetX));
  const clampedY = Math.max(0, Math.min(Math.max(0, pageHeight - 8), targetY));

  if (disabled) {
    return { x: clampedX, y: clampedY, guides: [] };
  }

  interface Candidate {
    pos: number;
    minSpan: number;
    maxSpan: number;
    kind: "center" | "align";
  }

  const xCandidates: Candidate[] = [
    { pos: pageWidth / 2, minSpan: 0, maxSpan: pageHeight, kind: "center" }
  ];
  const yCandidates: Candidate[] = [
    { pos: pageHeight / 2, minSpan: 0, maxSpan: pageWidth, kind: "center" }
  ];

  for (const t of otherTexts) {
    if (ignoreSourceId && t.id === ignoreSourceId) continue;
    const tw = Math.max(8, t.w || 40);
    const th = Math.max(8, t.h || t.size * 1.25);
    xCandidates.push(
      { pos: t.x, minSpan: t.y, maxSpan: t.y + th, kind: "align" },
      { pos: t.x + tw, minSpan: t.y, maxSpan: t.y + th, kind: "align" }
    );
    yCandidates.push(
      { pos: t.y, minSpan: t.x, maxSpan: t.x + tw, kind: "align" },
      { pos: t.y + th, minSpan: t.x, maxSpan: t.x + tw, kind: "align" }
    );
  }

  for (const m of otherMarks) {
    if (ignoreMarkId && m.id === ignoreMarkId) continue;
    if (m.sourceId?.startsWith("cover-") || m.kind === "draw") continue;
    const mw = Math.max(12, m.w || 60);
    const mh = Math.max(12, m.h || m.size * 1.25);
    xCandidates.push(
      { pos: m.x, minSpan: m.y, maxSpan: m.y + mh, kind: "align" },
      { pos: m.x + mw / 2, minSpan: m.y, maxSpan: m.y + mh, kind: "align" },
      { pos: m.x + mw, minSpan: m.y, maxSpan: m.y + mh, kind: "align" }
    );
    yCandidates.push(
      { pos: m.y, minSpan: m.x, maxSpan: m.x + mw, kind: "align" },
      { pos: m.y + mh / 2, minSpan: m.x, maxSpan: m.x + mw, kind: "align" },
      { pos: m.y + mh, minSpan: m.x, maxSpan: m.x + mw, kind: "align" }
    );
  }

  let bestX = clampedX;
  let bestXDist = threshold + 0.01;
  let bestXGuide: SnapGuide | null = null;

  const targetXEdges = [
    { val: clampedX, offset: 0 },
    { val: clampedX + targetW / 2, offset: targetW / 2 },
    { val: clampedX + targetW, offset: targetW }
  ];

  for (const edge of targetXEdges) {
    for (const cand of xCandidates) {
      const dist = Math.abs(edge.val - cand.pos);
      if (dist < bestXDist) {
        bestXDist = dist;
        bestX = cand.pos - edge.offset;
        bestXGuide = {
          axis: "x",
          pos: cand.pos,
          start: cand.kind === "center" ? 0 : Math.min(clampedY, cand.minSpan) - 10,
          end: cand.kind === "center" ? pageHeight : Math.max(clampedY + targetH, cand.maxSpan) + 10,
          kind: cand.kind
        };
      }
    }
  }

  let bestY = clampedY;
  let bestYDist = threshold + 0.01;
  let bestYGuide: SnapGuide | null = null;

  const targetYEdges = [
    { val: clampedY, offset: 0 },
    { val: clampedY + targetH / 2, offset: targetH / 2 },
    { val: clampedY + targetH, offset: targetH }
  ];

  for (const edge of targetYEdges) {
    for (const cand of yCandidates) {
      const dist = Math.abs(edge.val - cand.pos);
      if (dist < bestYDist) {
        bestYDist = dist;
        bestY = cand.pos - edge.offset;
        bestYGuide = {
          axis: "y",
          pos: cand.pos,
          start: cand.kind === "center" ? 0 : Math.min(bestX, cand.minSpan) - 10,
          end: cand.kind === "center" ? pageWidth : Math.max(bestX + targetW, cand.maxSpan) + 10,
          kind: cand.kind
        };
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (bestXGuide) guides.push(bestXGuide);
  if (bestYGuide) guides.push(bestYGuide);

  return {
    x: Math.round(bestX * 10) / 10,
    y: Math.round(bestY * 10) / 10,
    guides
  };
}
