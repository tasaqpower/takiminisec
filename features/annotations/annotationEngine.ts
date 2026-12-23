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

function decodePdfText(obj: any): string {
  if (!obj) return '';
  if (obj instanceof PDFHexString || obj instanceof PDFString) {
    try {
      return obj.decodeText();
    } catch {
      return obj.asString?.() || '';
    }
  }
  return String(obj).replace(/^\(|\)$/g, '');
}

/**
 * Embed standard PDF annotation objects and visual appearances into PDF
 * with full Turkish Unicode support, BlendMode.Multiply highlights, and safe indirect `/Annots` handling.
 */
export async function writeAnnotationsToPdf(
  pdfBytes: Uint8Array,
  annotations: PdfAnnotation[]
): Promise<Uint8Array> {
  if (!annotations.length) return pdfBytes;
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const fonts = await embedUnicodeFontSet(pdfDoc, true);
  const pageCount = pdfDoc.getPageCount();

  for (const annot of annotations) {
    if (annot.pageIndex < 0 || annot.pageIndex >= pageCount) continue;

    const page = pdfDoc.getPage(annot.pageIndex);
    const col = parseColorToRgbComponents(annot.color || '#f59e0b', { r: 0.96, g: 0.62, b: 0.04 });
    const opacity = annot.opacity ?? 0.9;
    const [x1, y1, x2, y2] = annot.rect;
    const width = Math.max(10, Math.abs(x2 - x1));
    const height = Math.max(10, Math.abs(y2 - y1));
    const minX = Math.min(x1, x2);
    const minY = Math.min(y1, y2);

    // 1. Visual representation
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
      // Sticky note visual pin (20x20 rounded feel)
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

    // 2. Standard PDF Annotation Dictionary Object (/Type /Annot) with UTF-16BE Turkish text
    try {
      const annotDict = pdfDoc.context.obj({
        Type: 'Annot',
        Subtype: getSubtypeForType(annot.type),
        Rect: [minX, minY, minX + width, minY + height],
        Contents: pdfUnicodeString(annot.contents || ''),
        T: pdfUnicodeString(annot.author || 'Forma Kullanıcısı'),
        M: PDFString.of(annot.date || new Date().toISOString()),
        C: [col.r, col.g, col.b],
        CA: opacity,
        F: 4,
      });

      const annotRef = pdfDoc.context.register(annotDict);

      // Properly resolve indirect `/Annots` arrays instead of overwriting them!
      const existingAnnots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      if (existingAnnots) {
        existingAnnots.push(annotRef);
      } else {
        page.node.set(PDFName.of('Annots'), pdfDoc.context.obj([annotRef]));
      }
    } catch (e) {
      console.warn('PDF annotasyonu sözlüğe eklenemedi:', e);
    }
  }

  return await pdfDoc.save();
}

/**
 * Read annotation objects from PDF dictionary (handles indirect /Annots and UTF-16BE Turkish strings)
 */
export async function readAnnotationsFromPdf(pdfBytes: Uint8Array): Promise<PdfAnnotation[]> {
  const annotations: PdfAnnotation[] = [];
  try {
    const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
    const pageCount = pdfDoc.getPageCount();

    for (let i = 0; i < pageCount; i++) {
      const page = pdfDoc.getPage(i);
      const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      if (!annots) continue;

      for (let j = 0; j < annots.size(); j++) {
        const annotObj = pdfDoc.context.lookupMaybe(annots.get(j), PDFDict);
        if (!annotObj) continue;

        const subtype = annotObj.get(PDFName.of('Subtype'))?.toString().replace('/', '') || 'Text';
        const sub = subtype.toLowerCase();
        // Skip Link and Widget annotations (those are hyperlinks / form fields, not review comments)
        if (sub === 'link' || sub === 'widget' || sub === 'popup') continue;

        const contents = decodePdfText(pdfDoc.context.lookup(annotObj.get(PDFName.of('Contents'))));
        const author = decodePdfText(pdfDoc.context.lookup(annotObj.get(PDFName.of('T')))) || 'Kullanıcı';
        const rectArr = annotObj.lookupMaybe(PDFName.of('Rect'), PDFArray);
        let rect: [number, number, number, number] = [50, 50, 72, 72];
        if (rectArr && rectArr.size() >= 4) {
          rect = [
            (rectArr.get(0) as PDFNumber).asNumber(),
            (rectArr.get(1) as PDFNumber).asNumber(),
            (rectArr.get(2) as PDFNumber).asNumber(),
            (rectArr.get(3) as PDFNumber).asNumber(),
          ];
        }

        let color = '#f59e0b';
        const cArr = annotObj.lookupMaybe(PDFName.of('C'), PDFArray);
        if (cArr && cArr.size() >= 3) {
          const r = Math.round(((cArr.get(0) as PDFNumber)?.asNumber?.() ?? 0.96) * 255);
          const g = Math.round(((cArr.get(1) as PDFNumber)?.asNumber?.() ?? 0.62) * 255);
          const b = Math.round(((cArr.get(2) as PDFNumber)?.asNumber?.() ?? 0.04) * 255);
          const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
          color = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
        }

        let type: AnnotationType = 'text';
        if (sub.includes('highlight')) type = 'highlight';
        else if (sub.includes('underline')) type = 'underline';
        else if (sub.includes('strike')) type = 'strikeout';
        else if (sub.includes('square')) type = 'rectangle';
        else if (sub.includes('circle')) type = 'circle';
        else if (sub.includes('line')) type = 'line';
        else if (sub.includes('ink')) type = 'ink';
        else if (sub.includes('freetext')) type = 'freetext';
        else if (sub.includes('stamp')) type = 'stamp';

        annotations.push({
          id: `annot_${i}_${j}_${Date.now()}`,
          pageIndex: i,
          type,
          rect,
          author,
          date: new Date().toISOString(),
          color,
          opacity: 0.9,
          contents,
          resolved: false,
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
