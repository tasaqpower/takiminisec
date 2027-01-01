import type { Mark } from "./documents";
import type { PdfImageItem } from "@/features/image-editor/imageTypes";

export type LayerItemType = "mark" | "image";

export type UnifiedLayerItem =
  | {
      itemType: "mark";
      id: string;
      zIndex: number;
      order: number;
      mark: Mark;
    }
  | {
      itemType: "image";
      id: string;
      zIndex: number;
      order: number;
      image: PdfImageItem;
    };

export type RenderSlice =
  | {
      type: "svg";
      key: string;
      marks: Mark[];
      blendMode?: "multiply";
    }
  | {
      type: "image";
      key: string;
      image: PdfImageItem;
    };

export type LayerReorderAction = "forward" | "backward" | "front" | "back";

/**
 * Fallback layer ordering for legacy items that don't yet carry an explicit `zIndex`.
 */
export function defaultMarkZIndex(m: Mark): number {
  if (m.sourceId?.startsWith("cover-") || m.id.startsWith("cover-")) return -1000;
  switch (m.kind) {
    case "whiteout":
      return 10;
    case "highlight":
      return 20;
    case "shape":
      return 30;
    case "draw":
      return 40;
    case "text":
      return 60;
    case "signature":
    case "stamp":
      return 70;
    default:
      return 50;
  }
}

export function defaultImageZIndex(): number {
  return 50;
}

export function effectiveMarkZIndex(m: Mark): number {
  return typeof m.zIndex === "number" && Number.isFinite(m.zIndex)
    ? m.zIndex
    : defaultMarkZIndex(m);
}

export function effectiveImageZIndex(img: PdfImageItem): number {
  return typeof img.zIndex === "number" && Number.isFinite(img.zIndex)
    ? img.zIndex
    : defaultImageZIndex();
}

/**
 * Returns a monotonically higher zIndex strictly above every existing mark and image
 * on the target page (or whole document when `page` is omitted).
 */
export function getNextZIndex(
  marks: Mark[],
  images: PdfImageItem[],
  page?: number
): number {
  let maxZ = 90;
  for (const m of marks) {
    if (page !== undefined && m.page !== page) continue;
    if (m.sourceId?.startsWith("cover-") || m.id.startsWith("cover-")) continue;
    const z = effectiveMarkZIndex(m);
    if (z > maxZ) maxZ = z;
  }
  for (const img of images) {
    if (img.deleted) continue;
    if (page !== undefined && img.page !== page) continue;
    const z = effectiveImageZIndex(img);
    if (z > maxZ) maxZ = z;
  }
  return Math.floor(maxZ) + 10;
}

/**
 * Merges marks and images into a single deterministic bottom-to-top stacking list.
 * Shared identically by the interactive canvas renderer AND `exportPdf()`.
 */
export function sortUnifiedLayers(
  marks: Mark[],
  images: PdfImageItem[]
): UnifiedLayerItem[] {
  const items: UnifiedLayerItem[] = [];
  marks.forEach((mark, idx) => {
    items.push({
      itemType: "mark",
      id: mark.id,
      zIndex: effectiveMarkZIndex(mark),
      order: idx,
      mark
    });
  });
  images.forEach((image, idx) => {
    items.push({
      itemType: "image",
      id: image.id,
      zIndex: effectiveImageZIndex(image),
      order: marks.length + idx,
      image
    });
  });
  items.sort((a, b) => {
    if (a.zIndex !== b.zIndex) return a.zIndex - b.zIndex;
    return a.order - b.order;
  });
  return items;
}

function isMultiplyHighlightMark(m: Mark): boolean {
  if (m.kind !== "highlight" || m.image) return false;
  if (m.sourceId?.startsWith("cover-") || m.id.startsWith("cover-")) return false;
  return true;
}

/**
 * Groups contiguous mark runs into SVG slices interleaved with individual image slices
 * and dedicated multiply-blend highlight slices so DOM z-index and blend modes match
 * `exportPdf()` 1:1 without stacking-context traps.
 */
export function groupRenderSlices(sortedLayers: UnifiedLayerItem[]): RenderSlice[] {
  const slices: RenderSlice[] = [];
  let currentMarks: Mark[] = [];
  let currentIsMultiply = false;

  const flushMarks = () => {
    if (currentMarks.length > 0) {
      slices.push({
        type: "svg",
        key: `${currentIsMultiply ? "svg-mul" : "svg"}-${slices.length}-${currentMarks[0].id}`,
        marks: currentMarks,
        ...(currentIsMultiply ? { blendMode: "multiply" as const } : {})
      });
      currentMarks = [];
      currentIsMultiply = false;
    }
  };

  for (const item of sortedLayers) {
    if (item.itemType === "mark") {
      if (item.mark.hidden) continue;
      const isMul = isMultiplyHighlightMark(item.mark);
      if (isMul) {
        // Keep each multiply highlight in its own slice so overlapping highlights blend
        // independently against everything below them, matching PDF BlendMode.Multiply 1:1.
        flushMarks();
        slices.push({
          type: "svg",
          key: `svg-mul-${slices.length}-${item.mark.id}`,
          marks: [item.mark],
          blendMode: "multiply"
        });
        continue;
      }
      if (currentMarks.length > 0 && currentIsMultiply) {
        flushMarks();
      }
      currentIsMultiply = false;
      currentMarks.push(item.mark);
    } else {
      if (item.image.deleted || item.image.hidden) continue;
      flushMarks();
      slices.push({
        type: "image",
        key: `img-${item.image.id}`,
        image: item.image
      });
    }
  }
  flushMarks();
  return slices;
}

/**
 * Reorders one mark or image on a page (forward / backward / front / back),
 * normalizing integer zIndex values on that page so every step is clean and reversible.
 */
export function reorderUnifiedLayer(params: {
  marks: Mark[];
  images: PdfImageItem[];
  page: number;
  targetId: string;
  targetType: LayerItemType;
  action: LayerReorderAction;
}): { marks: Mark[]; images: PdfImageItem[]; changed: boolean } {
  const { marks, images, page, targetId, targetType, action } = params;

  const pageMarks = marks.filter(
    (m) => m.page === page && !m.sourceId?.startsWith("cover-") && !m.id.startsWith("cover-")
  );
  const pageImages = images.filter(
    (img) => img.page === page && !img.deleted && (!img.isOriginal || img.isModified || img.id === targetId)
  );

  const sorted = sortUnifiedLayers(pageMarks, pageImages);
  const idx = sorted.findIndex((i) => i.id === targetId && i.itemType === targetType);
  if (idx === -1) {
    return { marks, images, changed: false };
  }

  let nextIdx = idx;
  if (action === "forward") nextIdx = Math.min(sorted.length - 1, idx + 1);
  else if (action === "backward") nextIdx = Math.max(0, idx - 1);
  else if (action === "front") nextIdx = sorted.length - 1;
  else if (action === "back") nextIdx = 0;

  if (nextIdx === idx) {
    return { marks, images, changed: false };
  }

  const reordered = [...sorted];
  const [moved] = reordered.splice(idx, 1);
  reordered.splice(nextIdx, 0, moved);

  const markZMap = new Map<string, number>();
  const imageZMap = new Map<string, number>();
  reordered.forEach((item, pos) => {
    const z = (pos + 1) * 10;
    if (item.itemType === "mark") markZMap.set(item.id, z);
    else imageZMap.set(item.id, z);
  });

  const nextMarks = marks.map((m) =>
    markZMap.has(m.id) ? { ...m, zIndex: markZMap.get(m.id)! } : m
  );
  const nextImages = images.map((img) =>
    imageZMap.has(img.id) ? { ...img, zIndex: imageZMap.get(img.id)!, isModified: true } : img
  );

  return { marks: nextMarks, images: nextImages, changed: true };
}

/**
 * Computes tight bounding box for a freehand drawing (`kind === "draw"`).
 */
export function getDrawBounds(m: Mark): { x: number; y: number; w: number; h: number } {
  const pts = m.points || [];
  if (!pts.length) {
    return { x: m.x, y: m.y, w: Math.max(12, m.w || 20), h: Math.max(12, m.h || 20) };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = Math.max(4, (m.size || 2) / 2 + 2);
  return {
    x: minX - pad,
    y: minY - pad,
    w: Math.max(12, maxX - minX + pad * 2),
    h: Math.max(12, maxY - minY + pad * 2)
  };
}

/**
 * Computes tight bounding box for line/arrow shapes using directed endpoints `(x,y)->(x2,y2)`.
 */
export function getLineShapeBounds(m: Mark): { x: number; y: number; w: number; h: number } {
  const x1 = m.x;
  const y1 = m.y;
  const x2 = m.x2 ?? (m.x + m.w);
  const y2 = m.y2 ?? (m.y + m.h);
  const pad = Math.max(4, (m.strokeWidth ?? m.size ?? 2) + 2);
  return {
    x: Math.min(x1, x2) - pad,
    y: Math.min(y1, y2) - pad,
    w: Math.max(12, Math.abs(x2 - x1) + pad * 2),
    h: Math.max(12, Math.abs(y2 - y1) + pad * 2)
  };
}

export function getLayerDisplayName(item: UnifiedLayerItem): string {
  if (item.itemType === "image") {
    return item.image.name?.trim() || "Görsel";
  }
  const m = item.mark;
  if (m.name?.trim()) return m.name.trim();
  switch (m.kind) {
    case "text": {
      const snippet = (m.text || "").replace(/\s+/g, " ").trim();
      return snippet ? `Metin: ${snippet.slice(0, 22)}${snippet.length > 22 ? "…" : ""}` : "Metin";
    }
    case "whiteout":
      return "Kapatıcı / Beyazlat";
    case "highlight":
      return "Vurgu";
    case "draw":
      return "Serbest Çizim";
    case "shape":
      if (m.shapeType === "ellipse") return "Daire / Elips";
      if (m.shapeType === "line") return "Çizgi";
      if (m.shapeType === "arrow") return "Ok";
      return "Dikdörtgen";
    case "signature":
      return "İmza / Kaşe";
    case "stamp":
      return "Damga";
    default:
      return "Öğe";
  }
}
