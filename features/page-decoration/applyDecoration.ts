import { PDFDocument, PDFPage, rgb, degrees } from 'pdf-lib';
import { embedUnicodeFont, parseColorToRgbComponents, safePdfDrawText } from '../../lib/pdf-unicode-font.ts';
import type { PageDecorationConfig, PageNumberFormat, NinePosition } from './decorationTypes';

function toRoman(num: number): string {
  const lookup: [number, string][] = [
    [1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'],
    [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'],
    [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']
  ];
  let roman = '';
  for (const [val, str] of lookup) {
    while (num >= val) {
      roman += str;
      num -= val;
    }
  }
  return roman || 'i';
}

function toAlpha(num: number): string {
  let s = '';
  while (num > 0) {
    const mod = (num - 1) % 26;
    s = String.fromCharCode(97 + mod) + s;
    num = Math.floor((num - 1) / 26);
  }
  return s || 'a';
}

export function formatPageNumber(num: number, format: PageNumberFormat): string {
  switch (format) {
    case '01':
      return String(num).padStart(2, '0');
    case 'i':
      return toRoman(num);
    case 'I':
      return toRoman(num).toUpperCase();
    case 'a':
      return toAlpha(num);
    case 'A':
      return toAlpha(num).toUpperCase();
    case '1':
    default:
      return String(num);
  }
}

interface VisualPageGeometry {
  visW: number;
  visH: number;
  pageRot: number;
  visualToPdf: (vx: number, vy: number) => { x: number; y: number };
}

/**
 * Computes visible page dimensions (respecting CropBox origin/size and inherent `/Rotate`)
 * and provides an exact visual-bottom-left -> raw PDF user-space point mapper.
 */
function getVisualPageGeometry(page: PDFPage): VisualPageGeometry {
  const mediaBox = page.getMediaBox();
  const cropBox = page.getCropBox();
  const boxX = Number.isFinite(cropBox.x) ? cropBox.x : mediaBox.x;
  const boxY = Number.isFinite(cropBox.y) ? cropBox.y : mediaBox.y;
  const boxW = cropBox.width > 0 ? cropBox.width : mediaBox.width;
  const boxH = cropBox.height > 0 ? cropBox.height : mediaBox.height;

  const rawAngle = page.getRotation().angle || 0;
  const pageRot = (((Math.round(rawAngle / 90) * 90) % 360) + 360) % 360;

  if (pageRot === 90) {
    return {
      visW: boxH,
      visH: boxW,
      pageRot: 90,
      visualToPdf: (vx, vy) => ({
        x: boxX + boxW - vy,
        y: boxY + vx,
      }),
    };
  }
  if (pageRot === 180) {
    return {
      visW: boxW,
      visH: boxH,
      pageRot: 180,
      visualToPdf: (vx, vy) => ({
        x: boxX + boxW - vx,
        y: boxY + boxH - vy,
      }),
    };
  }
  if (pageRot === 270) {
    return {
      visW: boxH,
      visH: boxW,
      pageRot: 270,
      visualToPdf: (vx, vy) => ({
        x: boxX + vy,
        y: boxY + boxH - vx,
      }),
    };
  }

  return {
    visW: boxW,
    visH: boxH,
    pageRot: 0,
    visualToPdf: (vx, vy) => ({
      x: boxX + vx,
      y: boxY + vy,
    }),
  };
}

/**
 * Given a target visual center (cx, cy) for a box of size (w, h) rotated counter-clockwise
 * by `thetaDeg` in visual coordinates, returns the visual origin (ox, oy) so the rotated box
 * stays centered at (cx, cy).
 */
function centeredRotatedOrigin(
  cx: number,
  cy: number,
  w: number,
  h: number,
  thetaDeg: number
): { ox: number; oy: number } {
  const rad = (thetaDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    ox: cx - (w / 2) * cos + (h / 2) * sin,
    oy: cy - (w / 2) * sin - (h / 2) * cos,
  };
}

export async function applyPageDecorations(
  pdfBytes: Uint8Array,
  config: PageDecorationConfig
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  // Use subset: false so all Turkish/Unicode glyphs remain cleanly encoded across PDF viewers
  const { font, isUnicode } = await embedUnicodeFont(pdfDoc, 'regular', false);
  const pageCount = pdfDoc.getPageCount();

  const now = new Date();
  const dateStr = now.toLocaleDateString('tr-TR');
  const timeStr = now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const fileNameStr = (config.fileName || '').trim() || 'belge.pdf';

  // Pre-embed watermark image if configured
  let embeddedImage: any = null;
  if (config.watermark.enabled && config.watermark.type === 'image' && config.watermark.imageDataUrl) {
    const b64 = config.watermark.imageDataUrl.split(',')[1];
    if (b64) {
      const imgBytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      if (config.watermark.imageDataUrl.startsWith('data:image/png')) {
        embeddedImage = await pdfDoc.embedPng(imgBytes).catch(() => null);
      } else {
        embeddedImage = await pdfDoc.embedJpg(imgBytes).catch(() => null);
      }
    }
  }

  for (let i = 0; i < pageCount; i++) {
    const page = pdfDoc.getPage(i);
    const { visW, visH, pageRot, visualToPdf } = getVisualPageGeometry(page);
    const pageNum1Based = i + 1;

    // 1. WATERMARK
    if (config.watermark.enabled) {
      let shouldApply = false;
      const { scope, customPages } = config.watermark;
      if (scope === 'all') shouldApply = true;
      else if (scope === 'even' && pageNum1Based % 2 === 0) shouldApply = true;
      else if (scope === 'odd' && pageNum1Based % 2 === 1) shouldApply = true;
      else if (scope === 'custom' && customPages?.includes(pageNum1Based)) shouldApply = true;

      if (shouldApply) {
        // Nullish coalescing so rotation = 0 renders genuinely horizontal (0°), never falling back to 45°!
        const userRotDeg =
          typeof config.watermark.rotation === 'number' && Number.isFinite(config.watermark.rotation)
            ? config.watermark.rotation
            : 45;
        const pdfRot = degrees(pageRot + userRotDeg);
        const wmColor = parseColorToRgbComponents(config.watermark.color || '#94a3b8');
        const opacity = Math.min(1, Math.max(0.01, config.watermark.opacity ?? 0.2));

        if (config.watermark.type === 'text' && config.watermark.text) {
          const text = safePdfDrawText(config.watermark.text, isUnicode);
          const fontSize = config.watermark.fontSize || 48;
          const textWidth = font.widthOfTextAtSize(text, fontSize);
          const capHeight = fontSize * 0.72;

          if (config.watermark.tile) {
            const stepX = Math.max(150, textWidth + 60);
            const stepY = 160;
            for (let ty = 60; ty < visH; ty += stepY) {
              for (let tx = 40; tx < visW; tx += stepX) {
                const pt = visualToPdf(tx, ty);
                page.drawText(text, {
                  x: pt.x,
                  y: pt.y,
                  size: fontSize,
                  font,
                  color: rgb(wmColor.r, wmColor.g, wmColor.b),
                  opacity,
                  rotate: pdfRot,
                });
              }
            }
          } else {
            const cx = (visW * (config.watermark.position?.xPercent ?? 50)) / 100;
            const cy = (visH * (config.watermark.position?.yPercent ?? 50)) / 100;
            const { ox, oy } = centeredRotatedOrigin(cx, cy, textWidth, capHeight, userRotDeg);
            const pt = visualToPdf(ox, oy);

            page.drawText(text, {
              x: pt.x,
              y: pt.y,
              size: fontSize,
              font,
              color: rgb(wmColor.r, wmColor.g, wmColor.b),
              opacity,
              rotate: pdfRot,
            });
          }
        } else if (config.watermark.type === 'image' && embeddedImage) {
          const scaleFactor = (config.watermark.fontSize || 100) / 100;
          const imgW = embeddedImage.width * scaleFactor;
          const imgH = embeddedImage.height * scaleFactor;

          if (config.watermark.tile) {
            const stepX = Math.max(60, imgW + 60);
            const stepY = Math.max(60, imgH + 60);
            for (let ty = 60; ty < visH; ty += stepY) {
              for (let tx = 40; tx < visW; tx += stepX) {
                const pt = visualToPdf(tx, ty);
                page.drawImage(embeddedImage, {
                  x: pt.x,
                  y: pt.y,
                  width: imgW,
                  height: imgH,
                  opacity,
                  rotate: pdfRot,
                });
              }
            }
          } else {
            const cx = (visW * (config.watermark.position?.xPercent ?? 50)) / 100;
            const cy = (visH * (config.watermark.position?.yPercent ?? 50)) / 100;
            const { ox, oy } = centeredRotatedOrigin(cx, cy, imgW, imgH, userRotDeg);
            const pt = visualToPdf(ox, oy);

            page.drawImage(embeddedImage, {
              x: pt.x,
              y: pt.y,
              width: imgW,
              height: imgH,
              opacity,
              rotate: pdfRot,
            });
          }
        }
      }
    }

    // 2. PAGE NUMBER
    if (config.pageNumber.enabled) {
      const pn = config.pageNumber;
      const isCover = i === 0;
      const startsAt = pn.startFromPage || 1;

      if (!(pn.excludeCover && isCover) && pageNum1Based >= startsAt) {
        const offset = pageNum1Based - startsAt;
        const currentVal = (pn.startNumber ?? 1) + offset;
        const formattedNum = formatPageNumber(currentVal, pn.format);
        const rawText = (pn.template || '{n}')
          .replace(/\{n\}/gi, formattedNum)
          .replace(/\{total\}|\{toplam\}/gi, String(pageCount))
          .replace(/\{dosya\}|\{filename\}/gi, fileNameStr);
        const text = safePdfDrawText(rawText, isUnicode);

        const fontSize = pn.fontSize || 10;
        const textWidth = font.widthOfTextAtSize(text, fontSize);
        const margin = pn.margin ?? 24;
        const col = parseColorToRgbComponents(pn.color || '#475569');

        let vx = margin;
        let vy = margin;

        const pos: NinePosition = pn.position || 'bottom-center';
        if (pos.includes('left')) vx = margin;
        else if (pos.includes('center')) vx = (visW - textWidth) / 2;
        else if (pos.includes('right')) vx = visW - margin - textWidth;

        if (pos.startsWith('top')) vy = visH - margin - fontSize;
        else if (pos.startsWith('middle')) vy = (visH - fontSize) / 2;
        else if (pos.startsWith('bottom')) vy = margin;

        const pt = visualToPdf(vx, vy);
        page.drawText(text, {
          x: pt.x,
          y: pt.y,
          size: fontSize,
          font,
          color: rgb(col.r, col.g, col.b),
          rotate: degrees(pageRot),
        });
      }
    }

    // 3. HEADER & FOOTER
    if (config.headerFooter.enabled) {
      const hf = config.headerFooter;
      const isCover = i === 0;

      if (!(hf.excludeCover && isCover)) {
        const fontSize = hf.fontSize || 9;
        const margin = hf.margin ?? 24;
        const col = parseColorToRgbComponents(hf.color || '#475569');

        const replaceVars = (template: string) => {
          if (!template) return '';
          const replaced = template
            .replace(/\{tarih\}|\{date\}/gi, dateStr)
            .replace(/\{saat\}|\{time\}/gi, timeStr)
            .replace(/\{dosya\}|\{filename\}/gi, fileNameStr)
            .replace(/\{sayfa\}|\{page\}/gi, String(pageNum1Based))
            .replace(/\{toplam\}|\{total\}/gi, String(pageCount));
          return safePdfDrawText(replaced, isUnicode);
        };

        const drawZone = (str: string, xPos: 'left' | 'center' | 'right', isTop: boolean) => {
          const t = replaceVars(str);
          if (!t) return;
          const tw = font.widthOfTextAtSize(t, fontSize);
          let vx = margin;
          if (xPos === 'center') vx = (visW - tw) / 2;
          else if (xPos === 'right') vx = visW - margin - tw;

          const vy = isTop ? visH - margin - fontSize : margin;
          const pt = visualToPdf(vx, vy);

          page.drawText(t, {
            x: pt.x,
            y: pt.y,
            size: fontSize,
            font,
            color: rgb(col.r, col.g, col.b),
            rotate: degrees(pageRot),
          });
        };

        drawZone(hf.headerLeft, 'left', true);
        drawZone(hf.headerCenter, 'center', true);
        drawZone(hf.headerRight, 'right', true);

        drawZone(hf.footerLeft, 'left', false);
        drawZone(hf.footerCenter, 'center', false);
        drawZone(hf.footerRight, 'right', false);
      }
    }
  }

  return await pdfDoc.save();
}
