import {
  PDFDocument,
  PDFName,
  PDFDict,
  PDFArray,
  PDFStream,
  decodePDFRawStream,
  degrees,
  rgb,
  StandardFonts,
  LineCapStyle,
  pushGraphicsState,
  popGraphicsState,
  translate,
  rotateDegrees,
  scale,
  setLineWidth,
  setStrokingRgbColor,
  setTextRenderingMode,
  TextRenderingMode,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import DOMPurify from "dompurify";
import { removePdfText, applyPdfTextReplacements, type PdfTextReplacement, removePdfImages, type TextRemoval } from "./pdf-text.ts";
import { fontFile, normalizePdfFontKey, classifyPdfFontFamily, type PdfFont } from "./pdf-fonts.ts";
import { sortUnifiedLayers } from "./pdf-layers.ts";

export type Mark = {
  id: string;
  page: number;
  kind: "text" | "draw" | "highlight" | "whiteout" | "shape" | "signature" | "stamp";
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  size: number;
  text?: string;
  image?: string;
  points?: { x: number; y: number }[];
  font?: PdfFont;
  bold?: boolean;
  italic?: boolean;
  angle?: number;
  sourceId?: string;
  opacity?: number;
  align?: "left" | "center" | "right";
  lineHeight?: number;
  letterSpacing?: number;
  customFontId?: string;
  bg?: string;
  zIndex?: number;
  locked?: boolean;
  hidden?: boolean;
  name?: string;
  shapeType?: "rect" | "ellipse" | "line" | "arrow";
  fillColor?: string;
  strokeWidth?: number;
  borderColor?: string;
  x2?: number;
  y2?: number;
  ocrSourceCropDataUrl?: string;
  ocrOriginalBounds?: { x: number; y: number; w: number; h: number };
  ocrTextDirty?: boolean;
  ocrBackgroundColor?: string;
  originalFontName?: string;
  fontName?: string;
  fontMatchQuality?: string;
  originalText?: string;
  fontOverridden?: boolean;
};

type ExtractedPdfFont = {
  rawName: string;
  key: string;
  bytes: Uint8Array;
  isSubset: boolean;
};

/**
 * Extracts embedded TrueType/OpenType (`/FontFile2`) font programs from a loaded `PDFDocument`
 * so text edits can reuse the document's exact original typeface when all glyphs are present.
 */
export function extractEmbeddedPdfFonts(pdfDoc: PDFDocument): Map<string, ExtractedPdfFont> {
  const result = new Map<string, ExtractedPdfFont>();
  try {
    for (const page of pdfDoc.getPages()) {
      const res = page.node.Resources?.();
      const fontDict = res?.lookupMaybe?.(PDFName.of("Font"), PDFDict);
      if (!fontDict) continue;
      for (const [, val] of fontDict.entries()) {
        try {
          const fObj = pdfDoc.context.lookupMaybe(val, PDFDict);
          if (!fObj) continue;
          const baseFont = fObj.lookup?.(PDFName.of("BaseFont"))?.toString() || "";
          const descFonts = fObj.lookupMaybe?.(PDFName.of("DescendantFonts"), PDFArray);
          let fdObj: PDFDict | undefined = fObj.lookupMaybe?.(PDFName.of("FontDescriptor"), PDFDict);
          let descBaseFont = "";
          if (!fdObj && descFonts && descFonts.size() > 0) {
            const cidFont = pdfDoc.context.lookupMaybe(descFonts.get(0), PDFDict);
            descBaseFont = cidFont?.lookup?.(PDFName.of("BaseFont"))?.toString() || "";
            fdObj = cidFont?.lookupMaybe?.(PDFName.of("FontDescriptor"), PDFDict);
          }
          const rawName = (descBaseFont || baseFont).replace(/^\//, "");
          const key = normalizePdfFontKey(rawName);
          if (!key || !fdObj) continue;
          const ff2Ref = fdObj.get(PDFName.of("FontFile2"));
          if (!ff2Ref) continue;
          const ff2Stream = pdfDoc.context.lookup(ff2Ref);
          if (!(ff2Stream instanceof PDFStream)) continue;
          const decoded = decodePDFRawStream(ff2Stream as any).decode();
          if (!decoded || decoded.length < 256) continue;
          const isSubset = /^[A-Z]{6}\+/.test(rawName);
          const prev = result.get(key);
          // Prefer non-subset or larger font program if the same font name appears multiple times
          if (!prev || (prev.isSubset && !isSubset) || decoded.length > prev.bytes.length) {
            result.set(key, { rawName, key, bytes: decoded, isSubset });
          }
        } catch {}
      }
    }
  } catch {}
  return result;
}

/**
 * Checks whether an embedded `PDFFont` supports every non-whitespace character in `text`
 * with valid non-zero and distinct glyph IDs (rejects subset fonts with missing or colliding cmap entries).
 */
function embeddedFontSupportsText(font: any, text: string, isSubset: boolean): boolean {
  try {
    const fkFont = font?.embedder?.font;
    if (!fkFont || typeof fkFont.glyphForCodePoint !== "function") return false;
    const seen = new Map<number, number>();
    for (const ch of text) {
      if (/\s/.test(ch)) continue;
      const cp = ch.codePointAt(0);
      if (cp === undefined) return false;
      const glyph = fkFont.glyphForCodePoint(cp);
      if (!glyph || !glyph.id || glyph.id === 0) return false;
      if (isSubset) {
        const prevCp = seen.get(glyph.id);
        if (prevCp !== undefined && prevCp !== cp) {
          return false;
        }
        seen.set(glyph.id, cp);
      }
    }
    if (typeof font.widthOfTextAtSize === "function") {
      font.widthOfTextAtSize(text || " ", 12);
    }
    return true;
  } catch {
    return false;
  }
}

export function canEncodeWinAnsi(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 32 && code <= 126) continue;
    if (code >= 160 && code <= 255) continue;
    if ([0x20AC, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x017D, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x017E, 0x0178].includes(code)) continue;
    return false;
  }
  return true;
}

export function isFontCharacterSupported(
  text: string,
  fontNameOrFamily?: string,
  isOcr?: boolean
): { supported: boolean; unsupportedChars: string[] } {
  if (isOcr) {
    return { supported: true, unsupportedChars: [] };
  }
  const norm = (fontNameOrFamily || "").toLowerCase();

  // Embedded TrueType fonts with native Turkish/Unicode support
  const isUnicodeFont = (
    norm.includes("liberation") ||
    norm.includes("roboto") ||
    norm.includes("lora") ||
    norm.includes("couriernew")
  );
  if (isUnicodeFont) {
    return { supported: true, unsupportedChars: [] };
  }

  // Pure Standard Type 1 14 Fonts (Helvetica, Times, Courier) only support WinAnsi
  const isStandardWinAnsiFont = (
    norm.includes("helvetica") ||
    norm.includes("times") ||
    (norm.includes("courier") && !norm.includes("couriernew"))
  );
  if (!isStandardWinAnsiFont) {
    return { supported: true, unsupportedChars: [] };
  }
  const unsupportedChars: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (!canEncodeWinAnsi(ch) && !unsupportedChars.includes(ch)) {
      unsupportedChars.push(ch);
    }
  }
  return {
    supported: unsupportedChars.length === 0,
    unsupportedChars
  };
}
export type PageItem = {index:number; rotation:number};
export async function pdfRenderer() {
  if (typeof Promise.withResolvers !== "function") {
    (Promise as any).withResolvers = function <T>() {
      let resolve!: (value: T | PromiseLike<T>) => void;
      let reject!: (reason?: any) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
  }
  const isNode = typeof window === "undefined" || (typeof process !== "undefined" && Boolean(process?.versions?.node));
  if (isNode) {
    const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const { pathToFileURL } = await import("node:url");
    const path = await import("node:path");
    pdfjsLib.GlobalWorkerOptions.workerSrc = pathToFileURL(
      path.resolve("node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs")
    ).href;
    return pdfjsLib;
  }
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }
  return pdfjs;
}
export async function loadPdf(bytes:Uint8Array){
  if (typeof window !== "undefined" && import.meta.env?.DEV && process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true") {
    if ((window as any).__dragTestCounters) (window as any).__dragTestCounters.loadPdfCount++;
  }
  const p=await pdfRenderer();
  const pureBytes = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const task=p.getDocument({data:pureBytes.slice(),cMapUrl:"/cmaps/",cMapPacked:true,standardFontDataUrl:"/standard_fonts/",wasmUrl:"/wasm/"});
  try {
    const doc = await task.promise;
    (doc as any)._sourceBytes = pureBytes;
    const origGetPage = doc.getPage.bind(doc);
    doc.getPage = async (pageNumber: number) => {
      const page = await origGetPage(pageNumber);
      if (page) {
        (page as any)._sourceBytes = pureBytes;
        (page as any)._parentDoc = doc;
      }
      return page;
    };
    return doc;
  } catch(error) {
    await task.destroy();
    throw error;
  }
}
export function safeHtml(html:string){
 DOMPurify.addHook("uponSanitizeAttribute",(_node,data)=>{if(data.attrName==="src"&&!/^data:image\/(png|jpeg|jpg|gif);base64,/i.test(data.attrValue))data.keepAttr=false;if(data.attrName==="style"){const allowed=["font-weight","font-style","text-decoration","text-align","color","background-color"];data.attrValue=data.attrValue.split(";").filter(rule=>{const [key,value]=rule.split(":");return allowed.includes(key?.trim().toLowerCase())&&!!value&&/^[a-z0-9#(),.%\s-]+$/i.test(value)&&! /url|expression|var/i.test(value)}).join(";")}});
 try{return DOMPurify.sanitize(html,{USE_PROFILES:{html:true},FORBID_TAGS:["style","iframe","form","input","button","video","audio","link"],FORBID_ATTR:["srcset","background"]})}finally{DOMPurify.removeHook("uponSanitizeAttribute")}
}
export function download(data:Blob|Uint8Array,name:string,type="application/pdf"){const blob=data instanceof Blob?data:new Blob([data as BlobPart],{type});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
export function stem(name:string){return name.replace(/\.[^.]+$/,"")||"belge"}
export async function imagePdf(files:File[]){const out=await PDFDocument.create();for(const file of files){const bytes=await file.arrayBuffer();const image=/\.png$/i.test(file.name)?await out.embedPng(bytes):await out.embedJpg(bytes);const page=out.addPage([595.28,841.89]);const scale=Math.min(515/image.width,762/image.height);const w=image.width*scale,h=image.height*scale;page.drawImage(image,{x:(595.28-w)/2,y:(841.89-h)/2,width:w,height:h})}return out.save()}
export async function mergePdf(files:File[]){const out=await PDFDocument.create();for(const file of files){const doc=await PDFDocument.load(await file.arrayBuffer());for(const page of await out.copyPages(doc,doc.getPageIndices()))out.addPage(page)}return out.save()}
function col(hex:string){const n=parseInt(hex.replace("#",""),16);return rgb(((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255)}
export async function exportPdf(
  bytes: Uint8Array,
  pages: PageItem[],
  marks: Mark[],
  removals: TextRemoval[] = [],
  images: any[] = [],
  customFonts: { id: string; bytes: Uint8Array }[] = []
){
  const visibleMarksInput = marks.filter(m => !m.hidden);
  const pageRemovals = removals.filter(r=>!r.id.startsWith("ocr-")&&pages.some(p=>p.index===r.page));
  const replacements: PdfTextReplacement[] = [];
  for (const m of visibleMarksInput) {
    if (
      m.kind === "text" &&
      m.sourceId &&
      !m.customFontId &&
      (!m.letterSpacing || Math.abs(m.letterSpacing) < 0.01) &&
      (!m.lineHeight || Math.abs(m.lineHeight - 1.25) < 0.01)
    ) {
      const rem = pageRemovals.find(r => r.id === m.sourceId && r.page === m.page);
      if (rem && Array.isArray(rem.quad) && rem.quad.length === 8 && rem.quad.every(Number.isFinite)) {
        replacements.push({
          markId: m.id,
          sourceId: m.sourceId,
          page: rem.page,
          quad: rem.quad,
          text: m.text || "",
          originalText: (m as any).originalText || (m as any).ocrOriginalText || (m as any).initialText,
          size: m.size,
          font: m.font,
          originalFontName: m.originalFontName,
          fontName: (m as any).fontName,
          bold: m.bold,
          italic: m.italic,
          color: m.color,
          bg: (m as any).bg,
          angle: m.angle,
          fontOverridden: m.fontOverridden
        });
      }
    }
  }

  const { bytes: updatedBytes, appliedMarkIds } = await applyPdfTextReplacements(
    bytes,
    pageRemovals,
    replacements
  );
  bytes = updatedBytes;
  marks = visibleMarksInput.filter(m => !appliedMarkIds.includes(m.id));
 const imageRemovals = images
   .filter(img => (img.deleted || img.isModified) && img.isOriginal && img.originalBounds)
     .map(img => ({
       page: img.page,
       bounds: img.originalBounds,
       imageId: img.id,
       objectRef: img.objectRef,
       imageIndex: img.imageIndex,
       pixelWidth: img.pixelWidth,
       pixelHeight: img.pixelHeight,
       matrix: img.matrix
     }));
 if (imageRemovals.length > 0) {
   bytes = await removePdfImages(bytes, imageRemovals);
 }
  const src=await PDFDocument.load(bytes),out=await PDFDocument.create();out.registerFontkit(fontkit);
  const embeddedOrigFontStreams = extractEmbeddedPdfFonts(src);
  const embeddedOrigFontCache = new Map<string, Awaited<ReturnType<typeof out.embedFont>> | null>();
  const fonts=new Map<string,Awaited<ReturnType<typeof out.embedFont>>>();

  const resolveMarkStyle = (m: Mark) => {
    const useOrigName = !m.fontOverridden;
    const origStr = useOrigName ? (m.originalFontName || m.fontName || "") : "";
    const isBold = Boolean(
      m.bold !== undefined
        ? m.bold
        : (typeof (m as any).fontWeight === "number" && (m as any).fontWeight >= 600) ||
          /bold|black|heavy|demi|semibold|medium|700|800|900|\bbd\b/i.test(origStr)
    );
    const isItalic = Boolean(
      m.italic !== undefined
        ? m.italic
        : /italic|oblique|slanted|(?:-|,)it\b/i.test(origStr)
    );
    const category = m.fontOverridden
      ? (m.font || "sans")
      : (origStr ? classifyPdfFontFamily(origStr) : (m.font || "sans"));
    const effectiveFontCat = m.fontOverridden ? (m.font || "sans") : (m.font || category);
    return { isBold, isItalic, origStr, category, effectiveFontCat };
  };

   const customFontMap = new Map(customFonts.map((cf) => [cf.id, cf.bytes]));
   for(const m of marks.filter(m=>m.kind==="text")){
     if (m.ocrSourceCropDataUrl && !m.ocrTextDirty) {
       continue; // Rendered via PNG crop image
     }
     // 0. User-uploaded custom TrueType/OpenType font (.ttf / .otf)
     if (m.customFontId && customFontMap.has(m.customFontId)) {
       const key = "CUSTOM_" + m.customFontId;
       if (!fonts.has(key)) {
         try {
           const embeddedCustom = await out.embedFont(customFontMap.get(m.customFontId)!, { subset: false });
           fonts.set(key, embeddedCustom);
         } catch (err) {
           console.warn("Could not embed custom font, falling back:", err);
         }
       }
       if (fonts.has(key)) continue;
     }
     const { isBold, isItalic, origStr, effectiveFontCat } = resolveMarkStyle(m);
     const textVal = m.text || "";

     // 1. Try reusing the original PDF's embedded font stream directly when not overridden
     if (!m.fontOverridden && origStr) {
       const origKey = normalizePdfFontKey(origStr);
       const candidate = embeddedOrigFontStreams.get(origKey);
       if (candidate) {
         // Prefer our complete static TTFs when the PDF only embedded a subset of the exact same bundled font
         const isBundledEquiv = candidate.isSubset && /^(?:liberationsans|roboto|couriernew)/.test(origKey);
         if (!isBundledEquiv) {
           let cached = embeddedOrigFontCache.get(candidate.key);
           if (cached === undefined) {
             try {
               cached = await out.embedFont(candidate.bytes, { subset: true });
             } catch {
               cached = null;
             }
             embeddedOrigFontCache.set(candidate.key, cached);
           }
           if (cached && embeddedFontSupportsText(cached, textVal, candidate.isSubset)) {
             fonts.set("ORIG_" + candidate.key, cached);
             continue;
           }
         }
       }
     }

     const isCourier = Boolean(
       (!m.fontOverridden && origStr && classifyPdfFontFamily(origStr) === "courier") ||
       (m.font === "courier" && (m.fontOverridden || !origStr))
     );
     if (isCourier && canEncodeWinAnsi(textVal)) {
       const stdName = isBold
         ? (isItalic ? StandardFonts.CourierBoldOblique : StandardFonts.CourierBold)
         : (isItalic ? StandardFonts.CourierOblique : StandardFonts.Courier);
       if (!fonts.has("Courier_" + stdName)) {
         const embedded = await out.embedStandardFont(stdName);
         fonts.set("Courier_" + stdName, embedded);
       }
       continue;
     }

     const isTimes = Boolean(
       (!m.fontOverridden && origStr && classifyPdfFontFamily(origStr) === "serif") ||
       (m.font === "serif" && m.fontOverridden)
     );
     if (isTimes && canEncodeWinAnsi(textVal)) {
       const stdName = isBold
         ? (isItalic ? StandardFonts.TimesRomanBoldItalic : StandardFonts.TimesRomanBold)
         : (isItalic ? StandardFonts.TimesRomanItalic : StandardFonts.TimesRoman);
       if (!fonts.has("Times_" + stdName)) {
         const embedded = await out.embedStandardFont(stdName);
         fonts.set("Times_" + stdName, embedded);
       }
       continue;
     }
     const isLiberation = Boolean(!m.fontOverridden && origStr.toLowerCase().includes("liberation"));
     const isHelvetica = !isLiberation && Boolean(
       (!m.fontOverridden && /helvetica/i.test(origStr))
     );
     if (isHelvetica && canEncodeWinAnsi(textVal)) {
       const stdName = isBold
         ? (isItalic ? StandardFonts.HelveticaBoldOblique : StandardFonts.HelveticaBold)
         : (isItalic ? StandardFonts.HelveticaOblique : StandardFonts.Helvetica);
       if (!fonts.has("Helvetica_" + stdName)) {
         const embedded = await out.embedStandardFont(stdName);
         fonts.set("Helvetica_" + stdName, embedded);
       }
       continue;
     }
     const file = fontFile(effectiveFontCat, isBold, isItalic);
     if(!fonts.has(file)){
       let fontBuffer: ArrayBuffer | Uint8Array;
       if (typeof window === "undefined" || (typeof process !== "undefined" && Boolean(process?.versions?.node))) {
         const fs = await import("node:fs");
         const path = await import("node:path");
         fontBuffer = fs.readFileSync(path.resolve("public/fonts", file));
       } else {
         const response=await fetch('/fonts/'+file);
         if(!response.ok)throw Error('Yazı tipi yüklenemedi: ' + file);
         fontBuffer = await response.arrayBuffer();
       }
       const embedded = await out.embedFont(fontBuffer, { subset: false });
       fonts.set(file, embedded);
     }
   }
   const renderer=marks.length||images.length?await loadPdf(bytes):null;
   try{for(const item of pages){const [page]=await out.copyPages(src,[item.index]);out.addPage(page);const originalRotation=page.getRotation().angle;
    const annotations=marks.filter(m=>m.page===item.index && !m.hidden);
    const pageImgs=images.filter(img=>img.page===item.index&&!img.deleted&&!img.hidden&&(!img.isOriginal||img.isModified));
    if((annotations.length||pageImgs.length)&&renderer){const original=await renderer.getPage(item.index+1);const unit=original.userUnit||1;const viewport=original.getViewport({scale:1});const point=(x:number,y:number)=>viewport.convertToPdfPoint(x,y);
     const unifiedLayers = sortUnifiedLayers(annotations, pageImgs);
     for(const layer of unifiedLayers){
      if(layer.itemType==="image"){
       const img = layer.image;
       const url = img.dataUrl || img.previewUrl || "";
       if(url&&!url.startsWith("data:image/svg")){
        try{
         let buf: Uint8Array | null = null;
         if (url.startsWith("data:")) {
           const b64=url.split(",")[1];
           if(b64) buf=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
         }
         if(buf){
          const isJpg = img.format==="jpeg"||/^data:image\/jpe?g/i.test(url);
          const embedded=isJpg?await out.embedJpg(buf):await out.embedPng(buf);
          const wPdf = img.w / unit;
          const hPdf = img.h / unit;
          if (img.rotation || img.flipH || img.flipV) {
            const [cx, cy] = point(img.x + img.w / 2, img.y + img.h / 2);
            page.pushOperators(
              pushGraphicsState(),
              translate(cx, cy),
              rotateDegrees(originalRotation - (img.rotation || 0)),
              scale(img.flipH ? -1 : 1, img.flipV ? -1 : 1)
            );
            page.drawImage(embedded, {
              x: -wPdf / 2,
              y: -hPdf / 2,
              width: wPdf,
              height: hPdf,
              opacity: img.opacity ?? 1
            });
            page.pushOperators(popGraphicsState());
          } else {
            const [x,y]=point(img.x,img.y+img.h);
            page.drawImage(embedded,{x,y,width:wPdf,height:hPdf,opacity:img.opacity??1,rotate:degrees(originalRotation)});
          }
         }
        }catch(e){console.warn("Could not embed image:",e)}
       }
       continue;
      }
      const m = layer.mark;
      if(m.kind==="text"){
       if(m.ocrSourceCropDataUrl && !m.ocrTextDirty){
         try {
           const b64 = m.ocrSourceCropDataUrl.split(",")[1];
           if (b64) {
             const cropBuf = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
             const embeddedCrop = await out.embedPng(cropBuf);
             const [x, y] = point(m.x, m.y + m.h);
             page.drawImage(embeddedCrop, {
               x,
               y,
               width: m.w / unit,
               height: m.h / unit,
               rotate: degrees(originalRotation - (m.angle || 0))
             });
             continue;
           }
         } catch (cropErr) {
           console.warn("Could not embed OCR crop, falling back to text:", cropErr);
         }
       }
       if(m.bg){
         const a=point(m.x - 2, m.y - 1), b=point(m.x + m.w + 2, m.y + m.h + 1);
         page.drawRectangle({x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),width:Math.abs(a[0]-b[0]),height:Math.abs(a[1]-b[1]),color:col(m.bg),opacity:1});
       }
       const { isBold, isItalic, origStr, effectiveFontCat } = resolveMarkStyle(m);
       const textVal = m.text || "";

       const stdHelvName = isBold
         ? (isItalic ? StandardFonts.HelveticaBoldOblique : StandardFonts.HelveticaBold)
         : (isItalic ? StandardFonts.HelveticaOblique : StandardFonts.Helvetica);
       const stdTimesName = isBold
         ? (isItalic ? StandardFonts.TimesRomanBoldItalic : StandardFonts.TimesRomanBold)
         : (isItalic ? StandardFonts.TimesRomanItalic : StandardFonts.TimesRoman);
       const stdCourierName = isBold
         ? (isItalic ? StandardFonts.CourierBoldOblique : StandardFonts.CourierBold)
         : (isItalic ? StandardFonts.CourierOblique : StandardFonts.Courier);

       const origKey = (!m.fontOverridden && origStr) ? normalizePdfFontKey(origStr) : "";
       const origCandidate = origKey ? embeddedOrigFontStreams.get(origKey) : undefined;
       const cachedOrigFont = origCandidate ? embeddedOrigFontCache.get(origCandidate.key) : null;
       const useOrigFont = Boolean(
         !m.fontOverridden &&
         origCandidate &&
         cachedOrigFont &&
         fonts.has("ORIG_" + origCandidate.key) &&
         embeddedFontSupportsText(cachedOrigFont, textVal, origCandidate.isSubset)
       );

       const isCourier = Boolean(
         (!m.fontOverridden && origStr && classifyPdfFontFamily(origStr) === "courier") ||
         (m.font === "courier" && (m.fontOverridden || !origStr))
       );
       const isTimes = Boolean(
         (!m.fontOverridden && origStr && classifyPdfFontFamily(origStr) === "serif") ||
         (m.font === "serif" && m.fontOverridden)
       );
       const isLiberation = Boolean(!m.fontOverridden && origStr.toLowerCase().includes("liberation"));
       const isHelv = !isLiberation && Boolean(!m.fontOverridden && /helvetica/i.test(origStr));

       const isTimesAllowed = isTimes && canEncodeWinAnsi(textVal);
       const isCourierAllowed = isCourier && canEncodeWinAnsi(textVal);
       const isHelvAllowed = isHelv && canEncodeWinAnsi(textVal);

       let fontObj: Awaited<ReturnType<typeof out.embedFont>>;
       let needsObliqueItalic = false;
       let needsSyntheticBold = false;
       if (m.customFontId && fonts.has("CUSTOM_" + m.customFontId)) {
         fontObj = fonts.get("CUSTOM_" + m.customFontId)!;
         if (isItalic) needsObliqueItalic = true;
         if (isBold) needsSyntheticBold = true;
       } else if (useOrigFont && origCandidate) {
         fontObj = fonts.get("ORIG_" + origCandidate.key)!;
       } else if (isCourierAllowed && fonts.has("Courier_" + stdCourierName)) {
         fontObj = fonts.get("Courier_" + stdCourierName)!;
       } else if (isTimesAllowed && fonts.has("Times_" + stdTimesName)) {
         fontObj = fonts.get("Times_" + stdTimesName)!;
       } else if (isHelvAllowed && fonts.has("Helvetica_" + stdHelvName)) {
         fontObj = fonts.get("Helvetica_" + stdHelvName)!;
       } else {
         const file = fontFile(effectiveFontCat, isBold, isItalic);
         fontObj = fonts.get(file)!;
         // CourierNew and Lora lack separate Italic/Bold TTF files in /fonts: simulate cleanly
         if (isItalic && (effectiveFontCat === "courier" || effectiveFontCat === "serif")) {
           needsObliqueItalic = true;
         }
         if (isBold && effectiveFontCat === "serif") {
           needsSyntheticBold = true;
         }
       }
       const fontSizePdf = m.size / unit;
       const lineMult = (typeof m.lineHeight === "number" && Number.isFinite(m.lineHeight) && m.lineHeight >= 0.7 && m.lineHeight <= 4)
         ? m.lineHeight
         : 1.25;
       const lineH = m.size * lineMult;
       const letterSp = (typeof m.letterSpacing === "number" && Number.isFinite(m.letterSpacing)) ? m.letterSpacing : 0;

       const measureLineWidth = (lineStr: string): number => {
         const chars = Array.from(lineStr);
         try {
           const baseW = fontObj.widthOfTextAtSize(lineStr || " ", fontSizePdf) * unit;
           return baseW + Math.max(0, chars.length - 1) * letterSp;
         } catch {
           return (chars.length || 1) * m.size * 0.55 + Math.max(0, chars.length - 1) * letterSp;
         }
       };

       const drawTextRun = (str: string, lx: number, ly: number) => {
         const [px, py] = point(lx, ly);
         const drawOpts: any = {
           x: px,
           y: py,
           size: fontSizePdf,
           font: fontObj,
           color: col(m.color),
           opacity: m.opacity ?? 1,
           rotate: degrees(originalRotation - (m.angle || 0)),
           lineHeight: lineH / unit,
         };
         if (needsObliqueItalic) {
           drawOpts.ySkew = degrees(12);
         }
         if (needsSyntheticBold) {
           const nCol = parseInt((m.color || "#000000").replace("#", ""), 16);
           const cr = ((nCol >> 16) & 255) / 255;
           const cg = ((nCol >> 8) & 255) / 255;
           const cb = (nCol & 255) / 255;
           page.pushOperators(
             pushGraphicsState(),
             setTextRenderingMode(TextRenderingMode.FillAndOutline),
             setLineWidth(Math.max(0.2, fontSizePdf * 0.032)),
             setStrokingRgbColor(cr, cg, cb)
           );
           page.drawText(str, drawOpts);
           page.pushOperators(popGraphicsState());
         } else {
           page.drawText(str, drawOpts);
         }
       };

       const drawSingleLine = (lineStr: string, lx: number, ly: number) => {
         if (Math.abs(letterSp) > 0.01) {
           let cx = lx;
           for (const ch of Array.from(lineStr)) {
             drawTextRun(ch, cx, ly);
             let chW = m.size * 0.55;
             try { chW = fontObj.widthOfTextAtSize(ch, fontSizePdf) * unit; } catch {}
             cx += chW + letterSp;
           }
         } else {
           drawTextRun(lineStr, lx, ly);
         }
       };

       const lines = textVal.split("\n");
       if (m.align === "center" || m.align === "right" || Math.abs(letterSp) > 0.01 || lines.length > 1) {
         const lineWidths = lines.map(measureLineWidth);
         const boxW = Math.max(m.w || 0, ...lineWidths);
         lines.forEach((lineStr, idx) => {
           const lw = lineWidths[idx] || 0;
           const offsetX =
             m.align === "center"
               ? (boxW - lw) / 2
               : m.align === "right"
               ? (boxW - lw)
               : 0;
           drawSingleLine(lineStr, m.x + offsetX, m.y + m.size + idx * lineH);
         });
       } else {
         drawTextRun(textVal, m.x, m.y + m.size);
       }
      }
      if(m.kind==="whiteout"){
        const a=point(m.x,m.y),b=point(m.x+m.w,m.y+m.h);
        const bw = m.strokeWidth ? m.strokeWidth / unit : 0;
        page.drawRectangle({
          x:Math.min(a[0],b[0]),
          y:Math.min(a[1],b[1]),
          width:Math.abs(a[0]-b[0]),
          height:Math.abs(a[1]-b[1]),
          color:col(m.color||"#ffffff"),
          opacity:m.opacity??1,
          borderColor:bw>0 && m.borderColor ? col(m.borderColor) : undefined,
          borderWidth:bw>0 ? bw : undefined,
          borderOpacity:bw>0 ? (m.opacity??1) : undefined
        });
      }
      if(m.kind==="shape"){
        const st = m.shapeType || "rect";
        const strokeW = (m.strokeWidth ?? m.size ?? 2) / unit;
        const op = m.opacity ?? 1;
        const hasFill = Boolean(m.fillColor && m.fillColor !== "transparent" && m.fillColor !== "none");
        if (st === "rect") {
          const a=point(m.x,m.y),b=point(m.x+m.w,m.y+m.h);
          page.drawRectangle({
            x:Math.min(a[0],b[0]),
            y:Math.min(a[1],b[1]),
            width:Math.abs(a[0]-b[0]),
            height:Math.abs(a[1]-b[1]),
            color:hasFill ? col(m.fillColor!) : undefined,
            borderColor:strokeW>0 ? col(m.color||"#30294d") : undefined,
            borderWidth:strokeW>0 ? strokeW : undefined,
            opacity:op,
            borderOpacity:op
          });
        } else if (st === "ellipse") {
          const a=point(m.x,m.y),b=point(m.x+m.w,m.y+m.h);
          page.drawEllipse({
            x:(a[0]+b[0])/2,
            y:(a[1]+b[1])/2,
            xScale:Math.max(0.5, Math.abs(a[0]-b[0])/2),
            yScale:Math.max(0.5, Math.abs(a[1]-b[1])/2),
            color:hasFill ? col(m.fillColor!) : undefined,
            borderColor:strokeW>0 ? col(m.color||"#30294d") : undefined,
            borderWidth:strokeW>0 ? strokeW : undefined,
            opacity:op,
            borderOpacity:op
          });
        } else if (st === "line" || st === "arrow") {
          const x2 = m.x2 ?? (m.x + m.w);
          const y2 = m.y2 ?? (m.y + m.h);
          const a = point(m.x, m.y), b = point(x2, y2);
          const c = col(m.color || "#30294d");
          const thick = Math.max(0.5, strokeW);
          page.drawLine({
            start:{x:a[0],y:a[1]},
            end:{x:b[0],y:b[1]},
            thickness:thick,
            color:c,
            opacity:op,
            lineCap:LineCapStyle.Round
          });
          if (st === "arrow") {
            const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
            const headLen = Math.max(8, thick * 4.2);
            const spread = Math.PI / 6.5;
            const p1 = { x: b[0] - headLen * Math.cos(ang - spread), y: b[1] - headLen * Math.sin(ang - spread) };
            const p2 = { x: b[0] - headLen * Math.cos(ang + spread), y: b[1] - headLen * Math.sin(ang + spread) };
            page.drawLine({ start:{x:b[0],y:b[1]}, end:p1, thickness:thick, color:c, opacity:op, lineCap:LineCapStyle.Round });
            page.drawLine({ start:{x:b[0],y:b[1]}, end:p2, thickness:thick, color:c, opacity:op, lineCap:LineCapStyle.Round });
          }
        }
      }
      if(m.kind==="highlight"){
        const a=point(m.x,m.y),b=point(m.x+m.w,m.y+m.h);
        page.drawRectangle({
          x:Math.min(a[0],b[0]),
          y:Math.min(a[1],b[1]),
          width:Math.abs(a[0]-b[0]),
          height:Math.abs(a[1]-b[1]),
          color:col(m.color),
          opacity:m.opacity??1
        });
        if(m.image){
          try {
            const b64 = m.image.split(",")[1];
            if (b64) {
              const patchBuf = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
              const embeddedPatch = await out.embedPng(patchBuf);
              const [x, y] = point(m.x, m.y + m.h);
              page.drawImage(embeddedPatch, {
                x,
                y,
                width: m.w / unit,
                height: m.h / unit,
                opacity: m.opacity ?? 1,
                rotate: degrees(originalRotation - (m.angle || 0))
              });
            }
          } catch (patchErr) {
            console.warn("Could not embed textured cover patch:", patchErr);
          }
        }
      }
      if(m.kind==="draw"){const pts=m.points||[];for(let i=1;i<pts.length;i++){const a=point(pts[i-1].x,pts[i-1].y),b=point(pts[i].x,pts[i].y);page.drawLine({start:{x:a[0],y:a[1]},end:{x:b[0],y:b[1]},thickness:m.size/unit,color:col(m.color),opacity:m.opacity??1,lineCap:LineCapStyle.Round})}}
      if((m.kind==="signature"||m.kind==="stamp")&&m.image){
        const image=await out.embedPng(m.image);
        const wPdf = m.w / unit;
        const hPdf = m.h / unit;
        if (m.angle) {
          const [cx, cy] = point(m.x + m.w / 2, m.y + m.h / 2);
          page.pushOperators(
            pushGraphicsState(),
            translate(cx, cy),
            rotateDegrees(originalRotation - m.angle)
          );
          page.drawImage(image, { x: -wPdf / 2, y: -hPdf / 2, width: wPdf, height: hPdf, opacity: m.opacity ?? 1 });
          page.pushOperators(popGraphicsState());
        } else {
          const [x,y]=point(m.x,m.y+m.h);
          page.drawImage(image,{x,y,width:wPdf,height:hPdf,opacity:m.opacity??1,rotate:degrees(originalRotation)});
        }
      }
     }
    }
    page.setRotation(degrees((originalRotation+(item.rotation||0))%360));
   }
   return await out.save();
  }finally{await renderer?.loadingTask.destroy()}
 }

/**
 * Optional standard PDF flattening: rasterizes each page with all overlays baked into a
 * crisp, non-editable single-layer PDF for universal mobile/viewer visual consistency.
 */
export async function flattenPdfPages(pdfBytes: Uint8Array, scaleFactor = 2.2): Promise<Uint8Array> {
  if (typeof document === "undefined") return pdfBytes;
  const doc = await loadPdf(pdfBytes);
  try {
    const out = await PDFDocument.create();
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const baseVp = page.getViewport({ scale: 1 });
      const hiVp = page.getViewport({ scale: scaleFactor });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(hiVp.width);
      canvas.height = Math.round(hiVp.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, canvas, viewport: hiVp }).promise;
      const dataUrl = canvas.toDataURL("image/jpeg", 0.94);
      const b64 = dataUrl.split(",")[1];
      const imgBytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const embedded = await out.embedJpg(imgBytes);
      const outPage = out.addPage([baseVp.width, baseVp.height]);
      outPage.drawImage(embedded, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
    }
    return await out.save();
  } finally {
    await doc.loadingTask.destroy();
  }
}
export async function extractPdfText(bytes:Uint8Array,pages?:PageItem[]){const doc=await loadPdf(bytes);try{const texts=[];for(const item of pages||Array.from({length:doc.numPages},(_,index)=>({index,rotation:0}))){const page=await doc.getPage(item.index+1);const text=await page.getTextContent();let value="",lastY:number|undefined;for(const t of text.items){if("str" in t){const y=t.transform[5];if(lastY!==undefined&&Math.abs(lastY-y)>4)value+="\n";value+=t.str+(t.hasEOL?"\n":" ");lastY=y}}texts.push(value.trim())}return texts.join("\n\n")}finally{await doc.loadingTask.destroy()}}
export async function importWord(file:File){if(/\.txt$/i.test(file.name)){const node=document.createElement("div");node.textContent=await file.text();return node.innerHTML.split(/\r?\n/).map(s=>`<p>${s||"<br>"}</p>`).join("")||"<p><br></p>"}const mammoth=await import("mammoth");const result=await mammoth.convertToHtml({arrayBuffer:await file.arrayBuffer()},{styleMap:["u => u"],ignoreEmptyParagraphs:false});return safeHtml(result.value)||"<p><br></p>"}
async function normalizedImages(root:HTMLElement){await Promise.all(Array.from(root.querySelectorAll("img")).map(async node=>{const image=new Image();image.src=node.src;try{await image.decode();const scale=Math.min(1,500/image.naturalWidth);node.width=Math.round(image.naturalWidth*scale);node.height=Math.round(image.naturalHeight*scale);if(/^data:image\/gif/i.test(node.src)){const c=document.createElement("canvas");c.width=image.naturalWidth;c.height=image.naturalHeight;c.getContext("2d")!.drawImage(image,0,0);node.src=c.toDataURL("image/png")}}catch{node.remove()}}))}
export async function wordPdf(html:string){const [{default:pdfmake},{default:fonts},{default:convert}]=await Promise.all([import("pdfmake/build/pdfmake.js"),import("pdfmake/build/vfs_fonts.js"),import("html-to-pdfmake")]);pdfmake.addVirtualFileSystem(fonts);const root=document.createElement("div");root.innerHTML=safeHtml(html);await normalizedImages(root);const content=convert(root.innerHTML,{window,ignoreStyles:["font-family"],defaultStyles:{p:{margin:[0,0,0,8]}}});return await pdfmake.createPdf({content:content.length?content:[{text:" "}],pageSize:"A4",pageMargins:[48,48,48,48],defaultStyle:{font:"Roboto",fontSize:11,lineHeight:1.35}}).getBlob()}
export async function wordDocx(html:string){
 const d=await import("docx");const root=document.createElement("div");root.innerHTML=safeHtml(html);await normalizedImages(root);
 function runs(node:Node,style:any={}):any[]{if(node.nodeType===Node.TEXT_NODE)return[new d.TextRun({text:node.textContent||"",...style})];if(!(node instanceof HTMLElement))return[];const tag=node.tagName;const next={...style,bold:style.bold||["B","STRONG"].includes(tag)||node.style.fontWeight==="bold"||Number(node.style.fontWeight)>=600,italics:style.italics||["I","EM"].includes(tag)||node.style.fontStyle==="italic",underline:style.underline||(["U"].includes(tag)||node.style.textDecoration.includes("underline")?{}:undefined)};if(tag==="BR")return[new d.TextRun({text:"",break:1})];if(tag==="IMG"){try{const src=node.getAttribute("src")||"";const match=src.match(/^data:image\/(png|jpeg|jpg|gif);base64,(.+)$/);if(!match)return[];const data=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));const w=Math.min(Number(node.getAttribute("width"))||420,500),h=Number(node.getAttribute("height"))||w*.65;return[new d.ImageRun({data,type:match[1]==="jpg"?"jpg":match[1] as any,transformation:{width:w,height:h}})]}catch{return[]}}return Array.from(node.childNodes).flatMap(n=>runs(n,next))}
 function blocks(container:HTMLElement):any[]{return Array.from(container.childNodes).flatMap((node):any[]=>{
  if(node.nodeType===Node.TEXT_NODE)return node.textContent?.trim()?[new d.Paragraph({children:runs(node)})]:[];
  if(!(node instanceof HTMLElement))return[];const tag=node.tagName;
  if(tag==="TABLE"){return[new d.Table({width:{size:100,type:d.WidthType.PERCENTAGE},rows:Array.from(node.querySelectorAll("tr")).map(row=>new d.TableRow({children:Array.from(row.children).map(cell=>new d.TableCell({children:[new d.Paragraph({children:runs(cell)})]}))}))})]}
  if(["UL","OL"].includes(tag))return Array.from(node.children).map((li,i)=>new d.Paragraph({children:[...(tag==="OL"?[new d.TextRun(`${i+1}. `)]:[]),...runs(li)],...(tag==="UL"?{bullet:{level:0}}:{}),spacing:{after:120}}));
  if(tag==="DIV"&&Array.from(node.children).some(c=>["P","DIV","TABLE"].includes(c.tagName)))return blocks(node);
  const heading=tag==="H1"?d.HeadingLevel.HEADING_1:tag==="H2"?d.HeadingLevel.HEADING_2:tag==="H3"?d.HeadingLevel.HEADING_3:undefined;
  const align=node.style.textAlign;return[new d.Paragraph({children:runs(node),heading,alignment:align==="center"?d.AlignmentType.CENTER:align==="right"?d.AlignmentType.RIGHT:align==="justify"?d.AlignmentType.JUSTIFIED:undefined,spacing:{after:160}})]
 })}
 const children=blocks(root);return d.Packer.toBlob(new d.Document({creator:"Forma",styles:{default:{document:{run:{font:"Calibri",size:22}}}},sections:[{children:children.length?children:[new d.Paragraph("")]}]}))
}
