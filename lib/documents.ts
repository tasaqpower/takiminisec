import {
  PDFDocument,
  PDFName,
  PDFDict,
  PDFArray,
  PDFStream,
  PDFRawStream,
  PDFString,
  PDFHexString,
  decodePDFRawStream,
  degrees,
  rgb,
  BlendMode,
  StandardFonts,
  LineCapStyle,
  LineJoinStyle,
  pushGraphicsState,
  popGraphicsState,
  translate,
  rotateDegrees,
  scale,
  setLineWidth,
  setLineCap,
  setLineJoin,
  setStrokingRgbColor,
  setFillingRgbColor,
  setGraphicsState,
  setTextRenderingMode,
  TextRenderingMode,
  moveTo,
  lineTo,
  closePath,
  stroke,
  fill,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import DOMPurify from "dompurify";
import { removePdfText, applyPdfTextReplacements, type PdfTextReplacement, removePdfImages, type TextRemoval } from "./pdf-text.ts";
import { fontFile, normalizePdfFontKey, classifyPdfFontFamily, isExactBundledFontMatch, type PdfFont } from "./pdf-fonts.ts";
import { sortUnifiedLayers } from "./pdf-layers.ts";
import { parseColorToRgb, parseColorToRgbComponents } from "./pdf-unicode-font.ts";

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
  underline?: boolean;
  strikethrough?: boolean;
  angle?: number;
  sourceId?: string;
  opacity?: number;
  align?: "left" | "center" | "right";
  lineHeight?: number;
  letterSpacing?: number;
  scaleX?: number;
  originalWidth?: number;
  originalX?: number;
  originalY?: number;
  originalSize?: number;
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
 * Extracts embedded TrueType/OpenType (`/FontFile2` & `/FontFile3` OpenType) font programs from
 * a loaded `PDFDocument` (including fonts inside nested Form XObjects) so text edits can reuse
 * the document's exact original typeface whenever all glyphs are present.
 */
export function extractEmbeddedPdfFonts(pdfDoc: PDFDocument): Map<string, ExtractedPdfFont> {
  const result = new Map<string, ExtractedPdfFont>();
  const visitedRes = new Set<any>();

  const scanResources = (res: PDFDict | undefined, depth = 0) => {
    if (!res || depth > 3 || visitedRes.has(res)) return;
    visitedRes.add(res);

    const fontDict = res.lookupMaybe?.(PDFName.of("Font"), PDFDict);
    if (fontDict) {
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

          let fontRef = fdObj.get(PDFName.of("FontFile2"));
          let isFontFile3 = false;
          if (!fontRef) {
            fontRef = fdObj.get(PDFName.of("FontFile3"));
            isFontFile3 = Boolean(fontRef);
          }
          if (!fontRef) continue;
          const ffStream = pdfDoc.context.lookup(fontRef);
          if (!(ffStream instanceof PDFStream)) continue;
          const decoded = decodePDFRawStream(ffStream as any).decode();
          if (!decoded || decoded.length < 256) continue;
          // For FontFile3, accept only valid SFNT/OpenType containers (`OTTO`, `\x00\x01\x00\x00`, `true`)
          if (isFontFile3) {
            const isOt =
              (decoded[0] === 0x4f && decoded[1] === 0x54 && decoded[2] === 0x54 && decoded[3] === 0x4f) ||
              (decoded[0] === 0x00 && decoded[1] === 0x01 && decoded[2] === 0x00 && decoded[3] === 0x00) ||
              (decoded[0] === 0x74 && decoded[1] === 0x72 && decoded[2] === 0x75 && decoded[3] === 0x65);
            if (!isOt) continue;
          }
          const isSubset = /^[A-Z]{6}\+/.test(rawName);
          const prev = result.get(key);
          // Prefer non-subset or larger font program if the same font name appears multiple times
          if (!prev || (prev.isSubset && !isSubset) || decoded.length > prev.bytes.length) {
            result.set(key, { rawName, key, bytes: decoded, isSubset });
          }
        } catch {}
      }
    }

    // Also inspect Form XObjects for embedded fonts (Canva/InDesign/LaTeX/Word headers)
    const xobjDict = res.lookupMaybe?.(PDFName.of("XObject"), PDFDict);
    if (xobjDict) {
      for (const [, xval] of xobjDict.entries()) {
        try {
          const xStream = pdfDoc.context.lookup(xval);
          if (xStream instanceof PDFStream) {
            const sub = xStream.dict.get(PDFName.of("Subtype"))?.toString();
            if (sub === "/Form") {
              const formRes = xStream.dict.lookupMaybe(PDFName.of("Resources"), PDFDict);
              if (formRes) scanResources(formRes, depth + 1);
            }
          }
        } catch {}
      }
    }
  };

  try {
    for (const page of pdfDoc.getPages()) {
      scanResources(page.node.Resources?.(), 0);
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
    norm.includes("notosans") ||
    norm.includes("noto sans") ||
    norm.includes("tinos") ||
    norm.includes("carlito") ||
    norm.includes("caladea") ||
    norm.includes("cousine") ||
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
    const { pathToFileURL } = await import(/* @vite-ignore */ "node:url");
    const path = await import(/* @vite-ignore */ "node:path");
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
export async function loadPdf(bytes: Uint8Array, password?: string) {
  if (typeof window !== "undefined" && import.meta.env?.DEV && process.env.NEXT_PUBLIC_ENABLE_TEST_API === "true") {
    if ((window as any).__dragTestCounters) (window as any).__dragTestCounters.loadPdfCount++;
  }
  const p = await pdfRenderer();
  const pureBytes = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const task = p.getDocument({
    data: pureBytes.slice(),
    ...(password ? { password } : {}),
    cMapUrl: "/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/standard_fonts/",
    wasmUrl: "/wasm/",
  });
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
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

export const BLANK_PDF_PRESETS: Record<string, [number, number]> = {
  A4: [595.28, 841.89],
  Letter: [612, 792],
  A3: [841.89, 1190.55],
  A5: [419.53, 595.28],
};

/** Creates a crisp blank vector PDF document with the chosen standard paper size and orientation. */
export async function createBlankPdf(options?: {
  pageSize?: "A4" | "Letter" | "A3" | "A5";
  orientation?: "portrait" | "landscape";
  pageCount?: number;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const base = BLANK_PDF_PRESETS[options?.pageSize || "A4"] || BLANK_PDF_PRESETS.A4;
  const [w, h] = options?.orientation === "landscape" ? [base[1], base[0]] : [base[0], base[1]];
  const count = Math.max(1, Math.min(50, options?.pageCount || 1));
  for (let i = 0; i < count; i++) {
    doc.addPage([w, h]);
  }
  doc.setCreator("Forma Belge Atölyesi");
  doc.setProducer("Forma PDF Studio");
  return await doc.save();
}

/** Appends or inserts a true blank page (matching existing page dimensions) directly into a PDF byte stream. */
export async function insertBlankPageIntoPdf(
  bytes: Uint8Array,
  insertAtIndex?: number,
  size?: [number, number]
): Promise<{ bytes: Uint8Array; insertedPageIndex: number }> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const refPage = doc.getPageCount() > 0 ? doc.getPage(Math.max(0, Math.min(doc.getPageCount() - 1, (insertAtIndex ?? doc.getPageCount()) - 1))) : null;
  const dims: [number, number] = size || (refPage ? [refPage.getSize().width, refPage.getSize().height] : [595.28, 841.89]);
  const targetIdx = insertAtIndex !== undefined ? Math.max(0, Math.min(doc.getPageCount(), insertAtIndex)) : doc.getPageCount();
  doc.insertPage(targetIdx, dims);
  const outBytes = await doc.save();
  return { bytes: outBytes, insertedPageIndex: targetIdx };
}
export function safeHtml(html:string){
 DOMPurify.addHook("uponSanitizeAttribute",(_node,data)=>{if(data.attrName==="src"&&!/^data:image\/(png|jpeg|jpg|gif);base64,/i.test(data.attrValue))data.keepAttr=false;if(data.attrName==="style"){const allowed=["font-weight","font-style","text-decoration","text-align","color","background-color"];data.attrValue=data.attrValue.split(";").filter(rule=>{const [key,value]=rule.split(":");return allowed.includes(key?.trim().toLowerCase())&&!!value&&/^[a-z0-9#(),.%\s-]+$/i.test(value)&&! /url|expression|var/i.test(value)}).join(";")}});
 try{return DOMPurify.sanitize(html,{USE_PROFILES:{html:true},FORBID_TAGS:["style","iframe","form","input","button","video","audio","link"],FORBID_ATTR:["srcset","background"]})}finally{DOMPurify.removeHook("uponSanitizeAttribute")}
}
function inferMimeTypeFromName(name: string): string {
  const lower = (name || "").toLowerCase();
  if (lower.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (lower.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (lower.endsWith(".pptx")) return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  if (lower.endsWith(".zip")) return "application/zip";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".txt")) return "text/plain;charset=utf-8";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html;charset=utf-8";
  return "application/pdf";
}
export function download(data:Blob|Uint8Array,name:string,type?:string){const resolvedType=type||inferMimeTypeFromName(name);const blob=data instanceof Blob?data:new Blob([data as BlobPart],{type:resolvedType});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
export function stem(name:string){return name.replace(/\.[^.]+$/,"")||"belge"}
export async function imagePdf(files:File[]){const out=await PDFDocument.create();for(const file of files){const bytes=await file.arrayBuffer();const image=/\.png$/i.test(file.name)?await out.embedPng(bytes):await out.embedJpg(bytes);const page=out.addPage([595.28,841.89]);const scale=Math.min(515/image.width,762/image.height);const w=image.width*scale,h=image.height*scale;page.drawImage(image,{x:(595.28-w)/2,y:(841.89-h)/2,width:w,height:h})}return out.save()}
export async function mergePdf(files:File[]){const out=await PDFDocument.create();let metaCopied=false;for(const file of files){const doc=await PDFDocument.load(await file.arrayBuffer(),{ignoreEncryption:true});if(!metaCopied){copyDocumentMetadataAndCompliance(doc,out);metaCopied=true;}for(const page of await out.copyPages(doc,doc.getPageIndices()))out.addPage(page)}return out.save()}
function col(hex: string) {
  return parseColorToRgb(hex, { r: 0, g: 0, b: 0 });
}
function copyDocumentMetadataAndCompliance(src: PDFDocument, out: PDFDocument): void {
  try {
    const title = src.getTitle();
    if (title) out.setTitle(title);
    const author = src.getAuthor();
    if (author) out.setAuthor(author);
    const subject = src.getSubject();
    if (subject) out.setSubject(subject);
    const creator = src.getCreator();
    if (creator) out.setCreator(creator);
    const producer = src.getProducer();
    if (producer) out.setProducer(producer);
    const creationDate = src.getCreationDate();
    if (creationDate) out.setCreationDate(creationDate);
    const modDate = src.getModificationDate();
    if (modDate) out.setModificationDate(modDate);

    // Preserve raw /Keywords string verbatim so comma-separated keywords never get collapsed into spaces
    const srcInfo = src.context.lookupMaybe(src.context.trailerInfo.Info, PDFDict);
    const rawKeywords = srcInfo?.get(PDFName.of("Keywords"));
    if (rawKeywords instanceof PDFString || rawKeywords instanceof PDFHexString) {
      const decodedKw = rawKeywords.decodeText();
      if (decodedKw) {
        const outInfoRef = out.context.trailerInfo.Info;
        let outInfo = out.context.lookupMaybe(outInfoRef, PDFDict);
        if (!outInfo) {
          outInfo = out.context.obj({});
          out.context.trailerInfo.Info = out.context.register(outInfo);
        }
        outInfo.set(PDFName.of("Keywords"), PDFHexString.fromText(decodedKw));
      }
    }

    // Preserve Catalog /Lang, /MarkInfo, /ViewerPreferences
    const srcLang = src.catalog.get(PDFName.of("Lang"));
    if (srcLang instanceof PDFString || srcLang instanceof PDFHexString) {
      out.catalog.set(PDFName.of("Lang"), PDFString.of(srcLang.decodeText()));
    }

    const srcVP = src.catalog.lookupMaybe(PDFName.of("ViewerPreferences"), PDFDict);
    if (srcVP) {
      const vpCopy = out.context.obj({});
      for (const [k, v] of srcVP.entries()) {
        if (k instanceof PDFName && v) vpCopy.set(k, v);
      }
      out.catalog.set(PDFName.of("ViewerPreferences"), vpCopy);
    }

    const srcMarkInfo = src.catalog.lookupMaybe(PDFName.of("MarkInfo"), PDFDict);
    if (srcMarkInfo) {
      const markCopy = out.context.obj({});
      for (const [k, v] of srcMarkInfo.entries()) {
        if (k instanceof PDFName && v) {
          markCopy.set(k, v);
        }
      }
      out.catalog.set(PDFName.of("MarkInfo"), markCopy);
    }

    // Preserve Catalog /Metadata XMP stream (PDF/A-2b pdfaid:part, conformance, dc:title, etc.)
    const srcMeta = src.catalog.lookupMaybe(PDFName.of("Metadata"), PDFStream);
    if (srcMeta) {
      try {
        const rawBytes = srcMeta instanceof PDFRawStream
          ? decodePDFRawStream(srcMeta).decode()
          : srcMeta.getContents();
        if (rawBytes && rawBytes.length > 0) {
          const xmpStream = out.context.stream(rawBytes, {
            Type: PDFName.of("Metadata"),
            Subtype: PDFName.of("XML"),
          });
          out.catalog.set(PDFName.of("Metadata"), out.context.register(xmpStream));
        }
      } catch {}
    }

    // Preserve Catalog /OutputIntents (including /DestOutputProfile ICC stream for PDF/A-2b)
    const srcIntents = src.catalog.lookupMaybe(PDFName.of("OutputIntents"), PDFArray);
    if (srcIntents && srcIntents.size() > 0) {
      const outIntentsArr = out.context.obj([]);
      for (let i = 0; i < srcIntents.size(); i++) {
        const intentDict = src.context.lookupMaybe(srcIntents.get(i), PDFDict);
        if (!intentDict) continue;
        const clonedIntent = out.context.obj({});
        for (const [k, v] of intentDict.entries()) {
          if (!(k instanceof PDFName) || !v) continue;
          const keyName = k.decodeText();
          if (keyName === "DestOutputProfile") {
            const iccStream = src.context.lookupMaybe(v, PDFStream);
            if (iccStream) {
              try {
                const iccBytes = iccStream instanceof PDFRawStream
                  ? decodePDFRawStream(iccStream).decode()
                  : iccStream.getContents();
                const nVal = iccStream.dict.get(PDFName.of("N"));
                const newIcc = out.context.flateStream(iccBytes, {
                  N: nVal || 3,
                });
                clonedIntent.set(k, out.context.register(newIcc));
              } catch {}
            }
          } else if (v instanceof PDFString || v instanceof PDFHexString) {
            clonedIntent.set(k, PDFString.of(v.decodeText()));
          } else if (v instanceof PDFName) {
            clonedIntent.set(k, PDFName.of(v.decodeText()));
          }
        }
        outIntentsArr.push(out.context.register(clonedIntent));
      }
      if (outIntentsArr.size() > 0) {
        out.catalog.set(PDFName.of("OutputIntents"), outIntentsArr);
      }
    }
  } catch (err) {
    console.warn("Could not copy full PDF metadata/compliance entries:", err);
  }
}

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
  const activeNewOrModifiedImages = images.filter(img => !img.deleted && !img.hidden && (!img.isOriginal || img.isModified));
  const deletedOrModifiedOrigImages = images.filter(img => (img.deleted || img.isModified) && img.isOriginal && img.originalBounds);

  // Lossless passthrough when no visual/structural edits were made:
  // preserves cryptographic Digital Signatures (/ByteRange + PKCS#7), Document Metadata,
  // PDF/A-2b OutputIntents/XMP, and WCAG StructTreeRoot 100% bit-for-bit!
  if (
    visibleMarksInput.length === 0 &&
    pageRemovals.length === 0 &&
    activeNewOrModifiedImages.length === 0 &&
    deletedOrModifiedOrigImages.length === 0
  ) {
    try {
      const probe = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const origCount = probe.getPageCount();
      const unchangedOrderAndRot =
        pages.length === origCount &&
        pages.every((p, idx) => p.index === idx && (((p.rotation || 0) % 360) + 360) % 360 === 0);
      if (unchangedOrderAndRot) {
        return bytes.slice();
      }
    } catch {}
  }

  const replacements: PdfTextReplacement[] = [];
  for (const m of visibleMarksInput) {
    const wasMoved =
      (typeof m.originalX === "number" && Math.abs(m.x - m.originalX) > 0.75) ||
      (typeof m.originalY === "number" && Math.abs(m.y - m.originalY) > 0.75);
    const wasResized =
      typeof m.originalSize === "number" && Math.abs(m.size - m.originalSize) > 0.25;
    const hasCustomStyling = Boolean(
      m.customFontId ||
      m.underline ||
      m.strikethrough ||
      (typeof m.opacity === "number" && m.opacity < 0.99) ||
      (m.align && m.align !== "left") ||
      (typeof m.scaleX === "number" && Math.abs(m.scaleX - 1) >= 0.015) ||
      (m.letterSpacing && Math.abs(m.letterSpacing) >= 0.01) ||
      (m.lineHeight && Math.abs(m.lineHeight - 1.25) >= 0.01)
    );
    if (
      m.kind === "text" &&
      m.sourceId &&
      !wasMoved &&
      !wasResized &&
      !hasCustomStyling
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
  const src=await PDFDocument.load(bytes, { ignoreEncryption: true }),out=await PDFDocument.create();out.registerFontkit(fontkit);
  copyDocumentMetadataAndCompliance(src, out);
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
     //    and when the user hasn't toggled bold/italic away from the embedded font's style
     if (!m.fontOverridden && origStr) {
       const origImpliesBold = /bold|black|heavy|demi|semibold|medium|700|800|900|\bbd\b/i.test(origStr);
       const origImpliesItalic = /italic|oblique|slanted|(?:-|,)it\b/i.test(origStr);
       const styleMatchesEmbedded =
         (m.bold === undefined || Boolean(m.bold) === origImpliesBold) &&
         (m.italic === undefined || Boolean(m.italic) === origImpliesItalic);
       const origKey = normalizePdfFontKey(origStr);
       const candidate = styleMatchesEmbedded ? embeddedOrigFontStreams.get(origKey) : undefined;
       if (candidate) {
         // Prefer our complete static TTFs when the PDF only embedded a subset of the exact same bundled open-source font
         const isBundledEquiv = candidate.isSubset && /^(?:liberationsans|notosans|tinos|carlito|caladea|cousine|roboto|couriernew)/.test(origKey);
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
       (!m.fontOverridden && origStr && /^courier(?:[- ]?(?:bold|oblique|boldoblique))?$/i.test(origStr.replace(/^\//, "").replace(/^[A-Z]{6}\+/, "")))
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
       (!m.fontOverridden && origStr && /^times(?:[- ]?(?:roman|bold|italic|bolditalic))?$/i.test(origStr.replace(/^\//, "").replace(/^[A-Z]{6}\+/, "")))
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
       (!m.fontOverridden && /^helvetica(?:[- ]?(?:bold|oblique|boldoblique))?$/i.test(origStr.replace(/^\//, "").replace(/^[A-Z]{6}\+/, "")))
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
         const fs = await import(/* @vite-ignore */ "node:fs");
         const path = await import(/* @vite-ignore */ "node:path");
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

       const cleanOrigNoPrefix = origStr.replace(/^\//, "").replace(/^[A-Z]{6}\+/, "");
       const isCourier = Boolean(!m.fontOverridden && /^courier(?:[- ]?(?:bold|oblique|boldoblique))?$/i.test(cleanOrigNoPrefix));
       const isTimes = Boolean(!m.fontOverridden && /^times(?:[- ]?(?:roman|bold|italic|bolditalic))?$/i.test(cleanOrigNoPrefix));
       const isLiberation = Boolean(!m.fontOverridden && origStr.toLowerCase().includes("liberation"));
       const isHelv = !isLiberation && Boolean(!m.fontOverridden && /^helvetica(?:[- ]?(?:bold|oblique|boldoblique))?$/i.test(cleanOrigNoPrefix));

       const isTimesAllowed = isTimes && canEncodeWinAnsi(textVal);
       const isCourierAllowed = isCourier && canEncodeWinAnsi(textVal);
       const isHelvAllowed = isHelv && canEncodeWinAnsi(textVal);

       let fontObj: Awaited<ReturnType<typeof out.embedFont>>;
       let needsObliqueItalic = false;
       let needsSyntheticBold = false;
       let usedExactOriginalFont = false;
       if (m.customFontId && fonts.has("CUSTOM_" + m.customFontId)) {
         fontObj = fonts.get("CUSTOM_" + m.customFontId)!;
         if (isItalic) needsObliqueItalic = true;
         if (isBold) needsSyntheticBold = true;
       } else if (useOrigFont && origCandidate) {
         fontObj = fonts.get("ORIG_" + origCandidate.key)!;
         usedExactOriginalFont = true;
       } else if (isCourierAllowed && fonts.has("Courier_" + stdCourierName)) {
         fontObj = fonts.get("Courier_" + stdCourierName)!;
         usedExactOriginalFont = true;
       } else if (isTimesAllowed && fonts.has("Times_" + stdTimesName)) {
         fontObj = fonts.get("Times_" + stdTimesName)!;
         usedExactOriginalFont = true;
       } else if (isHelvAllowed && fonts.has("Helvetica_" + stdHelvName)) {
         fontObj = fonts.get("Helvetica_" + stdHelvName)!;
         usedExactOriginalFont = true;
       } else {
         const file = fontFile(effectiveFontCat, isBold, isItalic);
         fontObj = fonts.get(file)!;
         if (!m.fontOverridden && isExactBundledFontMatch(origStr, effectiveFontCat)) {
           usedExactOriginalFont = true;
         }
         // Only Lora ("serif") lacks separate Bold/Italic TTFs; Tinos, Carlito, Caladea, Cousine, LiberationSans, NotoSans all have native 4-style TTFs!
         if (effectiveFontCat === "serif") {
           if (isItalic) needsObliqueItalic = true;
           if (isBold) needsSyntheticBold = true;
         }
       }
       const fontSizePdf = m.size / unit;
       const lineMult = (typeof m.lineHeight === "number" && Number.isFinite(m.lineHeight) && m.lineHeight >= 0.7 && m.lineHeight <= 4)
         ? m.lineHeight
         : 1.25;
       const lineH = m.size * lineMult;
       const letterSp = (typeof m.letterSpacing === "number" && Number.isFinite(m.letterSpacing)) ? m.letterSpacing : 0;

       // Adobe-grade automatic horizontal scale (Tz) calibration:
       // Preserves original PDF horizontal scaling (scaleX) AND matches fallback glyph advance widths
       // to the original PDF's real rendered width so replaced words never look wider or narrower!
       let effectiveScaleX = typeof m.scaleX === "number" && Number.isFinite(m.scaleX) && m.scaleX > 0.4 && m.scaleX < 2.2
         ? m.scaleX
         : 1;
       if (!usedExactOriginalFont && !m.fontOverridden && m.originalText && m.originalWidth && m.originalWidth > 4) {
         try {
           const origClean = m.originalText.trim();
           if (origClean.length >= 2) {
             const origRefSizePdf = (m.originalSize || m.size) / unit;
             const fallbackOrigW = fontObj.widthOfTextAtSize(origClean, origRefSizePdf) * unit;
             if (fallbackOrigW > 2) {
               const expectedUnscaledOrigW = m.originalWidth / effectiveScaleX;
               const ratio = expectedUnscaledOrigW / fallbackOrigW;
               if (Number.isFinite(ratio) && ratio > 0.75 && ratio < 1.35) {
                 const clampedRatio = Math.max(0.86, Math.min(1.16, ratio));
                 if (Math.abs(clampedRatio - 1) >= 0.015) {
                   effectiveScaleX *= clampedRatio;
                 }
               }
             }
           }
         } catch {}
       }
       const applyHorizontalScale = Math.abs(effectiveScaleX - 1) >= 0.015;

       const measureLineWidth = (lineStr: string): number => {
         const chars = Array.from(lineStr);
         try {
           const baseW = fontObj.widthOfTextAtSize(lineStr || " ", fontSizePdf) * unit * effectiveScaleX;
           return baseW + Math.max(0, chars.length - 1) * letterSp;
         } catch {
           return (chars.length || 1) * m.size * 0.55 * effectiveScaleX + Math.max(0, chars.length - 1) * letterSp;
         }
       };

       const drawTextRun = (str: string, lx: number, ly: number) => {
         const [px, py] = point(lx, ly);
         const rotDeg = originalRotation - (m.angle || 0);
         const drawAtOrigin = applyHorizontalScale;
         const drawOpts: any = {
           x: drawAtOrigin ? 0 : px,
           y: drawAtOrigin ? 0 : py,
           size: fontSizePdf,
           font: fontObj,
           color: col(m.color),
           opacity: m.opacity ?? 1,
           rotate: drawAtOrigin ? degrees(0) : degrees(rotDeg),
           lineHeight: lineH / unit,
         };
         if (needsObliqueItalic) {
           drawOpts.ySkew = degrees(12);
         }
         if (drawAtOrigin || needsSyntheticBold) {
           const ops: any[] = [pushGraphicsState()];
           if (drawAtOrigin) {
             ops.push(translate(px, py));
             if (Math.abs(rotDeg) > 0.01) ops.push(rotateDegrees(rotDeg));
             ops.push(scale(effectiveScaleX, 1));
           }
           if (needsSyntheticBold) {
             const { r: cr, g: cg, b: cb } = parseColorToRgbComponents(m.color, { r: 0, g: 0, b: 0 });
             ops.push(
               setTextRenderingMode(TextRenderingMode.FillAndOutline),
               setLineWidth(Math.max(0.2, fontSizePdf * 0.032)),
               setStrokingRgbColor(cr, cg, cb)
             );
           }
           page.pushOperators(...ops);
           page.drawText(str, drawOpts);
           page.pushOperators(popGraphicsState());
         } else {
           page.drawText(str, drawOpts);
         }
       };

       const drawSingleLine = (lineStr: string, lx: number, ly: number, lineW: number) => {
         const angDeg = m.angle || 0;
         const angRad = (angDeg * Math.PI) / 180;
         if (Math.abs(letterSp) > 0.01) {
           let along = 0;
           for (const ch of Array.from(lineStr)) {
             const cx = lx + along * Math.cos(angRad);
             const cy = ly + along * Math.sin(angRad);
             drawTextRun(ch, cx, cy);
             let chW = m.size * 0.55 * effectiveScaleX;
             try { chW = fontObj.widthOfTextAtSize(ch, fontSizePdf) * unit * effectiveScaleX; } catch {}
             along += chW + letterSp;
           }
         } else {
           drawTextRun(lineStr, lx, ly);
         }
         // Draw underline or strikethrough decoration along the rotated text baseline
         if ((m.underline || m.strikethrough) && lineW > 0.5) {
           const decoThick = Math.max(0.6, (m.size * 0.065) / unit);
           const drawDeco = (yOff: number) => {
             const sx = lx - yOff * Math.sin(angRad);
             const sy = ly + yOff * Math.cos(angRad);
             const ex = sx + lineW * Math.cos(angRad);
             const ey = sy + lineW * Math.sin(angRad);
             const pA = point(sx, sy);
             const pB = point(ex, ey);
             page.drawLine({
               start: { x: pA[0], y: pA[1] },
               end: { x: pB[0], y: pB[1] },
               thickness: decoThick,
               color: col(m.color),
               opacity: m.opacity ?? 1,
             });
           };
           if (m.underline) drawDeco(m.size * 0.14);
           if (m.strikethrough) drawDeco(-m.size * 0.30);
         }
       };

       const lines = textVal.split("\n");
       const angRad = ((m.angle || 0) * Math.PI) / 180;
       const cosA = Math.cos(angRad);
       const sinA = Math.sin(angRad);
       if (m.align === "center" || m.align === "right" || Math.abs(letterSp) > 0.01 || lines.length > 1 || m.underline || m.strikethrough) {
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
           const lineOffsetY = idx * lineH;
           const lx = m.x + offsetX * cosA - lineOffsetY * sinA;
           const ly = m.y + m.size + offsetX * sinA + lineOffsetY * cosA;
           drawSingleLine(lineStr, lx, ly, lw);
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
          const cParts = parseColorToRgbComponents(m.color || "#30294d", { r: 0.19, g: 0.16, b: 0.3 });
          const thick = Math.max(0.5, strokeW);
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const segLen = Math.hypot(dx, dy);
          const ang = Math.atan2(dy, dx);
          const headLen = Math.max(8, thick * 4.2);
          const shaftEnd =
            st === "arrow" && segLen > headLen
              ? { x: b[0] - headLen * 0.65 * Math.cos(ang), y: b[1] - headLen * 0.65 * Math.sin(ang) }
              : { x: b[0], y: b[1] };

          page.drawLine({
            start: { x: a[0], y: a[1] },
            end: shaftEnd,
            thickness: thick,
            color: c,
            opacity: op,
            lineCap: LineCapStyle.Round,
          });
          if (st === "arrow" && segLen > 1) {
            const spread = Math.PI / 6.2;
            const p1x = b[0] - headLen * Math.cos(ang - spread);
            const p1y = b[1] - headLen * Math.sin(ang - spread);
            const p2x = b[0] - headLen * Math.cos(ang + spread);
            const p2y = b[1] - headLen * Math.sin(ang + spread);
            const gsKey = page.node.newExtGState("ArrowGS", out.context.obj({ Type: "ExtGState", ca: op, CA: op }));
            page.pushOperators(
              pushGraphicsState(),
              setGraphicsState(gsKey),
              setFillingRgbColor(cParts.r, cParts.g, cParts.b),
              moveTo(b[0], b[1]),
              lineTo(p1x, p1y),
              lineTo(p2x, p2y),
              closePath(),
              fill(),
              popGraphicsState()
            );
          }
        }
      }
      if(m.kind==="highlight"){
        const a=point(m.x,m.y),b=point(m.x+m.w,m.y+m.h);
        const isCoverPatch = Boolean(m.sourceId?.startsWith("cover-") || m.id.startsWith("cover-"));
        page.drawRectangle({
          x:Math.min(a[0],b[0]),
          y:Math.min(a[1],b[1]),
          width:Math.abs(a[0]-b[0]),
          height:Math.abs(a[1]-b[1]),
          color:col(m.color),
          opacity:m.opacity??(isCoverPatch ? 1 : 0.35),
          blendMode: isCoverPatch ? BlendMode.Normal : BlendMode.Multiply
        });
        if(isCoverPatch && m.image){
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
      if(m.kind==="draw"){
        const pts = m.points || [];
        if (pts.length >= 2) {
          const op = m.opacity ?? 1;
          const cParts = parseColorToRgbComponents(m.color || "#30294d", { r: 0.19, g: 0.16, b: 0.3 });
          const gsKey = page.node.newExtGState("DrawGS", out.context.obj({ Type: "ExtGState", CA: op, ca: op }));
          const [startX, startY] = point(pts[0].x, pts[0].y);
          const ops: any[] = [
            pushGraphicsState(),
            setGraphicsState(gsKey),
            setLineWidth(Math.max(0.4, (m.size || 2) / unit)),
            setLineCap(LineCapStyle.Round),
            setLineJoin(LineJoinStyle.Round),
            setStrokingRgbColor(cParts.r, cParts.g, cParts.b),
            moveTo(startX, startY),
          ];
          for (let i = 1; i < pts.length; i++) {
            const [px, py] = point(pts[i].x, pts[i].y);
            ops.push(lineTo(px, py));
          }
          ops.push(stroke(), popGraphicsState());
          page.pushOperators(...ops);
        }
      }
      if((m.kind==="signature"||m.kind==="stamp")&&m.image){
        if (m.image.startsWith("data:image/svg")) {
          console.warn("Skipping non-rasterized SVG stamp/signature on export.");
        } else {
          try {
            const isJpg = /^data:image\/jpe?g/i.test(m.image);
            const image = isJpg ? await out.embedJpg(m.image) : await out.embedPng(m.image);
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
          } catch (sigErr) {
            console.warn("Could not embed stamp/signature image:", sigErr);
          }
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
    try {
      const srcMeta = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      copyDocumentMetadataAndCompliance(srcMeta, out);
    } catch {}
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
