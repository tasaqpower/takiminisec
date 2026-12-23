import {
  PDFDocument,
  PDFFont,
  PDFHexString,
  StandardFonts,
  rgb,
  type RGB,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

export type UnicodeFontVariant = "regular" | "bold" | "italic" | "boldItalic";

const FONT_FILES: Record<UnicodeFontVariant, string> = {
  regular: "LiberationSans-Regular.ttf",
  bold: "LiberationSans-Bold.ttf",
  italic: "LiberationSans-Italic.ttf",
  boldItalic: "LiberationSans-BoldItalic.ttf",
};

const STD_FALLBACKS: Record<UnicodeFontVariant, StandardFonts> = {
  regular: StandardFonts.Helvetica,
  bold: StandardFonts.HelveticaBold,
  italic: StandardFonts.HelveticaOblique,
  boldItalic: StandardFonts.HelveticaBoldOblique,
};

const fontBytesCache = new Map<string, Uint8Array>();

/**
 * Loads a bundled Unicode TrueType font from `/fonts/` (browser) or `public/fonts/` (Node.js)
 * with in-memory caching so repeated exports and multi-tool operations are instantaneous.
 */
export async function loadBundledFontBytes(fileName: string): Promise<Uint8Array | null> {
  const cached = fontBytesCache.get(fileName);
  if (cached) return cached;

  try {
    const isNode =
      typeof window === "undefined" ||
      (typeof process !== "undefined" && Boolean(process?.versions?.node));
    if (isNode) {
      const fs = await import(/* @vite-ignore */ "node:fs");
      const path = await import(/* @vite-ignore */ "node:path");
      const fullPath = path.resolve("public/fonts", fileName);
      if (fs.existsSync(fullPath)) {
        const buf = new Uint8Array(fs.readFileSync(fullPath));
        fontBytesCache.set(fileName, buf);
        return buf;
      }
      return null;
    }

    const res = await fetch(`/fonts/${fileName}`);
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    fontBytesCache.set(fileName, buf);
    return buf;
  } catch {
    return null;
  }
}

/**
 * Registers fontkit on a `PDFDocument` and embeds a full-Unicode TrueType font
 * supporting all Turkish glyphs (`ÇĞİÖŞÜ çğıöşü`) plus Latin/Cyrillic/symbols.
 * Falls back cleanly to a StandardFont if font assets are unavailable.
 */
export async function embedUnicodeFont(
  pdfDoc: PDFDocument,
  variant: UnicodeFontVariant = "regular",
  subset = true
): Promise<{ font: PDFFont; isUnicode: boolean }> {
  try {
    pdfDoc.registerFontkit(fontkit);
  } catch {
    // Already registered or unsupported runtime
  }

  const fileName = FONT_FILES[variant] || FONT_FILES.regular;
  const bytes = await loadBundledFontBytes(fileName);
  if (bytes) {
    try {
      const font = await pdfDoc.embedFont(bytes, { subset });
      return { font, isUnicode: true };
    } catch {
      // Retry without subsetting in case fontkit subsetter hits edge case
      try {
        const font = await pdfDoc.embedFont(bytes, { subset: false });
        return { font, isUnicode: true };
      } catch {
        // Fall through to standard font
      }
    }
  }

  const fallback = await pdfDoc.embedFont(STD_FALLBACKS[variant] || StandardFonts.Helvetica);
  return { font: fallback, isUnicode: false };
}

/**
 * Embeds regular, bold, and italic Unicode fonts on a `PDFDocument` in one call.
 */
export async function embedUnicodeFontSet(
  pdfDoc: PDFDocument,
  subset = true
): Promise<{
  regular: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
  isUnicode: boolean;
}> {
  const [reg, bld, itl] = await Promise.all([
    embedUnicodeFont(pdfDoc, "regular", subset),
    embedUnicodeFont(pdfDoc, "bold", subset),
    embedUnicodeFont(pdfDoc, "italic", subset),
  ]);
  return {
    regular: reg.font,
    bold: bld.font,
    italic: itl.font,
    isUnicode: reg.isUnicode && bld.isUnicode,
  };
}

/**
 * Transliterates non-WinAnsi characters ONLY when falling back to a Standard Type 1 font.
 * When `isUnicode` is true, returns the exact original string untouched (preserving Turkish!).
 */
export function safePdfDrawText(text: string, isUnicode: boolean): string {
  if (!text) return "";
  if (isUnicode) return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  return text
    .replace(/ğ/g, "g")
    .replace(/Ğ/g, "G")
    .replace(/ş/g, "s")
    .replace(/Ş/g, "S")
    .replace(/ı/g, "i")
    .replace(/İ/g, "I")
    .replace(/[^\x20-\xFF\n]/g, " ");
}

/**
 * Encodes a string as UTF-16BE PDFHexString with BOM (`FEFF...`) per ISO 32000-1 §7.9.2.2
 * so Turkish characters in `/Outlines` bookmarks, `/Annot` comments, and `/Info` fields
 * display cleanly in Adobe Acrobat, Chrome, Safari, and Foxit.
 */
export function pdfUnicodeString(text: string): PDFHexString {
  return PDFHexString.fromText(text || "");
}

/**
 * Robust CSS color parser supporting `#RGB`, `#RRGGBB`, `#RRGGBBAA`, `rgb(r,g,b)`,
 * and `rgba(r,g,b,a)` strings — never mis-parses 3-char hex `#fff` as blue!
 */
export function parseColorToRgbComponents(
  input?: string,
  fallback: { r: number; g: number; b: number } = { r: 0, g: 0, b: 0 }
): { r: number; g: number; b: number } {
  if (!input || typeof input !== "string") return fallback;
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed === "transparent" || trimmed === "none") return fallback;

  if (trimmed.startsWith("#")) {
    let hex = trimmed.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    } else if (hex.length === 8) {
      hex = hex.slice(0, 6);
    }
    if (/^[0-9a-f]{6}$/.test(hex)) {
      const n = parseInt(hex, 16);
      return {
        r: ((n >> 16) & 255) / 255,
        g: ((n >> 8) & 255) / 255,
        b: (n & 255) / 255,
      };
    }
    return fallback;
  }

  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/
  );
  if (rgbMatch) {
    return {
      r: Math.max(0, Math.min(255, Number(rgbMatch[1]))) / 255,
      g: Math.max(0, Math.min(255, Number(rgbMatch[2]))) / 255,
      b: Math.max(0, Math.min(255, Number(rgbMatch[3]))) / 255,
    };
  }

  return fallback;
}

export function parseColorToRgb(
  input?: string,
  fallback: { r: number; g: number; b: number } = { r: 0, g: 0, b: 0 }
): RGB {
  const { r, g, b } = parseColorToRgbComponents(input, fallback);
  return rgb(r, g, b);
}
