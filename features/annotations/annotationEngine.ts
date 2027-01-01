import {
  PDFDocument,
  PDFName,
  PDFArray,
  PDFDict,
  PDFString,
  PDFHexString,
  PDFNumber,
  BlendMode,
  rgb,
} from 'pdf-lib';
import {
  embedUnicodeFontSet,
  parseColorToRgbComponents,
  pdfUnicodeString,
  safePdfDrawText,
} from '../../lib/pdf-unicode-font.ts';
import type { PdfAnnotation, AnnotationType, StampPreset } from './annotationTypes';

const STAMP_LABELS: Record<StampPreset, { text: string; color: string }> = {
  onaylandi: { text: 'ONAYLANDI', color: '#16a34a' },
  reddedildi: { text: 'REDDEDİLDİ', color: '#dc2626' },
  taslak: { text: 'TASLAK', color: '#64748b' },
  gizli: { text: 'GİZLİ', color: '#b91c1c' },
  incelendi: { text: 'İNCELENDİ', color: '#2563eb' },
  imzalanacak: { text: 'İMZALANACAK', color: '#d97706' },
  custom: { text: 'DAMGA', color: '#4f46e5' },
};

const VALID_ANNOTATION_TYPES = new Set<AnnotationType>([
  'text',
  'highlight',
  'underline',
  'strikeout',
  'ink',
  'arrow',
  'line',
  'rectangle',
  'circle',
  'freetext',
  'stamp',
]);

const REVIEW_SUBTYPES_LOWER = new Set<string>([
  'text',
  'highlight',
  'underline',
  'strikeout',
  'square',
  'circle',
  'line',
  'ink',
  'freetext',
  'stamp',
]);

function getSubtypeForType(type: AnnotationType): string {
  switch (type) {
    case 'text': return 'Text';
    case 'highlight': return 'Highlight';
    case 'underline': return 'Underline';
    case 'strikeout': return 'StrikeOut';
    case 'ink': return 'Ink';
    case 'arrow':
    case 'line': return 'Line';
    case 'rectangle': return 'Square';
    case 'circle': return 'Circle';
    case 'freetext': return 'FreeText';
    case 'stamp': return 'Stamp';
    default: return 'Text';
  }
}

function getSubjectForType(type: AnnotationType): string {
  switch (type) {
    case 'text': return 'Yapışkan Not';
    case 'highlight': return 'Vurgu';
    case 'underline': return 'Altı Çizili';
    case 'strikeout': return 'Üstü Çizili';
    case 'ink': return 'Serbest Çizim';
    case 'arrow': return 'Ok';
    case 'line': return 'Çizgi';
    case 'rectangle': return 'Dikdörtgen';
    case 'circle': return 'Daire';
    case 'freetext': return 'Metin Kutusu';
    case 'stamp': return 'Damga';
    default: return 'Yorum';
  }
}

function mapSubtypeToAnnotationType(subLower: string, formaTypeRaw?: string): AnnotationType | null {
  if (formaTypeRaw) {
    const cleaned = formaTypeRaw.trim().toLowerCase() as AnnotationType;
    if (VALID_ANNOTATION_TYPES.has(cleaned)) return cleaned;
  }
  switch (subLower) {
    case 'text': return 'text';
    case 'highlight': return 'highlight';
    case 'underline': return 'underline';
    case 'strikeout': return 'strikeout';
    case 'square': return 'rectangle';
    case 'circle': return 'circle';
    case 'line': return 'line';
    case 'ink': return 'ink';
    case 'freetext': return 'freetext';
    case 'stamp': return 'stamp';
    default: return null; // Never misclassify non-review subtypes (Link, Widget, Popup, Redact, FileAttachment, etc.) as sticky notes!
  }
}

function decodeUtf16BeBytes(bytes: Uint8Array): string {
  const start = bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff ? 2 : 0;
  let out = '';
  for (let i = start; i + 1 < bytes.length; i += 2) {
    out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
  }
  return out;
}

function decodePdfText(obj: any): string {
  if (!obj) return '';
  if (obj instanceof PDFHexString) {
    try {
      const hex = obj.asString();
      if (/^feff/i.test(hex)) {
        const bytes = new Uint8Array(Math.floor(hex.length / 2));
        for (let i = 0; i < bytes.length; i++) {
          bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0;
        }
        return decodeUtf16BeBytes(bytes);
      }
      return obj.decodeText();
    } catch {
      return obj.asString?.() || '';
    }
  }
  if (obj instanceof PDFString) {
    try {
      const decoded = obj.decodeText();
      // Some PDF writers place raw UTF-16BE bytes inside literal parentheses (...)
      if (decoded.length >= 2 && decoded.charCodeAt(0) === 0xfe && decoded.charCodeAt(1) === 0xff) {
        const bytes = new Uint8Array(decoded.length);
        for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i) & 0xff;
        return decodeUtf16BeBytes(bytes);
      }
      return decoded;
    } catch {
      return obj.asString?.() || '';
    }
  }
  return String(obj).replace(/^\(|\)$/g, '');
}

function parsePdfDateToIso(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return new Date().toISOString();
  // Already ISO-like
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed;
  }
  // PDF Date format: D:YYYYMMDDHHmmSS...
  const m = trimmed.match(/^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/);
  if (m) {
    const year = m[1];
    const month = m[2] || '01';
    const day = m[3] || '01';
    const hour = m[4] || '00';
    const min = m[5] || '00';
    const sec = m[6] || '00';
    return `${year}-${month}-${day}T${hour}:${min}:${sec}.000Z`;
  }
  return new Date().toISOString();
}

function makeGeomKey(subLower: string, rect: [number, number, number, number]): string {
  const minX = Math.round(Math.min(rect[0], rect[2]) / 2);
  const minY = Math.round(Math.min(rect[1], rect[3]) / 2);
  const maxX = Math.round(Math.max(rect[0], rect[2]) / 2);
  const maxY = Math.round(Math.max(rect[1], rect[3]) / 2);
  return `${subLower}|${minX}|${minY}|${maxX}|${maxY}`;
}

function readRectFromDict(annotObj: PDFDict): [number, number, number, number] {
  const rectArr = annotObj.lookupMaybe(PDFName.of('Rect'), PDFArray);
  if (rectArr && rectArr.size() >= 4) {
    const v0 = (rectArr.get(0) as PDFNumber)?.asNumber?.();
    const v1 = (rectArr.get(1) as PDFNumber)?.asNumber?.();
    const v2 = (rectArr.get(2) as PDFNumber)?.asNumber?.();
    const v3 = (rectArr.get(3) as PDFNumber)?.asNumber?.();
    if ([v0, v1, v2, v3].every((n) => typeof n === 'number' && Number.isFinite(n))) {
      return [v0, v1, v2, v3];
    }
  }
  return [50, 50, 72, 72];
}

/**
 * Embed standard PDF annotation objects and visual appearances into PDF
 * with full Turkish UTF-16BE metadata, persisted `/State` (`Resolved`),
 * safe indirect `/Annots` handling, and clean deduplication on re-export.
 */
export async function writeAnnotationsToPdf(
  pdfBytes: Uint8Array,
  annotations: PdfAnnotation[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const pageCount = pdfDoc.getPageCount();

  // If no annotations are supplied, only rewrite if we need to strip previously Forma-managed annotations
  if (!annotations.length) {
    let strippedAny = false;
    for (let p = 0; p < pageCount; p++) {
      const page = pdfDoc.getPage(p);
      const existingAnnots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      if (!existingAnnots || existingAnnots.size() === 0) continue;

      const keptRefs: any[] = [];
      for (let j = 0; j < existingAnnots.size(); j++) {
        const ref = existingAnnots.get(j);
        const annotDict = pdfDoc.context.lookupMaybe(ref, PDFDict);
        if (annotDict && annotDict.get(PDFName.of('FormaManaged'))) {
          strippedAny = true;
          continue;
        }
        keptRefs.push(ref);
      }

      if (strippedAny) {
        if (keptRefs.length > 0) {
          page.node.set(PDFName.of('Annots'), pdfDoc.context.obj(keptRefs));
        } else {
          page.node.delete(PDFName.of('Annots'));
        }
      }
    }
    return strippedAny ? await pdfDoc.save() : pdfBytes;
  }

  const fonts = await embedUnicodeFontSet(pdfDoc, true);

  // Group incoming annotations by page
  const incomingByPage = new Map<number, PdfAnnotation[]>();
  for (const annot of annotations) {
    if (annot.pageIndex < 0 || annot.pageIndex >= pageCount) continue;
    if (!incomingByPage.has(annot.pageIndex)) incomingByPage.set(annot.pageIndex, []);
    incomingByPage.get(annot.pageIndex)!.push(annot);
  }

  for (let p = 0; p < pageCount; p++) {
    const page = pdfDoc.getPage(p);
    const pageAnnots = incomingByPage.get(p) || [];
    const existingAnnots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);

    const incomingIds = new Set(pageAnnots.map((a) => a.id));
    const incomingGeomToIds = new Map<string, string[]>();
    for (const a of pageAnnots) {
      const subLower = getSubtypeForType(a.type).toLowerCase();
      const [x1, y1, x2, y2] = a.rect;
      const w = Math.max(10, Math.abs(x2 - x1));
      const h = Math.max(10, Math.abs(y2 - y1));
      const minX = Math.min(x1, x2);
      const minY = Math.min(y1, y2);
      const gk = makeGeomKey(subLower, [minX, minY, minX + w, minY + h]);
      if (!incomingGeomToIds.has(gk)) incomingGeomToIds.set(gk, []);
      incomingGeomToIds.get(gk)!.push(a.id);
    }

    // Track IDs whose static visual was already rendered into this PDF on an earlier export
    // so re-exporting never double-paints sticky notes / shapes / highlights on top of themselves.
    const previouslyBakedIds = new Set<string>();
    const keptRefs: any[] = [];
    let removedExisting = false;

    if (existingAnnots) {
      for (let j = 0; j < existingAnnots.size(); j++) {
        const ref = existingAnnots.get(j);
        const annotDict = pdfDoc.context.lookupMaybe(ref, PDFDict);
        if (!annotDict) {
          keptRefs.push(ref);
          continue;
        }

        const subRaw = annotDict.get(PDFName.of('Subtype'))?.toString().replace('/', '') || '';
        const subLower = subRaw.toLowerCase();

        // Always preserve non-review annotations (Link, Widget, Popup, Redact, Watermark, etc.)
        if (!REVIEW_SUBTYPES_LOWER.has(subLower)) {
          keptRefs.push(ref);
          continue;
        }

        const isFormaManaged = Boolean(annotDict.get(PDFName.of('FormaManaged')));
        const nm = decodePdfText(pdfDoc.context.lookup(annotDict.get(PDFName.of('NM'))));
        const extDeterministicId = `ext_p${p}_i${j}_${subLower}`;
        const existingRect = readRectFromDict(annotDict);
        const existingGeomKey = makeGeomKey(subLower, existingRect);

        if (isFormaManaged) {
          // Strip old Forma-managed annotation so it is cleanly replaced (or removed if deleted)
          if (nm) previouslyBakedIds.add(nm);
          const geomMatches = incomingGeomToIds.get(existingGeomKey);
          if (geomMatches) geomMatches.forEach((id) => previouslyBakedIds.add(id));
          removedExisting = true;
          continue;
        }

        // Deduplicate imported external review annotations that are now being re-exported by Forma
        if (nm && incomingIds.has(nm)) {
          previouslyBakedIds.add(nm);
          removedExisting = true;
          continue;
        }
        if (incomingIds.has(extDeterministicId)) {
          previouslyBakedIds.add(extDeterministicId);
          removedExisting = true;
          continue;
        }
        const geomMatchedIds = incomingGeomToIds.get(existingGeomKey);
        if (geomMatchedIds && geomMatchedIds.length > 0) {
          geomMatchedIds.forEach((id) => previouslyBakedIds.add(id));
          removedExisting = true;
          continue;
        }

        keptRefs.push(ref);
      }
    }

    if (pageAnnots.length === 0) {
      if (removedExisting) {
        if (keptRefs.length > 0) {
          page.node.set(PDFName.of('Annots'), pdfDoc.context.obj(keptRefs));
        } else {
          page.node.delete(PDFName.of('Annots'));
        }
      }
      continue;
    }

    const newRefs: any[] = [];

    for (const annot of pageAnnots) {
      const col = parseColorToRgbComponents(annot.color || '#f59e0b', { r: 0.96, g: 0.62, b: 0.04 });
      const opacity = annot.opacity ?? 0.9;
      const [x1, y1, x2, y2] = annot.rect;
      const width = Math.max(10, Math.abs(x2 - x1));
      const height = Math.max(10, Math.abs(y2 - y1));
      const minX = Math.min(x1, x2);
      const minY = Math.min(y1, y2);

      // 1. Visual representation (skip re-painting static content stream if already baked in a previous save)
      if (!previouslyBakedIds.has(annot.id)) {
        if (annot.type === 'highlight') {
          page.drawRectangle({
            x: minX,
            y: minY,
            width,
            height,
            color: rgb(col.r, col.g, col.b),
            opacity: 0.35,
            blendMode: BlendMode.Multiply,
          });
        } else if (annot.type === 'underline') {
          page.drawLine({
            start: { x: minX, y: minY },
            end: { x: minX + width, y: minY },
            thickness: 1.75,
            color: rgb(col.r, col.g, col.b),
            opacity,
          });
        } else if (annot.type === 'strikeout') {
          page.drawLine({
            start: { x: minX, y: minY + height / 2 },
            end: { x: minX + width, y: minY + height / 2 },
            thickness: 1.75,
            color: rgb(col.r, col.g, col.b),
            opacity,
          });
        } else if (annot.type === 'rectangle') {
          page.drawRectangle({
            x: minX,
            y: minY,
            width,
            height,
            borderColor: rgb(col.r, col.g, col.b),
            borderWidth: 2,
            opacity,
          });
        } else if (annot.type === 'circle') {
          page.drawEllipse({
            x: minX + width / 2,
            y: minY + height / 2,
            xScale: width / 2,
            yScale: height / 2,
            borderColor: rgb(col.r, col.g, col.b),
            borderWidth: 2,
            opacity,
          });
        } else if (annot.type === 'line' || annot.type === 'arrow') {
          const lp = annot.linePoints || { x1: minX, y1: minY, x2: minX + width, y2: minY + height };
          page.drawLine({
            start: { x: lp.x1, y: lp.y1 },
            end: { x: lp.x2, y: lp.y2 },
            thickness: 2,
            color: rgb(col.r, col.g, col.b),
            opacity,
          });
          if (annot.type === 'arrow') {
            const angle = Math.atan2(lp.y2 - lp.y1, lp.x2 - lp.x1);
            const headLen = 10;
            page.drawLine({
              start: { x: lp.x2, y: lp.y2 },
              end: {
                x: lp.x2 - headLen * Math.cos(angle - Math.PI / 6),
                y: lp.y2 - headLen * Math.sin(angle - Math.PI / 6),
              },
              thickness: 2,
              color: rgb(col.r, col.g, col.b),
              opacity,
            });
            page.drawLine({
              start: { x: lp.x2, y: lp.y2 },
              end: {
                x: lp.x2 - headLen * Math.cos(angle + Math.PI / 6),
                y: lp.y2 - headLen * Math.sin(angle + Math.PI / 6),
              },
              thickness: 2,
              color: rgb(col.r, col.g, col.b),
              opacity,
            });
          }
        } else if (annot.type === 'ink' && annot.inkPaths) {
          for (const stroke of annot.inkPaths) {
            for (let s = 0; s < stroke.length - 1; s++) {
              page.drawLine({
                start: stroke[s],
                end: stroke[s + 1],
                thickness: 2,
                color: rgb(col.r, col.g, col.b),
                opacity,
              });
            }
          }
        } else if (annot.type === 'text') {
          // Sticky note visual pin (20x20)
          page.drawRectangle({
            x: minX,
            y: minY,
            width: 20,
            height: 20,
            color: rgb(col.r, col.g, col.b),
            borderColor: rgb(Math.max(0, col.r - 0.18), Math.max(0, col.g - 0.18), Math.max(0, col.b - 0.18)),
            borderWidth: 1,
            opacity: 0.95,
          });
          page.drawLine({
            start: { x: minX + 4, y: minY + 13 },
            end: { x: minX + 16, y: minY + 13 },
            thickness: 1.5,
            color: rgb(1, 1, 1),
          });
          page.drawLine({
            start: { x: minX + 4, y: minY + 9 },
            end: { x: minX + 14, y: minY + 9 },
            thickness: 1.5,
            color: rgb(1, 1, 1),
          });
          page.drawLine({
            start: { x: minX + 4, y: minY + 5 },
            end: { x: minX + 11, y: minY + 5 },
            thickness: 1.5,
            color: rgb(1, 1, 1),
          });
        } else if (annot.type === 'freetext') {
          page.drawRectangle({
            x: minX,
            y: minY,
            width,
            height,
            borderColor: rgb(col.r, col.g, col.b),
            borderWidth: 1.5,
            color: rgb(1, 1, 1),
            opacity: 0.95,
          });
          if (annot.contents) {
            page.drawText(safePdfDrawText(annot.contents.slice(0, 200), fonts.isUnicode), {
              x: minX + 6,
              y: minY + height - 16,
              size: annot.fontSize || 10,
              font: fonts.regular,
              color: rgb(0.1, 0.1, 0.1),
            });
          }
        } else if (annot.type === 'stamp') {
          const preset = annot.stampPreset || 'onaylandi';
          const label = STAMP_LABELS[preset] || { text: 'DAMGA', color: '#4f46e5' };
          const stampCol = parseColorToRgbComponents(label.color);

          page.drawRectangle({
            x: minX,
            y: minY,
            width: Math.max(120, width),
            height: Math.max(45, height),
            borderColor: rgb(stampCol.r, stampCol.g, stampCol.b),
            borderWidth: 3,
            color: rgb(1, 1, 1),
            opacity: 0.95,
          });
          page.drawText(safePdfDrawText(label.text, fonts.isUnicode), {
            x: minX + 12,
            y: minY + 15,
            size: 15,
            font: fonts.bold,
            color: rgb(stampCol.r, stampCol.g, stampCol.b),
          });
        }
      }

      // 2. Standard PDF Annotation Dictionary Object (/Type /Annot) with UTF-16BE Turkish metadata + /State
      try {
        const annotDict = pdfDoc.context.obj({
          Type: 'Annot',
          Subtype: getSubtypeForType(annot.type),
          Rect: [minX, minY, minX + width, minY + height],
          NM: pdfUnicodeString(annot.id),
          Subj: pdfUnicodeString(getSubjectForType(annot.type)),
          Contents: pdfUnicodeString(annot.contents || ''),
          T: pdfUnicodeString(annot.author || 'Forma Kullanıcısı'),
          M: PDFString.of(annot.date || new Date().toISOString()),
          C: [col.r, col.g, col.b],
          CA: opacity,
          F: 4,
          StateModel: PDFString.of('Review'),
          State: PDFString.of(annot.resolved ? 'Resolved' : 'None'),
          FormaManaged: PDFName.of('True'),
          FormaType: PDFString.of(annot.type),
        });

        const annotRef = pdfDoc.context.register(annotDict);
        newRefs.push(annotRef);
      } catch (e) {
        console.warn('PDF annotasyonu sözlüğe eklenemedi:', e);
      }
    }

    // Write deduplicated /Annots array cleanly (handles indirect /Annots safely)
    page.node.set(PDFName.of('Annots'), pdfDoc.context.obj([...keptRefs, ...newRefs]));
  }

  return await pdfDoc.save();
}

/**
 * Read annotation objects from PDF dictionary (handles indirect /Annots, UTF-16BE Turkish strings,
 * persisted /State resolved status, and skips non-review subtypes cleanly).
 */
export async function readAnnotationsFromPdf(pdfBytes: Uint8Array): Promise<PdfAnnotation[]> {
  const annotations: PdfAnnotation[] = [];
  try {
    const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const pageCount = pdfDoc.getPageCount();
    const seenIds = new Set<string>();

    for (let i = 0; i < pageCount; i++) {
      const page = pdfDoc.getPage(i);
      const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      if (!annots) continue;

      for (let j = 0; j < annots.size(); j++) {
        const annotObj = pdfDoc.context.lookupMaybe(annots.get(j), PDFDict);
        if (!annotObj) continue;

        const subtype = annotObj.get(PDFName.of('Subtype'))?.toString().replace('/', '') || '';
        const sub = subtype.toLowerCase();
        const formaTypeRaw = decodePdfText(pdfDoc.context.lookup(annotObj.get(PDFName.of('FormaType'))));

        // Strictly classify only supported review annotation subtypes; skip Link, Widget, Popup,
        // Redact, Watermark, FileAttachment, Caret, Screen, etc. so they never appear as generic note pins!
        const type = mapSubtypeToAnnotationType(sub, formaTypeRaw);
        if (!type) continue;

        const nm = decodePdfText(pdfDoc.context.lookup(annotObj.get(PDFName.of('NM')))).trim();
        let id = nm || `ext_p${i}_i${j}_${sub}`;
        if (seenIds.has(id)) {
          id = `${id}_${i}_${j}`;
        }
        seenIds.add(id);

        const contents = decodePdfText(pdfDoc.context.lookup(annotObj.get(PDFName.of('Contents'))));
        const author = decodePdfText(pdfDoc.context.lookup(annotObj.get(PDFName.of('T')))) || 'Kullanıcı';
        const modDateRaw = decodePdfText(pdfDoc.context.lookup(annotObj.get(PDFName.of('M'))));
        const date = parsePdfDateToIso(modDateRaw);
        const rect = readRectFromDict(annotObj);

        let color = '#f59e0b';
        const cArr = annotObj.lookupMaybe(PDFName.of('C'), PDFArray);
        if (cArr && cArr.size() >= 3) {
          const r = Math.round(((cArr.get(0) as PDFNumber)?.asNumber?.() ?? 0.96) * 255);
          const g = Math.round(((cArr.get(1) as PDFNumber)?.asNumber?.() ?? 0.62) * 255);
          const b = Math.round(((cArr.get(2) as PDFNumber)?.asNumber?.() ?? 0.04) * 255);
          const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
          color = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
        }

        const caObj = annotObj.lookupMaybe(PDFName.of('CA'), PDFNumber);
        const opacity = caObj ? Math.max(0.05, Math.min(1, caObj.asNumber())) : 0.9;

        const stateRaw = decodePdfText(pdfDoc.context.lookup(annotObj.get(PDFName.of('State'))))
          .trim()
          .toLowerCase();
        const resolved =
          stateRaw === 'resolved' ||
          stateRaw === 'completed' ||
          stateRaw === 'accepted' ||
          stateRaw === 'marked';

        annotations.push({
          id,
          pageIndex: i,
          type,
          rect,
          author,
          date,
          color,
          opacity,
          contents,
          resolved,
        });
      }
    }
  } catch (e) {
    console.warn('PDF annotasyonları okunurken hata oluştu:', e);
  }

  return annotations;
}

/**
 * Export annotations summary as JSON or Unicode/Turkish-safe printable PDF summary report
 */
export async function exportAnnotationsReport(
  annotations: PdfAnnotation[],
  format: 'json' | 'summaryPdf',
  documentName: string = 'belge.pdf'
): Promise<string | Uint8Array> {
  if (format === 'json') {
    return JSON.stringify(annotations, null, 2);
  }

  const reportDoc = await PDFDocument.create();
  const fonts = await embedUnicodeFontSet(reportDoc, true);
  let page = reportDoc.addPage([595.28, 841.89]);

  page.drawText(safePdfDrawText('FORMA PDF YORUM VE İNCELEME ÖZET RAPORU', fonts.isUnicode), {
    x: 50,
    y: 790,
    size: 15,
    font: fonts.bold,
    color: rgb(0.1, 0.1, 0.2),
  });

  page.drawText(
    safePdfDrawText(`Belge: ${documentName} | Toplam Yorum: ${annotations.length}`, fonts.isUnicode),
    {
      x: 50,
      y: 770,
      size: 10,
      font: fonts.regular,
      color: rgb(0.4, 0.4, 0.5),
    }
  );

  page.drawLine({
    start: { x: 50, y: 755 },
    end: { x: 545, y: 755 },
    thickness: 1,
    color: rgb(0.8, 0.8, 0.8),
  });

  let curY = 730;
  for (let idx = 0; idx < annotations.length; idx++) {
    if (curY < 75) {
      page = reportDoc.addPage([595.28, 841.89]);
      curY = 790;
    }
    const a = annotations[idx];
    const statusStr = a.resolved ? '[ÇÖZÜLDÜ]' : '[AÇIK]';

    page.drawText(
      safePdfDrawText(`${idx + 1}. Sayfa ${a.pageIndex + 1} - ${a.type.toUpperCase()} ${statusStr}`, fonts.isUnicode),
      {
        x: 50,
        y: curY,
        size: 10,
        font: fonts.bold,
        color: rgb(0.2, 0.2, 0.3),
      }
    );

    curY -= 14;
    page.drawText(
      safePdfDrawText(`Yazar: ${a.author} | Tarih: ${a.date.slice(0, 10)}`, fonts.isUnicode),
      {
        x: 65,
        y: curY,
        size: 9,
        font: fonts.regular,
        color: rgb(0.5, 0.5, 0.5),
      }
    );

    curY -= 14;
    page.drawText(
      safePdfDrawText(`İçerik: "${(a.contents || '(Yorum metni yok)').slice(0, 100)}"`, fonts.isUnicode),
      {
        x: 65,
        y: curY,
        size: 9,
        font: fonts.regular,
        color: rgb(0.15, 0.15, 0.15),
      }
    );

    curY -= 20;
  }

  return await reportDoc.save();
}
